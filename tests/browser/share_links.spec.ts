/// <reference lib="dom" />
import { randomUUIDv7 } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { test } from '@japa/runner'
import type { BrowserContext, Page } from 'playwright'
import { production } from '../bootstrap.js'
import {
  card,
  focused,
  member,
  phone,
  seriousViolations,
  shareList,
  tabTo,
  walkBack,
} from './gifts.js'

/** Reports, from now on and on every later page, anything on screen that tells of a Reservation. */
async function watchForGifts(page: Page) {
  const sightings: string[] = []
  await page.exposeFunction('spotted', (sighting: string) => sightings.push(sighting))
  const watch = () => {
    const { spotted } = window as unknown as { spotted: (sighting: string) => void }
    setInterval(() => {
      for (const element of document.querySelectorAll('#main-content *')) {
        const secret = /réservé/i.exec(element.textContent ?? '')
        if (secret && element.checkVisibility()) spotted(`${secret} ${location.href}`)
      }
    }, 5)
  }
  await page.addInitScript(watch)
  await page.evaluate(watch)
  return sightings
}

/** The List of a Person without Account, whose « Lanterne » is taken, and its sharing link. */
function sharedList(key: string) {
  const [owner, giver] = [`Oursonne-${key}`, `Tisserand-${key}`]
  using fixture = new DatabaseSync(production.databasePath)
  fixture.exec('DELETE FROM rate_limits')
  const person = fixture.prepare('INSERT INTO people (id, name) VALUES (?, ?)')
  for (const name of [owner, giver]) person.run(randomUUIDv7(), name)
  const { list, lantern } = shareList(key, owner, [giver])
  const [listId, lanternId] = [list, lantern].map((url) => url.split('/').at(-1)!)
  fixture
    .prepare(
      `INSERT INTO reservations (id, giver_person_id, recipient_person_id, list_id, wish_id, status, snapshot)
       SELECT ?, giver.id, lists.person_id, lists.id, ?, 'bought', '{}'
       FROM lists, people AS giver WHERE lists.id = ? AND giver.name = ?`
    )
    .run(randomUUIDv7(), lanternId, listId, giver)
  fixture
    .prepare("UPDATE wishes SET note = 'En papier', url = 'https://exemple.test/a' WHERE id = ?")
    .run(lanternId)
  const token = key.padEnd(43, 'k')
  fixture
    .prepare('INSERT INTO share_links (id, list_id, token) VALUES (?, ?, ?)')
    .run(randomUUIDv7(), listId, token)
  return { owner, list, listId, path: `/p/${token}`, link: `${production.httpsUrl}/p/${token}` }
}

/** A guest on the page of the link, with what their console reports. */
async function visitor(context: BrowserContext, link: string) {
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (entry) => entry.type() === 'error' && errors.push(entry.text()))
  await page.goto(link)
  await page.getByRole('heading', { level: 1, name: 'Solstice' }).waitFor()
  return { page, errors }
}

const no = (page: Page) => page.getByRole('button', { name: 'Non', exact: true })
const yes = (page: Page) => page.getByRole('button', { name: 'Oui, c’est moi' })
const hide = (page: Page) => page.getByRole('button', { name: 'Cacher les réservations' })
const taken = (page: Page) => card(page, 'Lanterne').getByText('Déjà réservé')

async function reveal(page: Page) {
  await no(page).click()
  await taken(page).waitFor()
}

test('SHR-11 nothing is revealed again once the reservations are hidden, not even by Back', async ({
  assert,
  browserContext,
}) => {
  const { link } = sharedList('9001')
  const { page, errors } = await visitor(browserContext, link)
  assert.notMatch(await page.content(), /réservé/i)
  assert.deepEqual(await seriousViolations(page), [])
  await reveal(page)
  assert.equal(await page.getByText('Déjà réservé', { exact: true }).count(), 1)
  assert.equal(await no(page).count(), 0)
  assert.deepEqual(await seriousViolations(page), [])
  // Revealed pages before and after in the history of the tab.
  await page.reload()
  await taken(page).waitFor()
  await page.goto(`${production.httpsUrl}/login`)
  await page.goto(link)
  await taken(page).waitFor()
  await page.goto(`${link}?again`)
  await taken(page).waitFor()

  await hide(page).click()
  await no(page).waitFor()
  await page.waitForLoadState('networkidle')
  const sightings = await watchForGifts(page)
  assert.isAbove(await walkBack(page), 2)
  await page.goto(link)
  await no(page).waitFor()
  assert.deepEqual(sightings.slice(0, 1), [])
  assert.deepEqual(errors, [])
})

test('SHR-11 « Oui » keeps the list as it was and leaves no question behind', async ({
  assert,
  browserContext,
}) => {
  const { link } = sharedList('9002')
  const { page, errors } = await visitor(browserContext, link)
  const list = await page.locator('.wish-stack').innerHTML()
  const sightings = await watchForGifts(page)
  await yes(page).click()
  await yes(page).waitFor({ state: 'detached' })
  assert.equal(await page.locator('.wish-stack').innerHTML(), list)
  await page.reload()
  await card(page, 'Lanterne').waitFor()
  assert.equal(await no(page).count(), 0)
  assert.deepEqual(sightings, [])
  assert.deepEqual(errors, [])
})

test('SHR-11 a page kept whole by the browser is not shown again once hidden elsewhere', async ({
  assert,
  browserContext,
}) => {
  const { link } = sharedList('9003')
  const { page } = await visitor(browserContext, link)
  await reveal(page)
  await page.goto(`${production.httpsUrl}/login`)
  const { page: next } = await visitor(browserContext, link)
  await hide(next).click()
  await no(next).waitFor()
  const sightings = await watchForGifts(page)
  await page.goBack()
  await no(page).waitFor()
  assert.deepEqual(sightings.slice(0, 1), [])
})

test('SHR-11 the other tabs of the link hide what the first one hides', async ({
  assert,
  browserContext,
}) => {
  const { link } = sharedList('9004')
  const { page } = await visitor(browserContext, link)
  await reveal(page)
  const { page: next } = await visitor(browserContext, link)
  await taken(next).waitFor()
  await hide(page).click()
  await no(page).waitFor()
  // Without being looked at, clicked or loaded.
  await no(next).waitFor()
  assert.notMatch(await next.content(), /déjà réservé/i)
})

test('SHR-11 a revealed answer that comes after « {after} » is never shown')
  .with([
    { key: '9005', after: 'Cacher les réservations' },
    { key: '9006', after: 'Oui' },
  ])
  .run(async ({ assert, browserContext }, { key, after }) => {
    const { link, path } = sharedList(key)
    const { page } = await visitor(browserContext, link)
    const { page: late } = await visitor(browserContext, link)
    await reveal(page)
    const sightings = await watchForGifts(late)
    const held = production.holdAnswer(path)
    const arriving = late.reload()
    assert.include(await held.prepared, 'Déjà réservé')
    if (after === 'Oui') {
      // From a tab opened before « Non », as someone else would who takes the tablet.
      const answer = await page.evaluate(async (url) => {
        const token = /XSRF-TOKEN=([^;]+)/.exec(document.cookie)![1]!
        const { status } = await fetch(`${url}/answer`, {
          method: 'POST',
          headers: {
            'X-XSRF-TOKEN': decodeURIComponent(token),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ answer: 'yes' }),
        })
        return status
      }, link)
      assert.equal(answer, 204)
    } else await hide(page).click()
    held.release()
    await arriving.catch(() => null)
    await card(late, 'Lanterne').waitFor()
    await late.waitForLoadState('networkidle')
    assert.equal(await no(late).count(), after === 'Oui' ? 0 : 1)
    assert.notInclude(await late.content(), 'Déjà réservé')
    assert.deepEqual(sightings.slice(0, 1), [])
  })

test('SHR-11 a revealed page left open hides itself once its hour is over', async ({
  assert,
  browserContext,
}) => {
  const { link } = sharedList('9007')
  const { page } = await visitor(browserContext, link)
  await reveal(page)
  {
    using fixture = new DatabaseSync(production.databasePath)
    fixture.exec('UPDATE sessions SET expires_at = 0 WHERE share_link_id IS NOT NULL')
  }
  // The browser drops its copy when the hour is over, which is all the page waits for.
  await browserContext.clearCookies({ name: 'gifts-shared-view' })
  await no(page).waitFor()
  assert.notMatch(await page.content(), /déjà réservé/i)
})

test('SHR-11 the reservations stay hidden when « Cacher » fails, and the page says so', async ({
  assert,
  browserContext,
}) => {
  const { link } = sharedList('9008')
  const { page } = await visitor(browserContext, link)
  await page.route('**/answer', (route) => route.abort())
  await no(page).click()
  await page.getByText('L’action a échoué. Réessaie.').waitFor()
  await no(page).waitFor()
  assert.notMatch(await page.content(), /réservé/i)
  await page.unroute('**/answer')
  await reveal(page)
  await page.route('**/answer', (route) => route.abort())
  await hide(page).click()
  await page.getByText('L’action a échoué. Réessaie.').waitFor()
  assert.equal(await taken(page).count(), 0)
  await page.unroute('**/answer')
  await hide(page).click()
  await no(page).waitFor()
  assert.notMatch(await page.content(), /déjà réservé/i)
})

test('A Guest answers although the page was opened long ago', async ({
  assert,
  browserContext,
}) => {
  const { link } = sharedList('9009')
  const { page } = await visitor(browserContext, link)
  // What is left of a page whose session is over.
  await browserContext.clearCookies({ name: 'gifts-session' })
  await browserContext.clearCookies({ name: 'XSRF-TOKEN' })
  await reveal(page)
  assert.equal(page.url(), link)
})

test('A link revoked while its page is open leads to the missing page', async ({
  assert,
  browserContext,
}) => {
  const { link, listId } = sharedList('900a')
  const { page } = await visitor(browserContext, link)
  {
    using fixture = new DatabaseSync(production.databasePath)
    fixture.prepare('DELETE FROM share_links WHERE list_id = ?').run(listId)
  }
  await no(page).click()
  await page.getByText('Page introuvable').waitFor()
  assert.notInclude(await page.content(), 'Lanterne')
})

test('The keyboard answers, opens a Wish and hides the reservations', async ({
  assert,
  browserContext,
}) => {
  const { link } = sharedList('900b')
  const { page, errors } = await visitor(browserContext, link)
  const panel = page.getByRole('dialog')
  await tabTo(yes(page))
  await tabTo(no(page))
  await page.keyboard.press('Enter')
  await taken(page).waitFor()
  await focused(hide(page))
  const wish = page.getByRole('button', { name: 'Lanterne', exact: true })
  await tabTo(wish)
  await page.keyboard.press('Enter')
  await panel.getByRole('heading', { name: 'Lanterne' }).waitFor()
  await panel.getByText('En papier').waitFor()
  const shop = panel.getByRole('link')
  assert.equal(await shop.getAttribute('rel'), 'noopener noreferrer')
  assert.deepEqual(await seriousViolations(page), [])
  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden' })
  await focused(wish)
  await page.getByRole('button', { name: 'Écharpe', exact: true }).click()
  await panel.getByText('Bleue').waitFor()
  await panel.getByText('Préférée').waitFor()
  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden' })
  assert.equal(page.url(), link)
  await tabTo(hide(page), 'Shift+Tab')
  await page.keyboard.press('Enter')
  await no(page).waitFor()
  await focused(yes(page))
  assert.deepEqual(errors, [])
})

test('Signing in from another tab takes the page of the Guest away', async ({
  assert,
  browserContext,
}) => {
  const { page: account } = await member(assert, browserContext, 'Oursonne-connectée')
  const { link } = sharedList('900c')
  const all = await browserContext.cookies()
  const cookies = all.filter(({ name }) => /^gifts-/.test(name))
  const names = cookies.map(({ name }) => name)
  assert.include(names, 'gifts-account-marker')
  for (const name of names) await browserContext.clearCookies({ name })
  const { page } = await visitor(browserContext, link)
  await reveal(page)
  await browserContext.addCookies(cookies)
  // This Account does not see the List: it reads the page as its own, without anything to hide.
  await hide(page).waitFor({ state: 'detached' })
  await taken(page).waitFor()
  await account.close()
})

test('The Recipient creates, copies and turns off the link from the List', async ({
  assert,
  browserContext,
}) => {
  const { page, errors } = await member(assert, browserContext, 'Mirabelle-900d')
  const { list } = shareList('900d', 'Mirabelle-900d', [])
  await browserContext.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto(list)
  const trigger = page.getByRole('button', { name: 'Actions de la liste' })
  const panel = page.getByRole('dialog')
  const entry = page.getByRole('menuitem', { name: 'Lien de partage' })
  const open = async () => {
    await tabTo(trigger)
    await page.keyboard.press('Enter')
    await entry.waitFor()
    while (!(await entry.evaluate((item) => item === document.activeElement)))
      await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await panel.getByRole('heading', { name: 'Lien de partage' }).waitFor()
  }
  await open()
  await panel.getByText('Le lien reste valable jusqu’à ce que tu le désactives.').waitFor()
  await tabTo(panel.getByRole('button', { name: 'Créer le lien' }))
  await page.keyboard.press('Enter')
  const address = panel.locator('.linkbox')
  await address.waitFor()
  const text = await address.innerText()
  const shown = text.trim()
  assert.match(shown, new RegExp(`^${production.httpsUrl}/p/[\\w-]{43}$`))
  assert.deepEqual(await seriousViolations(page), [])
  await focused(panel.getByRole('button', { name: 'Copier le lien' }))
  await page.keyboard.press('Enter')
  await panel.getByText('Lien copié.').waitFor()
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), shown)
  await tabTo(panel.getByRole('button', { name: 'Désactiver le lien' }))
  await page.keyboard.press('Enter')
  await focused(panel.getByRole('button', { name: 'Créer le lien' }))
  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden' })
  await focused(trigger)
  await using guestContext = await browserContext.browser()!.newContext(phone)
  const guest = await guestContext.newPage()
  await guest.goto(shown)
  await guest.getByText('Page introuvable').waitFor()
  assert.deepEqual(errors, [])
})
