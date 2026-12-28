/// <reference lib="dom" />
import { DatabaseSync } from 'node:sqlite'
import type { Assert } from '@japa/assert'
import { test } from '@japa/runner'
import type { Page } from 'playwright'
import { production } from '../bootstrap.js'
import {
  adopt,
  card,
  dismissAdmin,
  endSession,
  everythingIn,
  expectNoLeftover,
  focused,
  forgetAssets,
  leaveGroup,
  member,
  phone,
  seriousViolations,
  sharedBrowser,
  shareList,
  signIn,
  signOut,
  tabTo,
  watchForSecret,
} from './gifts.js'

test('RSV-13 Paul reserves a Wish of Léa, Sophie sees it and Léa sees no difference', async ({
  assert,
  browserContext,
}) => {
  await using paulContext = await browserContext.browser()!.newContext(phone)
  await using sophieContext = await browserContext.browser()!.newContext(phone)
  const lea = await member(assert, browserContext, 'Léaurore')
  const paul = await member(assert, paulContext, 'Paulune')
  const sophie = await member(assert, sophieContext, 'Sophivent')
  // An Admin could release the Reservation of someone else.
  dismissAdmin('Sophivent')
  const { list, lantern } = shareList('aaaa', 'Léaurore', ['Paulune', 'Sophivent'])
  const pages = [`${production.httpsUrl}/`, `${production.httpsUrl}/my-lists`, list, lantern]
  const readPages = async () => {
    const seen = []
    for (const url of pages) seen.push(await everythingIn(lea.page, url))
    return seen
  }
  const before = await readPages()
  assert.deepEqual(
    before.map(({ status }) => status),
    [200, 200, 200, 200]
  )

  await sophie.page.goto(list)
  await sophie.page.getByText('Léaurore ne voit pas ces informations').waitFor()
  await sophie.page.getByRole('button', { name: 'Je l’offre : Lanterne' }).waitFor()
  await paul.page.goto(list)
  await paul.page.getByRole('button', { name: 'Je l’offre : Lanterne' }).click()
  await paul.page.getByText('Réservé. Léaurore ne le voit pas.').waitFor()
  await card(paul.page, 'Lanterne').getByText('Tu l’offres · Réservé').waitFor()
  assert.deepEqual(await seriousViolations(paul.page), [])

  // Sophie's page is out of date: the refusal names Paul and shows the new state.
  await sophie.page.getByRole('button', { name: 'Je l’offre : Lanterne' }).click()
  await sophie.page.getByText('Paulune vient de le réserver.').waitFor()
  await card(sophie.page, 'Lanterne').getByText('Réservé par Paulune').waitFor()
  assert.equal(await sophie.page.getByRole('button', { name: /Lanterne/ }).count(), 0)
  assert.deepEqual(await seriousViolations(sophie.page), [])

  assert.deepEqual(await readPages(), before)
  assert.notInclude(JSON.stringify(before), 'Réserv')
  for (const { errors } of [lea, paul, sophie]) assert.deepEqual(errors, [])
})

test('The giver chooses a version, buys, goes back, changes and releases', async ({
  assert,
  browserContext,
}) => {
  await using giverContext = await browserContext.browser()!.newContext(phone)
  await member(assert, browserContext, 'Orébelle')
  const { page, errors } = await member(assert, giverContext, 'Tilorée')
  const { scarf } = shareList('bbbb', 'Orébelle', ['Tilorée'])
  const panel = page.getByRole('dialog')
  const menu = page.getByRole('button', { name: 'Actions pour Écharpe' })
  const choose = (name: string) => page.getByRole('menuitem', { name, exact: true }).click()
  await page.goto(scarf)

  await page.getByRole('button', { name: 'Je l’offre : Écharpe' }).click()
  await panel.getByRole('heading', { name: 'Offrir à Orébelle' }).waitFor()
  await panel
    .getByText('Les autres verront « Réservé par Tilorée ». Orébelle ne verra rien.')
    .waitFor()
  const submit = panel.getByRole('button', { name: 'Je l’offre', exact: true })
  assert.equal(await submit.getAttribute('aria-disabled'), 'true')
  assert.equal(await panel.getByRole('radio', { checked: true }).count(), 0)
  assert.deepEqual(await seriousViolations(page), [])
  await panel.getByRole('radio', { name: /Bleue/ }).check()
  await submit.click()
  await page.locator('.status-note').filter({ hasText: 'Tu l’offres · Réservé' }).waitFor()
  await page.locator('.status-sub').getByText('Bleue').waitFor()

  await page.getByRole('button', { name: 'Je l’ai acheté : Écharpe' }).click()
  await page.locator('.status-note').filter({ hasText: 'Tu l’offres · Acheté' }).waitFor()
  // The button is gone: the focus is not lost with it.
  await page.locator('#main-content:focus').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Je l’ai acheté : Écharpe' }).count(), 0)
  await menu.click()
  await choose('Revenir à « Réservé »')
  await page.getByRole('button', { name: 'Je l’ai acheté : Écharpe' }).waitFor()

  await menu.click()
  await choose('Changer de version')
  assert.isTrue(await panel.getByRole('radio', { name: /Bleue/ }).isChecked())
  await panel.getByRole('radio', { name: /Rouge/ }).check()
  await panel.getByRole('button', { name: 'Enregistrer' }).click()
  await page.locator('.status-sub').getByText('Rouge').waitFor()

  await menu.click()
  await choose('Je ne l’offre plus')
  await panel.getByRole('heading', { name: 'Ne plus offrir ce cadeau ?' }).waitFor()
  await panel.getByText('« Écharpe » redeviendra libre. Personne n’est prévenu.').waitFor()
  assert.deepEqual(await seriousViolations(page), [])
  await panel.getByRole('button', { name: 'Ne plus l’offrir' }).click()
  await page.getByRole('button', { name: 'Je l’offre : Écharpe' }).waitFor()
  assert.equal(await page.locator('.status-note').count(), 0)
  assert.equal(await menu.count(), 0)
  assert.deepEqual(errors, [])
})

test('The keyboard alone reserves, buys and releases at 360px and 200% text', async ({
  assert,
  browserContext,
}) => {
  await using giverContext = await browserContext.browser()!.newContext(phone)
  await member(assert, browserContext, 'Constellationnelle'.repeat(3))
  const { page, errors } = await member(assert, giverContext, 'Violombre')
  const { list } = shareList('cccc', 'Constellationnelle'.repeat(3), ['Violombre'])
  const panel = page.getByRole('dialog')
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto(list)
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  const fits = async () =>
    assert.isTrue(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await fits()

  await tabTo(page.getByRole('button', { name: 'Je l’offre : Écharpe' }))
  await page.keyboard.press('Enter')
  const red = panel.getByRole('radio', { name: /Rouge/ })
  await red.and(page.locator(':focus')).waitFor()
  await page.keyboard.press('Space')
  await fits()
  await page.keyboard.press('Enter')
  const buy = page.getByRole('button', { name: 'Je l’ai acheté : Écharpe' })
  await buy.waitFor()
  await fits()
  // The same place on the card now offers the next action, and the focus stayed there.
  await focused(buy)
  await page.keyboard.press('Enter')
  await card(page, 'Écharpe').getByText('Tu l’offres · Acheté').waitFor()
  await focused(page.getByRole('link', { name: 'Écharpe' }))
  await tabTo(page.getByRole('button', { name: 'Actions pour Écharpe' }))
  await page.keyboard.press('Enter')
  const release = page.getByRole('menuitem', { name: 'Je ne l’offre plus' })
  await focused(page.getByRole('menuitem', { name: 'Revenir à « Réservé »' }))
  await page.keyboard.press('End')
  await focused(release)
  await page.keyboard.press('Enter')
  await tabTo(panel.getByRole('button', { name: 'Ne plus l’offrir' }))
  await fits()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Je l’offre : Écharpe' }).waitFor()
  await focused(page.getByRole('link', { name: 'Écharpe', exact: true }))
  assert.deepEqual(errors, [])
})

test('RSV-14 Marie, who manages Papy, chooses who gives with the keyboard', async ({
  assert,
  browserContext,
}) => {
  await using marieContext = await browserContext.browser()!.newContext(phone)
  await using sophieContext = await browserContext.browser()!.newContext(phone)
  await member(assert, browserContext, 'Mamirelle')
  const { page, errors } = await member(assert, marieContext, 'Marivelle')
  const sophie = await member(assert, sophieContext, 'Sophirelle')
  const { list, lantern } = shareList('a001', 'Mamirelle', ['Marivelle', 'Sophirelle'])
  adopt('a001', 'Marivelle', 'Papyrus')
  const panel = page.getByRole('dialog')
  await page.goto(list)

  // Nothing is chosen in advance, and the panel names who the others will see.
  await tabTo(page.getByRole('button', { name: 'Je l’offre : Lanterne' }))
  await page.keyboard.press('Enter')
  await panel.getByRole('heading', { name: 'Offrir à Mamirelle' }).waitFor()
  await panel.getByRole('group', { name: 'Qui l’offre ?' }).waitFor()
  assert.deepEqual(await panel.locator('.choice-name').allInnerTexts(), ['Moi', 'Papyrus'])
  assert.equal(await panel.getByRole('radio', { checked: true }).count(), 0)
  assert.equal(
    await panel
      .getByRole('button', { name: 'Je l’offre', exact: true })
      .getAttribute('aria-disabled'),
    'true'
  )
  assert.deepEqual(await seriousViolations(page), [])
  await panel.getByRole('radio', { name: 'Moi' }).and(page.locator(':focus')).waitFor()
  await page.keyboard.press('Space')
  await panel
    .getByText('Les autres verront « Réservé par Marivelle ». Mamirelle ne verra rien.')
    .waitFor()
  await page.keyboard.press('ArrowDown')
  await panel
    .getByText('Les autres verront « Réservé par Papyrus ». Mamirelle ne verra rien.')
    .waitFor()
  await tabTo(panel.getByRole('button', { name: 'Papyrus l’offre', exact: true }))
  await page.keyboard.press('Enter')
  await card(page, 'Lanterne').getByText('Réservé par Papyrus').waitFor()
  await focused(page.getByRole('button', { name: 'Papyrus l’a acheté : Lanterne' }))

  await sophie.page.goto(lantern)
  await sophie.page.locator('.status-note').filter({ hasText: 'Réservé par Papyrus' }).waitFor()

  // The same choice comes with the versions of a Wish, and Marie can give herself.
  await page.getByRole('button', { name: 'Je l’offre : Écharpe' }).click()
  await panel.getByRole('radio', { name: /Rouge/ }).check()
  await panel.getByRole('radio', { name: 'Moi' }).check()
  await panel.getByRole('button', { name: 'Je l’offre', exact: true }).click()
  await card(page, 'Écharpe').getByText('Tu l’offres · Réservé').waitFor()

  // Marie releases for Papy, then loses her own access: only Papy is left, named on the button.
  await page.getByRole('button', { name: 'Actions pour Lanterne' }).click()
  await page.getByRole('menuitem', { name: 'Papyrus ne l’offre plus' }).click()
  await panel.getByRole('heading', { name: 'Papyrus ne l’offre plus ?' }).waitFor()
  await panel.getByRole('button', { name: 'Ne plus l’offrir' }).click()
  await page.getByRole('button', { name: 'Je l’offre : Lanterne' }).waitFor()
  leaveGroup('a001', 'Marivelle')
  await page.reload()
  await page.getByRole('button', { name: 'Papyrus l’offre : Lanterne' }).click()
  await card(page, 'Lanterne').getByText('Réservé par Papyrus').waitFor()
  assert.equal(await panel.count(), 0)
  assert.deepEqual(await seriousViolations(page), [])
  for (const seen of [errors, sophie.errors]) assert.deepEqual(seen, [])
})

test('A94 signing out leaves nothing of the first page in the HTML', async ({
  assert,
  browserContext,
}) => {
  await using giverContext = await browserContext.browser()!.newContext(phone)
  await member(assert, browserContext, 'Mirandoline')
  const { page, errors } = await member(assert, giverContext, 'Fauvelune')
  const { list } = shareList('dddd', 'Mirandoline', ['Fauvelune'])
  const answer = await page.goto(list)
  assert.include(await answer!.text(), 'Mirandoline ne voit pas ces informations')
  await page.getByRole('link', { name: 'Moi', exact: true }).click()
  await page.getByRole('button', { name: 'Se déconnecter' }).click()
  await page.getByRole('button', { name: 'Se connecter' }).waitFor()
  const html = await page.evaluate(() => document.documentElement.outerHTML)
  assert.notInclude(html, 'Mirandoline')
  assert.notInclude(html, 'Lanterne')
  assert.deepEqual(errors, [])
})

/** A short message on screen, announced once, and clear of the navigation and of the action bar. */
async function expectNotice(assert: Assert, page: Page, message: string) {
  const live = page.locator('[role=status], [role=alert], [aria-live]').filter({ hasText: message })
  await live.first().waitFor()
  assert.equal(await live.count(), 1)
  const covered = await live.evaluate((element) => {
    const box = element.getBoundingClientRect()
    if (box.top < 0 || box.left < 0 || box.bottom > innerHeight || box.right > innerWidth)
      return ['outside the window']
    return ['.app-navigation', '.detail-action'].filter((selector) => {
      const other = document.querySelector(selector)?.getBoundingClientRect()
      return (
        other?.width &&
        other.top < box.bottom &&
        other.bottom > box.top &&
        other.left < box.right &&
        other.right > box.left
      )
    })
  })
  assert.deepEqual(covered, [])
}

test('Direct actions show that they wait, then their result on screen at {width}px')
  .with([
    { key: 'f001', width: 390, height: 844 },
    { key: 'f002', width: 1280, height: 800 },
  ])
  .run(async ({ assert, browserContext }, { key, width, height }) => {
    const ownerName = `Aubeline-${key}`
    await using giverContext = await browserContext.browser()!.newContext(phone)
    await member(assert, browserContext, ownerName)
    const { page, errors } = await member(assert, giverContext, `Sylvestre-${key}`)
    const { list, lantern } = shareList(key, ownerName, [`Sylvestre-${key}`], 9)
    await page.setViewportSize({ width, height })
    const failure = 'L’action n’a pas abouti. Réessaie.'
    let answer: { status: number; json: { message: string } } | null = null
    let release = () => {}
    await page.route(/\/(wishes|reservations)\/[^/]+(\/reservation)?$/, async (route) => {
      if (route.request().method() === 'GET') return route.fallback()
      await new Promise<void>((resolve) => (release = resolve))
      return answer ? route.fulfill(answer) : route.fallback()
    })
    const waits = async () => {
      const button = page.locator('button[aria-busy=true]')
      await button.waitFor()
      const text = await button.innerText()
      assert.equal(text.trim(), 'Un instant…')
      release()
    }

    for (const [url, title] of [
      [list, 'Bougie 9'],
      [lantern, 'Lanterne'],
    ] as const) {
      const give = page.getByRole('button', { name: `Je l’offre : ${title}` })
      const buy = page.getByRole('button', { name: `Je l’ai acheté : ${title}` })
      const bought = page.locator('.status-note').filter({ hasText: 'Tu l’offres · Acheté' })
      await page.goto(url)
      answer = { status: 409, json: { message: 'Quelqu’un vient de le réserver.' } }
      await give.click()
      await waits()
      await expectNotice(assert, page, answer.json.message)
      answer = { status: 500, json: { message: failure } }
      await give.click()
      await waits()
      await expectNotice(assert, page, failure)
      answer = null
      await give.click()
      await waits()
      await expectNotice(assert, page, `Réservé. ${ownerName} ne le voit pas.`)
      await buy.click()
      await waits()
      await bought.waitFor()
      await expectNotice(assert, page, 'Noté comme acheté.')
      await page.getByRole('button', { name: `Actions pour ${title}` }).click()
      await page.getByRole('menuitem', { name: 'Revenir à « Réservé »' }).click()
      await waits()
      await buy.waitFor()
      await expectNotice(assert, page, 'De nouveau réservé.')
      assert.equal(await page.locator('[aria-busy=true]').count(), 0)
      assert.deepEqual(await seriousViolations(page), [])
    }
    assert.deepEqual(
      errors.filter((error) => !error.includes('status of 500')),
      []
    )
  })

test('The focus stays on screen after choosing a version at {width}px')
  .with([
    { key: 'f003', width: 390, height: 844 },
    { key: 'f004', width: 1280, height: 800 },
  ])
  .run(async ({ assert, browserContext }, { key, width, height }) => {
    await using giverContext = await browserContext.browser()!.newContext(phone)
    await member(assert, browserContext, `Clémentin-${key}`)
    const { page, errors } = await member(assert, giverContext, `Ondeline-${key}`)
    const { list } = shareList(key, `Clémentin-${key}`, [`Ondeline-${key}`], 3)
    await page.setViewportSize({ width, height })
    await page.goto(list)
    const give = page.getByRole('button', { name: 'Je l’offre : Écharpe' })
    const buy = page.getByRole('button', { name: 'Je l’ai acheté : Écharpe' })
    // The button sits at the very bottom of what the window shows, above the phone's navigation.
    const navigation = await page.locator('.app-navigation').boundingBox()
    const floor = width < 768 ? navigation!.y : height
    const box = await give.boundingBox()
    await page.setViewportSize({
      width,
      height: Math.ceil(height - (floor - (box!.y + box!.height)) + 4),
    })
    await give.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('radio', { name: /Bleue/ }).focus()
    await page.keyboard.press('Space')
    await page.keyboard.press('Enter')
    await focused(buy)
    await card(page, 'Écharpe').getByText('Tu l’offres · Réservé').waitFor()
    await page.waitForLoadState('networkidle')
    const visible = await buy.evaluate((element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect()
      const notice = document.querySelector('.list-page [role=status]')!.getBoundingClientRect()
      const uncovered = [top + 2, bottom - 2].every((y) =>
        element.contains(document.elementFromPoint((left + right) / 2, y))
      )
      return { uncovered, clear: !notice.width || bottom <= notice.top || top >= notice.bottom }
    })
    assert.deepEqual(visible, { uncovered: true, clear: true })
    assert.deepEqual(errors, [])
  })

test('AUTH-16 no tab shows the previous Account’s Reservations: {ending}, then {next}, tab {tab}')
  .with([
    { key: 'e001', ending: 'logout', next: 'owner', tab: 'shown again' },
    { key: 'e002', ending: 'logout', next: 'owner', tab: 'left open' },
    { key: 'e003', ending: 'logout', next: 'owner', tab: 'restored by the back cache' },
    { key: 'e004', ending: 'logout', next: 'owner', tab: 'away on another site' },
    { key: 'e005', ending: 'logout', next: 'nobody', tab: 'left open' },
    { key: 'e006', ending: 'expired', next: 'owner', tab: 'left open' },
    { key: 'e007', ending: 'revoked', next: 'owner', tab: 'left open' },
  ])
  .run(async ({ assert, browserContext }, { key, ending, next, tab }) => {
    const ownerName = `Mirabelle-${key}`
    const giverName = `Corentin-${key}`
    const owner = await member(assert, browserContext, ownerName)
    await signOut(owner.page)
    const giver = await member(assert, browserContext, giverName)
    const { list, lantern } = shareList(key, ownerName, [giverName])
    await giver.page.goto(list)
    await giver.page.getByRole('button', { name: 'Je l’offre : Lanterne' }).click()
    await card(giver.page, 'Lanterne').getByText('Tu l’offres · Réservé').waitFor()

    // A second tab holds the List in the middle of its history: Back and Forward both cross it.
    const other = await browserContext.newPage()
    const sightings: string[] = []
    await other.exposeFunction('sighted', (path: string) => sightings.push(path))
    await other.addInitScript(watchForSecret)
    await other.goto(list)
    const secret = other.getByText('Tu l’offres · Réservé')
    await secret.waitFor()
    await other.getByRole('link', { name: 'Lanterne', exact: true }).click()
    await other.waitForURL(lantern)
    await secret.waitFor()
    if (tab === 'away on another site') await other.goto('about:blank')

    if (ending === 'logout') await signOut(giver.page)
    else endSession(ending, giverName)
    if (next === 'owner') {
      await signIn(owner.page, ownerName)
    }

    // Slow answers: whatever shows before them comes from the tab alone.
    await browserContext.route('**/*', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 300))
      await route.continue()
    })
    const loaded = other.waitForEvent('load', { timeout: 3000 }).catch(() => null)
    await other.evaluate((how) => {
      if (how === 'shown again') document.dispatchEvent(new Event('visibilitychange'))
      else if (how === 'restored by the back cache')
        dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
      else history.back()
    }, tab)
    const arrived =
      next === 'owner'
        ? other.locator('#main-content').getByRole('heading', { name: /Solstice|Lanterne/ })
        : other.getByRole('button', { name: 'Se connecter' })
    const settled = async () => {
      assert.deepEqual(sightings.slice(0, 1), [])
      await arrived.first().waitFor()
      await other.waitForLoadState('networkidle')
      assert.deepEqual(sightings.slice(0, 1), [])
      assert.notInclude(await other.content(), 'Tu l’offres')
    }
    await loaded
    await settled()
    // The rest of the history is as empty.
    if (tab === 'left open') await other.goForward()
    else await other.goBack()
    await settled()
    assert.deepEqual(
      await other.evaluate(
        (names) => names.filter((name) => JSON.stringify(localStorage).includes(name)),
        [ownerName, giverName, 'Lanterne', 'Solstice']
      ),
      []
    )
  })

test('AUTH-16 no tab shows the previous Account’s Reservations: {incident}')
  .with([
    { key: 'e009', incident: 'the page after the sign-out never arrives' },
    { key: 'e00a', incident: 'the storage of the browser is full' },
  ])
  .run(async ({ assert, browserContext }, { key, incident }) => {
    const full = incident === 'the storage of the browser is full'
    if (full) {
      const filler = await browserContext.newPage()
      await filler.goto(`${production.httpsUrl}/login`)
      await filler.evaluate(() => {
        localStorage.clear()
        for (let size = 2 ** 22, rank = 0; size >= 1; rank++) {
          try {
            localStorage.setItem(`filler-${rank}`, 'x'.repeat(size))
          } catch {
            size = Math.floor(size / 2)
          }
        }
      })
      await filler.close()
    }
    const { owner, ownerName, giver, list, lantern } = await sharedBrowser(
      assert,
      browserContext,
      key
    )
    const other = await browserContext.newPage()
    other.setDefaultTimeout(5000)
    const sightings: string[] = []
    await other.exposeFunction('sighted', (path: string) => sightings.push(path))
    await other.addInitScript(watchForSecret)
    await other.goto(list)
    await other.getByRole('link', { name: 'Lanterne', exact: true }).click()
    await other.waitForURL(lantern)
    await other.getByText('Tu l’offres · Réservé').waitFor()

    if (full) {
      await signOut(giver)
      await signIn(owner, ownerName)
    } else {
      await giver.goto(`${production.httpsUrl}/me`)
      const network = await browserContext.newCDPSession(giver)
      await network.send('Fetch.enable', { patterns: [{ urlPattern: '*/login' }] })
      const refused = new Promise((resolve) =>
        network.once('Fetch.requestPaused', async ({ requestId }) =>
          resolve(
            await network.send('Fetch.failRequest', {
              requestId,
              errorReason: 'AddressUnreachable',
            })
          )
        )
      )
      await giver.getByRole('button', { name: 'Se déconnecter' }).click()
      await refused
    }

    await other.evaluate(() => history.back())
    const arrived = full
      ? other.getByRole('heading', { level: 1, name: 'Solstice' })
      : other.getByRole('button', { name: 'Se connecter' })
    await arrived.waitFor().catch(() => null)
    assert.deepEqual(sightings.slice(0, 1), [])
    await arrived.waitFor()
    assert.notInclude(await other.content(), 'Tu l’offres')
  })

test(
  'AUTH-16 an answer prepared for the previous Account is not shown once another is signed in: {answer}'
)
  .with([
    { key: 'e00b', answer: 'a page' },
    { key: 'e00c', answer: 'an Inertia visit' },
  ])
  .run(async ({ assert, browserContext }, { key, answer }) => {
    const { owner, ownerName, giver, list } = await sharedBrowser(assert, browserContext, key)
    const other = await browserContext.newPage()
    other.setDefaultTimeout(5000)
    const sightings: string[] = []
    await other.exposeFunction('sighted', (path: string) => sightings.push(path))
    await other.addInitScript(watchForSecret, true)
    await other.goto(`${production.httpsUrl}/`)
    const held = production.holdAnswer(new URL(list).pathname)
    const answered = other.waitForResponse(list)
    if (answer === 'a page') await other.evaluate((url) => location.assign(url), list)
    else
      await other
        .locator(`a[href="${new URL(list).pathname}"]`)
        .first()
        .click()
    assert.include(await held.prepared, 'Tu l’offres')
    await signOut(giver)
    await signIn(owner, ownerName)
    held.release()
    await answered

    const arrived = other
      .getByRole('button', { name: 'Se connecter' })
      .or(other.getByRole('heading', { level: 1, name: 'Solstice' }))
    await arrived.waitFor()
    await other.waitForLoadState('networkidle')
    assert.deepEqual(sightings.slice(0, 1), [])
    await arrived.waitFor()
    assert.notInclude(await other.content(), 'Tu l’offres')
  })

test('AUTH-16 no tab shows the previous Account’s Reservations: script {file} is {fate}')
  .with([
    { key: 'e00d', file: 'app', fate: 'lost' },
    { key: 'e00e', file: 'show', fate: 'lost' },
    { key: 'e00f', file: 'gift', fate: 'lost' },
    { key: 'e010', file: 'arrow-left', fate: 'lost' },
    { key: 'e011', file: 'app', fate: 'late' },
  ])
  .run(async ({ assert, browserContext }, { key, file, fate }) => {
    const browser = await sharedBrowser(assert, browserContext, key)
    const other = await browserContext.newPage()
    other.setDefaultTimeout(5000)
    await other.goto(browser.list)
    let missing = 0
    let spared = false
    const released = Promise.withResolvers<void>()
    await forgetAssets(other)
    await browserContext.route(new RegExp(`/assets/${file}[-_][^/]*\\.js$`), async (route) => {
      if (spared) return route.fallback()
      missing++
      if (fate === 'lost') return route.abort()
      await released.promise
      await route.fallback()
    })
    await other.goto(browser.lantern, { waitUntil: 'commit' })
    await other.getByText('Tu l’offres · Réservé').waitFor()
    if (fate === 'lost') await other.waitForLoadState('networkidle')
    assert.isAbove(missing, 0)
    await expectNoLeftover(assert, other, browser, released.resolve, async (act) => {
      spared = true
      await act()
      spared = false
      await forgetAssets(other)
    })
  })

test('AUTH-16 no tab shows the previous Account’s Reservations: a visit is {fate}')
  .with([
    { key: 'e012', fate: 'left by Back' },
    { key: 'e013', fate: 'replaced by another' },
    { key: 'e014', fate: 'stopped by a lost script' },
  ])
  .run(async ({ assert, browserContext }, { key, fate }) => {
    const browser = await sharedBrowser(assert, browserContext, key)
    const other = await browserContext.newPage()
    other.setDefaultTimeout(5000)
    const lantern = other.getByRole('link', { name: 'Lanterne', exact: true })
    await other.goto(browser.list)
    await lantern.click()
    await other.waitForURL(browser.lantern)
    await other.getByRole('link', { name: 'Solstice' }).first().click()
    await other.waitForURL(browser.list)
    using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
    fixture.prepare('DELETE FROM wishes WHERE id = ?').run(browser.scarf.split('/').at(-1)!)

    // The error page is answered, but its component has yet to load.
    const requested = Promise.withResolvers<void>()
    const released = Promise.withResolvers<void>()
    await browserContext.route(/\/assets\/error-[^/]*\.js$/, async (route) => {
      requested.resolve()
      if (fate === 'stopped by a lost script') return route.abort()
      await released.promise
      await route.fallback()
    })
    await other.getByRole('link', { name: 'Écharpe', exact: true }).click()
    await requested.promise
    if (fate === 'left by Back') await other.evaluate(() => history.back())
    if (fate === 'replaced by another') await lantern.click()
    if (fate === 'left by Back') await other.waitForURL(browser.lantern)
    released.resolve()
    if (fate === 'replaced by another') await other.waitForURL(browser.lantern)
    await other.waitForLoadState('networkidle')
    await other.getByText('Tu l’offres · Réservé').waitFor()
    await expectNoLeftover(assert, other, browser)
  })

test('AUTH-16 two tabs of the same Account keep their own history', async ({
  assert,
  browserContext,
}) => {
  const giverContext = await browserContext.browser()!.newContext(phone)
  await member(assert, giverContext, 'Anémonine')
  await giverContext.close()
  const { page, errors } = await member(assert, browserContext, 'Basiléon')
  const { list, lantern } = shareList('e008', 'Anémonine', ['Basiléon'])
  const other = await browserContext.newPage()
  await other.goto(list)
  await other.getByRole('link', { name: 'Lanterne', exact: true }).click()
  await other.waitForURL(lantern)
  await page.goto(list)
  await page.getByRole('button', { name: 'Je l’offre : Lanterne' }).click()
  await card(page, 'Lanterne').getByText('Tu l’offres · Réservé').waitFor()
  await page.goto(`${production.httpsUrl}/no-such-page`)
  await page.goto(`${production.httpsUrl}/me`)

  // Back and Forward still answer from the tab itself, without asking the server.
  await other.bringToFront()
  await browserContext.route('**/*', (route) => route.abort())
  await other.goBack()
  await other.getByRole('heading', { name: 'Solstice' }).waitFor()
  await other.goForward()
  await other.getByRole('heading', { name: 'Solstice' }).waitFor({ state: 'detached' })
  await other.getByRole('button', { name: 'Je l’offre' }).waitFor()
  await browserContext.unroute('**/*')
  await other.reload()
  await other.getByText('Tu l’offres · Réservé').waitFor()
  assert.deepEqual(
    errors.filter((error) => !error.includes('status of 404')),
    []
  )
})

test('AUTH-16 a page found by Back after an error page and a reload leaves with its Account', async ({
  assert,
  browserContext,
}) => {
  const browser = await sharedBrowser(assert, browserContext, 'a002')
  const other = await browserContext.newPage()
  other.setDefaultTimeout(5000)
  await other.goto(browser.lantern)
  await other.getByRole('link', { name: 'Solstice' }).first().click()
  await other.waitForURL(browser.list)
  using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  fixture.prepare('DELETE FROM wishes WHERE id = ?').run(browser.scarf.split('/').at(-1)!)
  await other.getByRole('link', { name: 'Écharpe', exact: true }).click()
  await other.waitForURL(browser.scarf)
  await other.reload({ waitUntil: 'networkidle' })
  await other.goBack()
  await other.waitForFunction(() => document.title.startsWith('Solstice'))
  await expectNoLeftover(assert, other, browser)
})

test('AUTH-16 Back to an entry of the same page does not keep the previous Account’s one', async ({
  assert,
  browserContext,
}) => {
  const { giver, owner, ownerName, list } = await sharedBrowser(assert, browserContext, 'a003')
  const other = await browserContext.newPage()
  other.setDefaultTimeout(5000)
  await other.goto(list)
  await other.evaluate(() => (location.hash = 'main-content'))
  await other.getByText('Tu l’offres · Réservé').waitFor()
  await signOut(giver)
  await signIn(owner, ownerName)
  const reloaded = other.waitForEvent('load')
  await other.evaluate(() => history.back())
  await reloaded
  await other.getByRole('heading', { level: 1, name: 'Solstice' }).waitFor()
  assert.notInclude(await other.content(), 'Tu l’offres')
})

test('AUTH-16 a late answer of the previous Account {times} does not leave the tab {fate}')
  .with([
    { key: 'a004', times: 'twice', late: 2, fate: 'blank' },
    { key: 'a005', times: 'every time', late: Infinity, fate: 'reloading for ever' },
  ])
  .run(async ({ assert, browserContext }, { key, late }) => {
    const { giver, owner, ownerName, list } = await sharedBrowser(assert, browserContext, key)
    const other = await browserContext.newPage()
    other.setDefaultTimeout(5000)
    const sightings: string[] = []
    await other.exposeFunction('sighted', (path: string) => sightings.push(path))
    await other.addInitScript(watchForSecret, true)
    const former = await other.request.get(list)
    const body = await former.body()
    assert.include(body.toString(), 'Tu l’offres')
    const headers = former.headers()
    delete headers['set-cookie']
    await signOut(giver)
    await signIn(owner, ownerName)

    let asked = 0
    await browserContext.route(list, (route) =>
      ++asked > late ? route.fallback() : route.fulfill({ status: 200, headers, body })
    )
    await other.goto(list, { waitUntil: 'commit' })
    if (late === Infinity) {
      await other.waitForFunction(() => history.state?.tries === 3)
      await other.waitForLoadState('networkidle')
      assert.equal(asked, 4)
      assert.isFalse(await other.locator('body').isVisible())
      // Only the late answers kept it hidden.
      await browserContext.unroute(list)
      await other.reload()
    }
    await other.getByRole('heading', { level: 1, name: 'Solstice' }).waitFor()
    assert.deepEqual(sightings.slice(0, 1), [])
    assert.notInclude(await other.content(), 'Tu l’offres')
  })
