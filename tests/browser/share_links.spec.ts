/// <reference lib="dom" />
import { randomUUIDv7 } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { test } from '@japa/runner'
import type { BrowserContext, Locator, Page, Route } from 'playwright'
import { production } from '../bootstrap.js'
import {
  card,
  focused,
  member,
  phone,
  seriousViolations,
  shareList,
  signIn,
  signOut,
  tabTo,
  walkBack,
} from './gifts.js'

const cut = 'Pas de connexion. Réessaie dans un instant'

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

/** A List whose « Lanterne » is taken, and its sharing link. Without `known`, its Recipient has no Account. */
function sharedList(key: string, known?: string) {
  const [owner, giver] = [known ?? `Oursonne-${key}`, `Tisserand-${key}`]
  using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  fixture.exec('DELETE FROM rate_limits')
  const person = fixture.prepare('INSERT INTO people (id, name) VALUES (?, ?)')
  for (const name of known ? [giver] : [owner, giver]) person.run(randomUUIDv7(), name)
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
async function visitor(context: BrowserContext, link: string, title: string | null = 'Solstice') {
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (entry) => entry.type() === 'error' && errors.push(entry.text()))
  await page.goto(link)
  if (title) await page.getByRole('heading', { level: 1, name: title }).waitFor()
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

/** Waits for the service worker to answer this page, then loads it again through it. */
async function throughWorker(page: Page) {
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
  const answer = await page.reload({ waitUntil: 'networkidle' })
  return { worker: answer!.fromServiceWorker(), cache: answer!.headers()['cache-control'] }
}

const offlinePage = (page: Page) =>
  page.getByRole('heading', { name: 'Pas de connexion', level: 1 })
const retry = (page: Page) => page.getByRole('button', { name: 'Réessayer' })

/** Leaves this long to every answer given to the link, and returns when the last one ends. */
function shorten(listId: string, seconds: number) {
  using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  const ends = Date.now() + seconds * 1000
  const { changes } = fixture
    .prepare(
      'UPDATE sessions SET expires_at = ? WHERE share_link_id = (SELECT id FROM share_links WHERE list_id = ?)'
    )
    .run(ends, listId)
  if (!changes) throw new Error('No answer to shorten')
  return ends
}

/** The clock of the device goes back by two hours once the page is asked for. */
const setBack = () => {
  const now = Date.now
  Date.now = () => now() - 7_200_000
}

/** The other clock of the browser stops, as it can while the device sleeps. */
const sleep = () => {
  const stopped = performance.now()
  performance.now = () => stopped
}

const enlarge = (page: Page) =>
  page.evaluate(() => (document.documentElement.style.fontSize = '200%'))

/** Waits until `target` is whole on screen. */
async function inSight(target: Locator) {
  await target.waitFor()
  const element = await target.elementHandle()
  await target.page().waitForFunction((shown) => {
    const { top, bottom } = shown!.getBoundingClientRect()
    return top >= 0 && bottom <= innerHeight
  }, element)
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
  const { link, listId } = sharedList('9007')
  const { page } = await visitor(browserContext, link)
  await reveal(page)
  shorten(listId, 5)
  await page.reload()
  await taken(page).waitFor()
  // Without being looked at, clicked or loaded.
  await no(page).waitFor()
  assert.notMatch(await page.content(), /déjà réservé/i)
})

test('SHR-11 a revealed page left open hides itself in time, {what}')
  .with([
    { key: '9017', what: 'though the clock goes back', change: setBack },
    { key: '9018', what: 'though the device slept', change: sleep },
  ])
  .run(async ({ assert, browserContext }, { key, change }) => {
    const { link, listId } = sharedList(key)
    const { page } = await visitor(browserContext, link)
    await reveal(page)
    shorten(listId, 5)
    await page.reload()
    await taken(page).waitFor()
    // The cookie would end the page by itself, on a clock that this test does not change.
    const cookies = await browserContext.cookies(link)
    const view = cookies.find(({ name }) => name === 'gifts-shared-view')
    await browserContext.addCookies([{ ...view!, expires: -1 }])
    await page.evaluate(change)
    await no(page).waitFor()
    assert.notMatch(await page.content(), /déjà réservé/i)
  })

test('SHR-11 a page revealed in time that comes once the hour is over is never shown, {how}')
  .with([
    { key: '900e', how: 'opened anew', whole: true, back: false },
    { key: '900f', how: 'read again by a page left open', whole: false, back: false },
    { key: '9019', how: 'opened anew while the clock goes back', whole: true, back: true },
    { key: '901a', how: 'read again while the clock goes back', whole: false, back: true },
  ])
  .run(async ({ assert, browserContext }, { key, whole, back }) => {
    const { link, path, listId } = sharedList(key)
    const { page } = await visitor(browserContext, link)
    const { page: late } = await visitor(browserContext, link)
    await reveal(page)
    const sightings = await watchForGifts(late)
    const ends = shorten(listId, 5)
    const held = production.holdAnswer(path)
    // In the document to come only, already asked for by then.
    if (back && whole) await late.addInitScript(setBack)
    // The page left open asks « Non » again, then reads itself again.
    const arriving = whole ? late.reload() : no(late).click()
    assert.include(await held.prepared, whole ? 'Déjà réservé' : '"taken":["')
    await page.waitForFunction((end) => Date.now() > end, ends)
    if (back && !whole) await late.evaluate(setBack)
    held.release()
    await arriving.catch(() => null)
    await no(late).waitFor()
    await late.waitForLoadState('networkidle')
    assert.notInclude(await late.content(), 'Déjà réservé')
    assert.deepEqual(sightings.slice(0, 1), [])
  })

test('SHR-11 « Oui » holds in a tab opened at the same time as the first one', async ({
  assert,
  browserContext,
}) => {
  const { link, path } = sharedList('9010')
  const second = await browserContext.newPage()
  const held = production.holdAnswer(path)
  const arriving = second.goto(link)
  await held.prepared
  // The browser asks twice for one address, but not at once: this one differs.
  const { page } = await visitor(browserContext, `${link}?first`)
  await yes(page).click()
  await yes(page).waitFor({ state: 'detached' })
  held.release()
  await arriving
  const sightings = await watchForGifts(second)
  await no(second).click()
  await no(second).waitFor({ state: 'detached' })
  await second.waitForLoadState('networkidle')
  for (const tab of [page, second]) {
    await tab.reload()
    await card(tab, 'Lanterne').waitFor()
    assert.notMatch(await tab.content(), /réservé/i)
    assert.equal(await no(tab).count(), 0)
  }
  assert.deepEqual(sightings, [])
})

test('SHR-11 nothing is revealed again once hidden without a network', async ({
  assert,
  browserContext,
}) => {
  const { link } = sharedList('9011')
  const { page } = await visitor(browserContext, link)
  await reveal(page)
  await page.goto(`${production.httpsUrl}/login`)
  await page.goto(link)
  await taken(page).waitFor()
  await browserContext.setOffline(true)
  await hide(page).click()
  await page.getByText(cut, { exact: true }).waitFor()
  await browserContext.setOffline(false)
  const sightings = await watchForGifts(page)
  assert.isAbove(await walkBack(page), 1)
  await page.goto(link)
  await no(page).waitFor()
  const { page: next } = await visitor(browserContext, link)
  await no(next).waitFor()
  assert.deepEqual(sightings.slice(0, 1), [])
})

test('SHR-11 a link that died leaves nothing revealed behind it', async ({
  assert,
  browserContext,
}) => {
  const { link, listId } = sharedList('9012')
  const { page } = await visitor(browserContext, link)
  await reveal(page)
  await page.goto(`${production.httpsUrl}/login`)
  {
    using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
    fixture.prepare('DELETE FROM share_links WHERE list_id = ?').run(listId)
  }
  const { page: dead } = await visitor(browserContext, `${production.httpsUrl}/login`, null)
  await dead.goto(link)
  await dead.getByText('Page introuvable').waitFor()
  await dead.waitForLoadState('networkidle')
  const names = await browserContext.cookies(link)
  assert.isFalse(names.some(({ name }) => name === 'gifts-shared-view'))
  assert.isTrue(names.some(({ name }) => name.startsWith('gifts-shared-ended-')))
  const sightings = await watchForGifts(page)
  await page.goBack()
  await page.getByText('Page introuvable').waitFor()
  assert.deepEqual(sightings.slice(0, 1), [])
})

test('END-3 a page already revealed shows nothing more once its List is archived, then asks again', async ({
  assert,
  browserContext,
}) => {
  const { link, listId } = sharedList('901c')
  const change = (sql: string) => {
    using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
    fixture.prepare(sql).run(listId)
  }
  const { page, errors } = await visitor(browserContext, link)
  await reveal(page)
  // « Reçu » takes the place of the Reservation.
  change("UPDATE wishes SET received_at = '2026-01-01' WHERE title = 'Lanterne' AND list_id = ?")
  await page.reload()
  await card(page, 'Lanterne').getByText('Reçu', { exact: true }).waitFor()
  assert.equal(await taken(page).count(), 0)
  change('UPDATE wishes SET received_at = NULL WHERE list_id = ?')
  await page.reload()
  await taken(page).waitFor()
  assert.deepEqual(errors, [])

  await page.goto(`${production.httpsUrl}/login`)
  change("UPDATE lists SET archived_at = '2026-01-01' WHERE id = ?")
  const { page: dead } = await visitor(browserContext, `${production.httpsUrl}/login`, null)
  await dead.goto(link)
  await dead.getByText('Page introuvable').waitFor()
  await dead.waitForLoadState('networkidle')
  const sightings = await watchForGifts(page)
  await page.goBack()
  await page.getByText('Page introuvable').waitFor()

  change('UPDATE lists SET archived_at = NULL WHERE id = ?')
  await page.goto(link)
  await no(page).waitFor()
  assert.deepEqual(sightings.slice(0, 1), [])
})

test('A picture taken off the List hides nothing of a link that still works', async ({
  assert,
  browserContext,
}) => {
  const { link } = sharedList('901b')
  const { page } = await visitor(browserContext, link)
  await reveal(page)
  const { page: gone } = await visitor(browserContext, `${link}/images/${randomUUIDv7()}/400`, null)
  await gone.getByText('Page introuvable').waitFor()
  await gone.waitForLoadState('networkidle')
  const cookies = await browserContext.cookies(link)
  const names = cookies.map(({ name }) => name)
  assert.include(names, 'gifts-shared-view')
  assert.isFalse(names.some((name) => name.startsWith('gifts-shared-ended-')))
  await page.reload()
  await taken(page).waitFor()
})

test('SHR-6 the Recipient who opens the link takes back what this browser was shown', async ({
  assert,
  browserContext,
}) => {
  const owner = 'Oursonne-9013'
  const { page: account } = await member(assert, browserContext, owner)
  await signOut(account)
  const { link, list } = sharedList('9013', owner)
  const { page } = await visitor(browserContext, link)
  await reveal(page)
  await page.goto(`${production.httpsUrl}/login`)
  await signIn(account, owner)
  const sightings = await watchForGifts(page)
  await page.goto(link)
  await page.waitForURL(list)
  await page.getByRole('heading', { level: 1, name: 'Solstice' }).waitFor()
  await signOut(account)
  await page.goto(link)
  await no(page).waitFor()
  await walkBack(page)
  assert.deepEqual(sightings.slice(0, 1), [])
})

test('SHR-11 the reservations stay hidden when « Cacher » fails, and the page says so', async ({
  assert,
  browserContext,
}) => {
  const { link } = sharedList('9008')
  const { page } = await visitor(browserContext, link)
  await page.route('**/answer', (route) => route.abort())
  await no(page).click()
  await page.getByText(cut, { exact: true }).waitFor()
  await no(page).waitFor()
  assert.notMatch(await page.content(), /réservé/i)
  await page.unroute('**/answer')
  await reveal(page)
  await page.route('**/answer', (route) => route.abort())
  await hide(page).click()
  await page.getByText(cut, { exact: true }).waitFor()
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
    using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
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

test('The question closes without an answer and comes back with the page', async ({
  assert,
  browserContext,
}) => {
  const { link } = sharedList('9014')
  const { page, errors } = await visitor(browserContext, link)
  const sent: string[] = []
  page.on('request', (request) => request.method() === 'POST' && sent.push(request.url()))
  await tabTo(page.getByRole('button', { name: 'Fermer la question' }))
  await page.keyboard.press('Enter')
  await no(page).waitFor({ state: 'detached' })
  await page.locator('#main-content:focus').waitFor()
  assert.notMatch(await page.content(), /réservé/i)
  await tabTo(page.getByRole('button', { name: 'Lanterne', exact: true }))
  await page.reload()
  await no(page).waitFor()
  assert.deepEqual(sent, [])
  assert.deepEqual(errors, [])
})

test('The price stays under the title, whatever the height of the card next to it', async ({
  assert,
  browserContext,
}) => {
  const { link, listId } = sharedList('9015')
  {
    using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
    fixture.prepare('UPDATE wishes SET price_cents = 1200 WHERE list_id = ?').run(listId)
    fixture
      .prepare("UPDATE wishes SET title = ? WHERE list_id = ? AND title = 'Écharpe'")
      .run('Une très longue écharpe de laine '.repeat(4).trim(), listId)
  }
  const { page } = await visitor(browserContext, link)
  for (const viewport of [phone.viewport, { width: 1280, height: 800 }]) {
    await page.setViewportSize(viewport)
    const gaps = await page.locator('.wish-heading').evaluateAll((headings) =>
      headings.map((heading) => {
        const [title, price] = ['.wish-title bdi', '.wish-price'].map((part) =>
          heading.querySelector(part)!.getBoundingClientRect()
        )
        return Math.round(price!.top - title!.bottom)
      })
    )
    assert.equal(gaps[0], gaps[1], `${viewport.width}px`)
  }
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
  await focused(panel.getByRole('heading', { name: 'Lien de partage' }))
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
  // Turning it off is confirmed first, by a text that names the List.
  const revoke = panel.getByRole('button', { name: 'Désactiver le lien' })
  const asked = panel.getByRole('heading', { name: 'Désactiver le lien de « Solstice » ?' })
  await tabTo(revoke)
  await page.keyboard.press('Enter')
  await focused(asked)
  await panel.getByText('Son adresse ne marchera plus').waitFor()
  assert.deepEqual(await seriousViolations(page), [])
  await tabTo(panel.getByRole('button', { name: 'Annuler' }))
  await page.keyboard.press('Enter')
  await focused(revoke)
  const kept = await address.innerText()
  assert.equal(kept.trim(), shown)
  await page.keyboard.press('Enter')
  await focused(asked)
  // A failure says so where it was asked, and changes nothing.
  await page.route('**/share-link', (route) => route.abort())
  await tabTo(revoke)
  await page.keyboard.press('Enter')
  await panel.getByText(cut, { exact: true }).waitFor()
  await asked.waitFor()
  await page.unroute('**/share-link')
  assert.deepEqual(errors.splice(0), ['Failed to load resource: net::ERR_FAILED'])
  await tabTo(revoke)
  await page.keyboard.press('Enter')
  await panel.getByText('Lien désactivé.').waitFor()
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

test('The sharing panel opens on its title and shows what it did, on a small screen with 200% text', async ({
  assert,
  browserContext,
}) => {
  const owner = 'Mirabelle-9016'
  const { page, errors } = await member(assert, browserContext, owner)
  const { list } = sharedList('9016', owner)
  await browserContext.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto(list)
  await enlarge(page)
  await page.getByRole('button', { name: 'Actions de la liste' }).click()
  await page.getByRole('menuitem', { name: 'Lien de partage' }).click()
  const panel = page.getByRole('dialog')
  await inSight(panel.getByRole('heading', { name: 'Lien de partage' }))
  await tabTo(panel.getByRole('button', { name: 'Copier le lien' }))
  await page.keyboard.press('Enter')
  await inSight(panel.getByText('Lien copié.'))
  await tabTo(panel.getByRole('button', { name: 'Désactiver le lien' }))
  await page.keyboard.press('Enter')
  await inSight(panel.getByRole('heading', { name: 'Désactiver le lien de « Solstice » ?' }))
  await tabTo(panel.getByRole('button', { name: 'Désactiver le lien' }))
  await page.keyboard.press('Enter')
  await inSight(panel.getByText('Lien désactivé.'))
  assert.deepEqual(errors, [])
})

test('PWA-4 the browser keeps nothing of a sharing link: neither its page nor its address', async ({
  assert,
  browserContext,
}) => {
  const { link, path } = sharedList('9021')
  const { page } = await visitor(browserContext, link)
  assert.deepEqual(await throughWorker(page), { worker: true, cache: 'private, no-store' })
  await reveal(page)
  await page.reload({ waitUntil: 'networkidle' })
  await taken(page).waitFor()
  await page.evaluate((url) => fetch(url), `${path}/images/${randomUUIDv7()}/400`)
  await hide(page).click()
  await no(page).waitFor()

  const kept = await page.evaluate(async () => {
    const entries = []
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const request of await cache.keys()) {
        const response = await cache.match(request, { ignoreVary: true })
        const headers = [...request.headers, ...response!.headers].flat()
        const text = [name, request.url, request.referrer, ...headers, await response!.text()]
        entries.push({ path: new URL(request.url).pathname, text: text.join('\n') })
      }
    }
    return entries
  })
  const paths = kept.map((entry) => entry.path)
  assert.include(paths, '/offline')
  assert.isTrue(paths.some((kind) => /^\/assets\/.*\.js$/.test(kind)))
  assert.deepEqual(
    paths.filter((kind) => kind !== '/offline' && !kind.startsWith('/assets/')),
    []
  )
  // Asked for by the page of the link itself, as the browser does.
  const served = await page.evaluate(async () => {
    const manifest = document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href
    const addresses = [manifest, '/sw.js', '/offline']
    return Promise.all(
      addresses.map(async (address) => ({
        path: address,
        text: await fetch(address).then((response) => response.text()),
      }))
    )
  })
  assert.equal(JSON.parse(served[0]!.text).start_url, '/')
  const token = path.split('/').at(-1)!
  for (const { path: where, text } of [...kept, ...served])
    for (const trace of [token, 'Solstice', 'Lanterne'])
      assert.isFalse(text.includes(trace), `${trace} in ${where}`)
})

test('PWA-5 offline, the offline page takes the place of a sharing link', async ({
  assert,
  browserContext,
}) => {
  const { link } = sharedList('9022')
  const { page } = await visitor(browserContext, link)
  await throughWorker(page)
  await reveal(page)
  await browserContext.setOffline(true)
  await page.reload()
  await offlinePage(page).waitFor()
  assert.equal(page.url(), link)
  assert.notMatch(await page.content(), /Solstice|Lanterne|réservé|k{9}/)
  await browserContext.setOffline(false)
  await retry(page).click()
  await taken(page).waitFor()
})

test('PWA-5 offline, « {name} » says so and the question stays, {when}')
  .with([
    { key: '9023', name: 'Non', when: 'cut before the answer', lost: false },
    { key: '9024', name: 'Oui, c’est moi', when: 'cut before the answer', lost: false },
    { key: '9025', name: 'Non', when: 'cut before the page read again', lost: true },
  ])
  .run(async ({ assert, browserContext }, { key, name, lost }) => {
    const { link } = sharedList(key)
    const { page } = await visitor(browserContext, link)
    await throughWorker(page)
    if (lost) await page.route(link, (route) => route.abort())
    else await browserContext.setOffline(true)
    const answer = page.getByRole('button', { name, exact: true })
    await answer.click()
    await page.getByRole('alert').getByText(cut, { exact: true }).waitFor()
    await page.getByText('C’est toi ?').waitFor()
    assert.notMatch(await page.content(), /réservé/i)
    await page.unroute(link)
    await browserContext.setOffline(false)
    await answer.click()
    await answer.waitFor({ state: 'detached' })
    assert.equal(await page.getByText(cut).count(), 0)
    assert.equal(await taken(page).count(), name === 'Non' ? 1 : 0)
  })

test('SHR-11 once hidden without a network, nothing comes back while it stays cut', async ({
  assert,
  browserContext,
}) => {
  const { link } = sharedList('9026')
  const { page } = await visitor(browserContext, link)
  await throughWorker(page)
  await reveal(page)
  await page.goto(`${production.httpsUrl}/login`)
  await page.goto(link, { waitUntil: 'networkidle' })
  await taken(page).waitFor()
  const { page: next } = await visitor(browserContext, link)
  await taken(next).waitFor()
  await browserContext.setOffline(true)
  await hide(page).click()
  await page.getByRole('alert').getByText(cut, { exact: true }).waitFor()
  assert.equal(await taken(page).count(), 0)
  // The other tab, without being looked at, clicked or loaded.
  await offlinePage(next).waitFor()

  const sightings = await watchForGifts(page)
  assert.isAbove(await walkBack(page), 1)
  await page.goForward().catch(() => null)
  await page.goForward().catch(() => null)
  await page.waitForLoadState('networkidle')
  await page.goto(link)
  await offlinePage(page).waitFor()
  assert.deepEqual(sightings.slice(0, 1), [])

  await browserContext.setOffline(false)
  for (const tab of [page, next]) {
    await retry(tab).click()
    await no(tab).waitFor()
  }
  assert.deepEqual(sightings.slice(0, 1), [])
})

test('SHR-11 a revealed page whose hour ends without a network gives way to the offline page', async ({
  assert,
  browserContext,
}) => {
  const { link, listId } = sharedList('9027')
  const { page } = await visitor(browserContext, link)
  await throughWorker(page)
  await reveal(page)
  shorten(listId, 5)
  await page.reload({ waitUntil: 'networkidle' })
  await taken(page).waitFor()
  await browserContext.setOffline(true)
  await offlinePage(page).waitFor()
  assert.notMatch(await page.content(), /réservé/i)
  await browserContext.setOffline(false)
  await retry(page).click()
  await no(page).waitFor()
})

test('A Guest is never told how to install the application, on {device}')
  .with([
    { key: '9028', device: 'an iPhone', agent: 'iPhone; CPU iPhone OS 18_0 like Mac OS X' },
    { key: '9029', device: 'an Android phone', agent: 'Linux; Android 15; Pixel 9' },
  ])
  .run(async ({ assert, browser }, { key, agent }) => {
    const { link } = sharedList(key)
    await using context = await browser.newContext({
      ...phone,
      userAgent: `Mozilla/5.0 (${agent}) Mobile`,
    })
    const { page } = await visitor(context, link)
    const nothing = async () => {
      assert.equal(await page.locator('.install-help').count(), 0)
      assert.notMatch(await page.content(), /écran d[’']accueil/i)
    }
    await nothing()
    await reveal(page)
    await nothing()
    await hide(page).click()
    await yes(page).click()
    await yes(page).waitFor({ state: 'detached' })
    await nothing()
    // Kept for the first sign-in, which is the one that shows it.
    const cookies = await context.cookies()
    assert.isFalse(cookies.some(({ name }) => name === 'gifts-install-help'))
  })

test('An error of the server is not called a cut network, by the page of a link nor by the panel', async ({
  assert,
  browserContext,
}) => {
  const owner = 'Mirabelle-902a'
  const { page } = await member(assert, browserContext, owner)
  const { link, list } = sharedList('902a', owner)
  const refuse = (target: Page, pattern: string) =>
    target.route(pattern, (route) => route.fulfill({ status: 500, json: {} }))
  await refuse(page, '**/share-link')
  await page.goto(list)
  await page.getByRole('button', { name: 'Actions de la liste' }).click()
  await page.getByRole('menuitem', { name: 'Lien de partage' }).click()
  const panel = page.getByRole('dialog')
  const revoke = panel.getByRole('button', { name: 'Désactiver le lien' })
  await revoke.click()
  await panel.getByText('Son adresse ne marchera plus').waitFor()
  await revoke.click()
  await panel.getByText('L’action a échoué. Réessaie.').waitFor()
  assert.equal(await page.getByText(cut).count(), 0)

  await using guestContext = await browserContext.browser()!.newContext(phone)
  const { page: guest } = await visitor(guestContext, link)
  await refuse(guest, '**/answer')
  await no(guest).click()
  await guest.getByText('L’action a échoué. Réessaie.').waitFor()
  assert.equal(await guest.getByText(cut).count(), 0)
  assert.notMatch(await guest.content(), /réservé/i)
})

test('An answer that is kept, but whose page then fails, says so without loading the page again', async ({
  assert,
  browserContext,
}) => {
  const { link, listId } = sharedList('902b')
  const { page } = await visitor(browserContext, link)
  const visits = (route: Route) =>
    route.request().headers()['x-inertia']
      ? route.fulfill({ status: 500, json: {} })
      : route.fallback()
  await page.route(link, visits)
  await page.evaluate(() => (document.title = 'kept'))
  await no(page).click()
  await page.getByText('L’action a échoué. Réessaie.').waitFor()
  assert.equal(await page.title(), 'kept')
  assert.notMatch(await page.content(), /réservé/i)
  await page.unroute(link, visits)
  await reveal(page)

  // Only a link that is gone takes the page away.
  await hide(page).click()
  await no(page).waitFor()
  await page.route('**/answer', async (route) => {
    const answer = await route.fetch()
    using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
    fixture.prepare('DELETE FROM share_links WHERE list_id = ?').run(listId)
    await route.fulfill({ response: answer })
  })
  await no(page).click()
  await page.getByText('Page introuvable').waitFor()
})
