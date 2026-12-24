/// <reference lib="dom" />
import type { Assert } from '@japa/assert'
import { DatabaseSync } from 'node:sqlite'
import { test } from '@japa/runner'
import type { BrowserContext, Page } from 'playwright'
import { production } from '../bootstrap.js'
import {
  adopt,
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

/** Reports, from now on and on every later page, anything on screen that tells of a Reservation. */
async function watchForGifts(page: Page) {
  const sightings: string[] = []
  await page.exposeFunction('spotted', (sighting: string) => sightings.push(sighting))
  const watch = () => {
    const { spotted } = window as unknown as { spotted: (sighting: string) => void }
    setInterval(() => {
      for (const element of document.querySelectorAll('#main-content *')) {
        const secret = /Réservé|Acheté|offre|acheté/.exec(element.textContent ?? '')
        if (secret && element.checkVisibility()) spotted(`${secret} ${location.href}`)
      }
    }, 5)
  }
  await page.addInitScript(watch)
  await page.evaluate(watch)
  return sightings
}

/** A giver whose « Lanterne » is reserved, on the ordinary List of `ownerName`. */
async function givenList(assert: Assert, browserContext: BrowserContext, key: string) {
  const ownerName = `Oursonne-${key}`
  const owner = await member(assert, browserContext, ownerName)
  await signOut(owner.page)
  const { page, errors } = await member(assert, browserContext, `Tisserand-${key}`)
  const urls = shareList(key, ownerName, [`Tisserand-${key}`])
  await page.goto(urls.list)
  await page.getByRole('button', { name: 'Je l’offre : Lanterne' }).click()
  await card(page, 'Lanterne').getByText('Tu l’offres · Réservé').waitFor()
  return { page, errors, owner: owner.page, ownerName, ...urls }
}

const banner = (page: Page) => page.locator('.secrecy-banner.is-neutral')

async function enter(page: Page) {
  await page.getByRole('button', { name: 'Actions de la liste' }).click()
  await page.getByRole('menuitem', { name: 'Vue neutre' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Vue neutre', exact: true }).click()
  await banner(page).waitFor()
}

test('LST-9 the neutral view shows no gift on any page, by any way, until it is left', async ({
  assert,
  browserContext,
}) => {
  const { page, errors, ownerName, list, lantern, scarf } = await givenList(
    assert,
    browserContext,
    'b001'
  )
  const panel = page.getByRole('dialog')
  const trigger = page.getByRole('button', { name: 'Actions de la liste' })
  // Ordinary pages before and after the List in the history of the tab.
  await page.goto(lantern)
  await page.getByRole('link', { name: 'Solstice' }).first().click()
  await page.waitForURL(list)

  await tabTo(trigger)
  await page.keyboard.press('Enter')
  await focused(page.getByRole('menuitem', { name: 'Vue neutre' }))
  await page.keyboard.press('Enter')
  await panel.getByRole('heading', { name: 'Passer en vue neutre ?' }).waitFor()
  await panel
    .getByText(
      `La liste s’affiche sans aucune réservation ni surprise, pour la parcourir avec ${ownerName}.`
    )
    .waitFor()
  await focused(panel.getByRole('button', { name: 'Annuler' }))
  assert.deepEqual(await seriousViolations(page), [])
  await page.keyboard.press('Enter')
  await panel.waitFor({ state: 'hidden' })
  await focused(trigger)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await tabTo(panel.getByRole('button', { name: 'Vue neutre', exact: true }))
  await page.keyboard.press('Enter')
  await banner(page).waitFor()
  await panel.waitFor({ state: 'hidden' })
  const sightings = await watchForGifts(page)
  assert.equal(page.url(), `${list}?view=neutral`)
  await page.getByText('Vue neutre activée.').waitFor()
  await focused(page.getByRole('button', { name: 'Quitter la vue neutre' }))
  assert.equal(await trigger.count(), 0)
  assert.deepEqual(await seriousViolations(page), [])

  const neutralList = async () => {
    await page.waitForURL(`${list}?view=neutral`)
    await banner(page).waitFor()
  }
  const neutralWish = async (url: string) => {
    await page.waitForURL(`${url}?view=neutral`)
    await page.locator('.detail').waitFor()
  }
  // From one Wish to the next, then back by the history.
  await page.getByRole('link', { name: 'Lanterne', exact: true }).click()
  await neutralWish(lantern)
  await page.getByRole('link', { name: 'Solstice' }).first().click()
  await neutralList()
  await page.getByRole('link', { name: 'Écharpe', exact: true }).click()
  await neutralWish(scarf)
  await page.goBack()
  await neutralList()
  await page.goForward()
  await neutralWish(scarf)
  // An ordinary address, typed or reloaded, and another way through the application.
  await page.goto(lantern)
  await neutralWish(lantern)
  await page.reload()
  await neutralWish(lantern)
  await page.getByRole('link', { name: 'Accueil' }).last().click()
  await page.getByRole('heading', { name: /Bonjour/ }).waitFor()
  await page
    .locator(`#main-content a[href*="${new URL(list).pathname}"]`)
    .first()
    .click()
  await neutralList()
  // An error page changes nothing.
  await page.goto(`${production.httpsUrl}/lists/no-such-list`)
  await page.getByText('Page introuvable').waitFor()
  await page.goto(list)
  await neutralList()
  // Nothing remains of the ordinary pages seen before.
  assert.isAbove(await walkBack(page), 8)
  assert.deepEqual(sightings.slice(0, 1), [])

  await page.goto(list)
  await neutralList()
  await page.getByRole('button', { name: 'Quitter la vue neutre' }).click()
  await panel.getByRole('heading', { name: 'Quitter la vue neutre ?' }).waitFor()
  await panel
    .getByText('Les réservations et les surprises seront de nouveau visibles à l’écran.')
    .waitFor()
  assert.deepEqual(await seriousViolations(page), [])
  await panel.getByRole('button', { name: 'Annuler' }).and(page.locator(':focus')).waitFor()
  assert.deepEqual(sightings.slice(0, 1), [])
  await panel.getByRole('button', { name: 'Quitter', exact: true }).click()
  await card(page, 'Lanterne').getByText('Tu l’offres · Réservé').waitFor()
  await page.getByText('Vue normale.').waitFor()
  assert.equal(page.url(), list)
  await page.getByRole('link', { name: 'Lanterne', exact: true }).click()
  await page.waitForURL(lantern)
  await page.getByText('Tu l’offres · Réservé').waitFor()
  assert.deepEqual(
    errors.filter((error) => !error.includes('status of 404')),
    []
  )
})

test('LST-9 Back never finds an ordinary page seen before the neutral view: {way}')
  .with([
    { key: 'b002', way: 'visits of the same page' },
    { key: 'b003', way: 'pages loaded by their address' },
    { key: 'b004', way: 'the address of the neutral view typed' },
  ])
  .run(async ({ assert, browserContext }, { key, way }) => {
    const { page, list, lantern } = await givenList(assert, browserContext, key)
    if (way === 'visits of the same page') {
      await page.getByRole('link', { name: 'Lanterne', exact: true }).click()
      await page.waitForURL(lantern)
      await page.getByRole('link', { name: 'Solstice' }).first().click()
      await page.waitForURL(list)
    } else {
      await page.goto(lantern)
      await page.goto(list)
    }
    await page.getByText('Tu l’offres · Réservé').waitFor()
    if (way === 'the address of the neutral view typed') {
      await page.goto(`${list}?view=neutral`)
      await banner(page).waitFor()
    } else await enter(page)
    await page.waitForLoadState('networkidle')
    const sightings = await watchForGifts(page)
    for (const move of ['back', 'back', 'forward', 'back', 'forward', 'forward'] as const) {
      // The tab first moves to the entry, which can still be the one of an ordinary page.
      const moved = page.waitForEvent('framenavigated')
      await page.evaluate((to) => history[to](), move)
      await moved
      await page.waitForURL(/view=neutral/)
      await page.waitForLoadState('networkidle')
      await page.getByRole('heading', { level: 1 }).waitFor()
      assert.include(page.url(), 'view=neutral')
    }
    assert.deepEqual(sightings.slice(0, 1), [])
  })

test('The keyboard goes in and out of the neutral view without moving the page', async ({
  assert,
  browserContext,
}) => {
  const { page, errors } = await givenList(assert, browserContext, 'b00a')
  const panel = page.getByRole('dialog')
  const menu = page.getByRole('button', { name: 'Actions de la liste' })
  const quit = page.getByRole('button', { name: 'Quitter la vue neutre' })
  await tabTo(menu)
  await page.keyboard.press('Enter')
  await focused(page.getByRole('menuitem', { name: 'Vue neutre' }))
  await page.keyboard.press('Enter')
  await tabTo(panel.getByRole('button', { name: 'Vue neutre', exact: true }))
  await page.keyboard.press('Enter')
  await page.getByText('Vue neutre activée.').waitFor()
  await focused(quit)
  assert.equal(await page.evaluate(() => scrollY), 0)

  await page.keyboard.press('Enter')
  await tabTo(panel.getByRole('button', { name: 'Quitter', exact: true }))
  await page.keyboard.press('Enter')
  await page.getByText('Vue normale.').waitFor()
  await focused(menu)
  assert.equal(await page.evaluate(() => scrollY), 0)
  assert.deepEqual(errors, [])
})

test('LST-9 a reservation under way when the neutral view opens shows nothing there', async ({
  assert,
  browserContext,
}) => {
  const { page, errors, list } = await givenList(assert, browserContext, 'b005')
  const { pathname } = new URL(list)
  await page.getByRole('button', { name: 'Je l’ai acheté : Lanterne' }).waitFor()
  const reload = production.holdAnswer(pathname)
  await page.getByRole('button', { name: 'Je l’ai acheté : Lanterne' }).click()
  assert.include(await reload.prepared, 'Tu l’offres')
  await page.getByText('Noté comme acheté.').waitFor()
  await enter(page)
  const sightings = await watchForGifts(page)
  const answered = page.waitForResponse(list).catch(() => null)
  reload.release()
  await Promise.race([answered, page.waitForLoadState('networkidle')])
  await page.waitForLoadState('networkidle')
  await banner(page).waitFor()
  assert.equal(page.url(), `${list}?view=neutral`)
  assert.deepEqual(sightings.slice(0, 1), [])

  // The browser is still in the neutral view.
  await page.goto(list)
  await banner(page).waitFor()
  assert.deepEqual(sightings.slice(0, 1), [])
  assert.deepEqual(errors, [])
})

test('LST-9 the neutral view stays as it was when its answer is lost', async ({
  assert,
  browserContext,
}) => {
  const { page, list } = await givenList(assert, browserContext, 'b006')
  const panel = page.getByRole('dialog')
  const failure = page.getByText('L’action a échoué. Réessaie.')
  const lost = /\/(lists\/|neutral-view)/
  await page.route(lost, (route) => route.abort())
  await page.getByRole('button', { name: 'Actions de la liste' }).click()
  await page.getByRole('menuitem', { name: 'Vue neutre' }).click()
  await panel.getByRole('button', { name: 'Vue neutre', exact: true }).click()
  await failure.waitFor()
  await card(page, 'Lanterne').getByText('Tu l’offres · Réservé').waitFor()
  assert.equal(page.url(), list)
  await page.unroute(lost)
  await page.reload()
  await card(page, 'Lanterne').getByText('Tu l’offres · Réservé').waitFor()

  await enter(page)
  const sightings = await watchForGifts(page)
  await page.route(lost, (route) => route.abort())
  await page.getByRole('button', { name: 'Quitter la vue neutre' }).click()
  await panel.getByRole('button', { name: 'Quitter', exact: true }).click()
  await failure.waitFor()
  await banner(page).waitFor()
  await page.unroute(lost)
  await page.goto(list)
  await banner(page).waitFor()
  assert.deepEqual(sightings.slice(0, 1), [])
})

test('LST-9 the neutral view ends with the session of its tab', async ({
  assert,
  browserContext,
}) => {
  const { page, list } = await givenList(assert, browserContext, 'b007')
  await enter(page)
  await signOut(page)
  await signIn(page, 'Tisserand-b007')
  await page.goto(list)
  await page.getByRole('heading', { level: 1, name: 'Solstice' }).waitFor()
  assert.equal(page.url(), list)
  assert.equal(await banner(page).count(), 0)
})

test('LST-9 the List of a Person without Account offers the neutral view at once', async ({
  assert,
  browserContext,
}) => {
  const { page, errors } = await member(assert, browserContext, 'Garance')
  const { list } = shareList('b008', 'Garance', [])
  adopt('b008', 'Garance', 'Noisette')
  {
    using fixture = new DatabaseSync(production.databasePath)
    fixture
      .prepare(
        "UPDATE lists SET person_id = (SELECT id FROM people WHERE name = 'Noisette') WHERE id = ?"
      )
      .run(list.split('/').at(-1)!)
  }
  await page.goto(list)
  await page.getByText('Noisette ne doit pas voir cet écran').waitFor()
  await page.getByRole('button', { name: 'Je l’offre : Lanterne' }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Ajouter un souhait' }).count(), 1)
  await tabTo(page.locator('.secrecy-banner').getByRole('button', { name: 'Vue neutre' }))
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: 'Vue neutre', exact: true }).click()
  await banner(page).waitFor()
  // Its Manager only reads there: nothing on the page says who may change it.
  assert.equal(await page.getByRole('button', { name: /Lanterne|souhait|liste/ }).count(), 0)
  assert.deepEqual(await seriousViolations(page), [])
  await page.getByRole('button', { name: 'Quitter la vue neutre' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Quitter', exact: true }).click()
  await page.getByRole('button', { name: 'Je l’offre : Lanterne' }).waitFor()
  assert.deepEqual(errors, [])
})

test('LST-9 a List created from a neutral tab opens in its neutral view', async ({
  assert,
  browserContext,
}) => {
  const { page, errors } = await member(assert, browserContext, 'Hermine')
  const { list } = shareList('b009', 'Hermine', [])
  adopt('b009', 'Hermine', 'Pistache')
  await page.goto(`${production.httpsUrl}/my-lists`)
  const create = page.getByRole('button', { name: 'Créer une liste pour Pistache' })
  const name = page.getByRole('dialog').getByLabel('Nom')
  await create.click()
  await name.fill('Équinoxe')
  await name.press('Enter')
  const title = page.getByRole('heading', { level: 1, name: 'Équinoxe' })
  await title.waitFor()
  // Pistache has no Account: the banner itself offers the neutral view, and must be readable.
  // axe does not report a text of the very color of its background.
  const offer = page.locator('.secrecy-banner').getByRole('button')
  const [text, background] = await offer.evaluate((button) => {
    const { color, backgroundColor } = getComputedStyle(button)
    return [color, backgroundColor]
  })
  assert.notEqual(text, background)
  await enter(page)

  await page.getByRole('link', { name: 'Mes listes' }).first().click()
  await create.click()
  await name.fill('Équinoxe')
  await name.press('Enter')
  await title.waitFor()
  await banner(page).waitFor()
  assert.match(page.url(), /\?view=neutral$/)
  assert.notEqual(page.url(), `${list}?view=neutral`)
  assert.deepEqual(errors, [])
})

/** What an answer can hold of a Reservation, in a page or in the data of one. */
const giftsIn = (answers: string[]) =>
  answers
    .filter((answer) => /Tu l’offres|Je l’offre|secrets(":|&quot;:)\{/.test(answer))
    .map((answer) => answer.slice(0, 160))

test('LST-9 the network never brings a gift to a browser in the neutral view', async ({
  assert,
  browserContext,
}) => {
  const { page, list, lantern, scarf } = await givenList(assert, browserContext, 'b00b')
  await page.getByRole('link', { name: 'Lanterne', exact: true }).click()
  await page.waitForURL(lantern)
  await page.getByRole('link', { name: 'Solstice' }).first().click()
  await page.waitForURL(list)
  await page.waitForLoadState('networkidle')

  const answers = production.recordAnswers()
  await enter(page)
  const at = async (tab: Page, url: string) => {
    await tab.waitForURL(`${url}?view=neutral`)
    await banner(tab).waitFor()
    await tab.waitForLoadState('networkidle')
  }
  await at(page, list)
  const neighbour = await browserContext.newPage()
  neighbour.setDefaultTimeout(8000)
  for (const tab of [page, neighbour]) {
    for (const url of [list, lantern, scarf]) {
      await tab.goto(url)
      await at(tab, url)
      await tab.reload()
      await at(tab, url)
    }
    await tab.goBack()
    await at(tab, lantern)
    await tab.goBack()
    await at(tab, list)
    await tab.goForward()
    await at(tab, lantern)
    await tab.getByRole('link', { name: 'Solstice' }).first().click()
    await at(tab, list)
  }
  // The ordinary pages of before are asked again, as nothing remains of them.
  await walkBack(page)
  // What a prefetch or a partial reload written by hand would get.
  await page.goto(`${list}?view=neutral`)
  await at(page, list)
  const [, version] = /"version":"([^"]+)"/.exec(answers.join('\n'))!
  const inertia = { 'X-Inertia': 'true', 'X-Inertia-Version': version! }
  for (const [url, component] of [
    [list, 'lists/show'],
    [lantern, 'wishes/show'],
  ] as const)
    for (const headers of [
      { ...inertia, Purpose: 'prefetch' },
      {
        ...inertia,
        'X-Inertia-Partial-Component': component,
        'X-Inertia-Partial-Data': 'secrets',
      },
    ]) {
      const answer = await page.request.get(url, { headers })
      assert.equal(answer.status(), 200)
    }
  const heard = [...answers]
  assert.deepEqual(giftsIn(heard), [])
  // Every address was really listened to, by the page and by its data.
  for (const url of [list, lantern, scarf]) {
    const { pathname } = new URL(url)
    for (const start of [`GET ${pathname} 302 `, `GET ${pathname}?view=neutral 200 `])
      assert.isTrue(
        heard.some((answer) => answer.startsWith(start)),
        start
      )
  }

  // The same ears hear the gifts as soon as the neutral view is left.
  const after = production.recordAnswers()
  await page.getByRole('button', { name: 'Quitter la vue neutre' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Quitter', exact: true }).click()
  await page.getByText('Vue normale.').waitFor()
  assert.lengthOf(giftsIn(after), 1)
  await page.goto(lantern)
  await page.getByText('Tu l’offres · Réservé').waitFor()
  assert.lengthOf(giftsIn(after), 2)
})

test('LST-9 a tab left on an ordinary page follows the browser into the neutral view', async ({
  assert,
  browserContext,
}) => {
  const { page: neighbour, list, lantern } = await givenList(assert, browserContext, 'b00c')
  const page = await browserContext.newPage()
  page.setDefaultTimeout(8000)
  await page.goto(list)
  await enter(page)
  await page.waitForLoadState('networkidle')

  // The tab has not been looked at since: a gift changed there is refused, and the page
  // that follows is the neutral one.
  const answers = production.recordAnswers()
  await neighbour.evaluate(() =>
    document.querySelector<HTMLElement>('[aria-label="Je l’ai acheté : Lanterne"]')!.click()
  )
  await banner(neighbour).waitFor()
  assert.equal(neighbour.url(), `${list}?view=neutral`)
  await neighbour.getByText('La vue neutre est activée dans ce navigateur').waitFor()
  await neighbour.waitForLoadState('networkidle')
  const [refusal] = answers.filter((answer) => answer.startsWith('PUT '))
  assert.match(refusal!, /^PUT \S+ 409 .*La vue neutre est activée dans ce navigateur/s)
  assert.deepEqual(giftsIn(answers), [])
  using fixture = new DatabaseSync(production.databasePath, { readOnly: true })
  const reservation = fixture
    .prepare('SELECT status FROM reservations WHERE wish_id = ?')
    .get(new URL(lantern).pathname.split('/').at(-1)!)
  assert.equal(reservation!.status, 'reserved')
})

test('LST-9 a browser closed without leaving the neutral view opens again in it', async ({
  assert,
  browser,
  browserContext,
}) => {
  const { page, list, lantern } = await givenList(assert, browserContext, 'b00d')
  await enter(page)
  const storageState = await browserContext.storageState()
  await browserContext.close()

  const reopened = await browser.newContext({ ...phone, storageState })
  const tab = await reopened.newPage()
  tab.setDefaultTimeout(8000)
  const quit = tab.getByRole('button', { name: 'Quitter la vue neutre' })
  const answers = production.recordAnswers()
  for (const url of [list, lantern]) {
    await tab.goto(url)
    await quit.waitFor()
    assert.equal(tab.url(), `${url}?view=neutral`)
  }
  assert.deepEqual(giftsIn(answers), [])
  assert.deepEqual(await seriousViolations(tab), [])

  // The way out is on the page of a Wish too, by the keyboard alone.
  await tabTo(quit)
  await tab.keyboard.press('Enter')
  await tabTo(tab.getByRole('dialog').getByRole('button', { name: 'Quitter', exact: true }))
  await tab.keyboard.press('Enter')
  await tab.getByText('Vue normale.').waitFor()
  await tab.getByText('Tu l’offres · Réservé').waitFor()
  assert.equal(tab.url(), lantern)
  await tab.locator('#main-content:focus').waitFor()
  await reopened.close()
})

test('LST-9 a page of a Wish made before the neutral view never shows after it', async ({
  assert,
  browserContext,
}) => {
  const { page, list, lantern } = await givenList(assert, browserContext, 'b00e')
  const late = await browserContext.newPage()
  late.setDefaultTimeout(8000)
  const { pathname } = new URL(lantern)
  const sightings = await watchForGifts(late)
  // Asked by a link, then by its address.
  for (const typed of [false, true]) {
    await late.goto(list)
    await late.getByRole('heading', { level: 1, name: 'Solstice' }).waitFor()
    const answer = production.holdAnswer(pathname)
    const asked = typed
      ? late.goto(lantern).catch(() => null)
      : late.getByRole('link', { name: 'Lanterne', exact: true }).click()
    assert.include(await answer.prepared, 'Tu l’offres')
    await page.goto(list)
    await enter(page)
    sightings.length = 0
    answer.release()
    await asked
    await late.waitForURL(`${lantern}?view=neutral`)
    await banner(late).waitFor()
    assert.equal(await late.getByText(/Tu l’offres/).count(), 0)
    // The List left behind keeps its ordinary screen until the answer: only the Wish counts.
    assert.deepEqual(
      sightings.filter((sighting) => sighting.includes(pathname)),
      []
    )

    await page.getByRole('button', { name: 'Quitter la vue neutre' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Quitter', exact: true }).click()
    await page.getByText('Vue normale.').waitFor()
  }
})

test('LST-9 the message of a gift changed just before the neutral view goes with it: {where}')
  .with([
    { key: 'b00f', where: 'List' },
    { key: 'b010', where: 'Wish' },
  ])
  .run(async ({ assert, browserContext }, { key, where }) => {
    const { page: neighbour, list, lantern } = await givenList(assert, browserContext, key)
    const shown = where === 'List' ? list : lantern
    await neighbour.goto(shown)
    const buy = neighbour.getByRole('button', { name: 'Je l’ai acheté : Lanterne' })
    await buy.waitFor()
    using fixture = new DatabaseSync(production.databasePath, { readOnly: true })
    const reservation = fixture
      .prepare('SELECT id FROM reservations WHERE wish_id = ?')
      .get(new URL(lantern).pathname.split('/').at(-1)!)
    const answer = production.holdAnswer(`/reservations/${reservation!.id}`)
    await buy.click()
    assert.include(await answer.prepared, 'Noté comme acheté.')
    const page = await browserContext.newPage()
    page.setDefaultTimeout(8000)
    await page.goto(list)
    await enter(page)
    answer.release()
    await banner(neighbour).waitFor()
    await neighbour.waitForLoadState('networkidle')
    assert.equal(neighbour.url(), `${shown}?view=neutral`)
    assert.notInclude(await neighbour.locator('#main-content').innerText(), 'acheté')
  })

// The cookie comes with the headers: the browser is in the neutral view, but no page says so.
test('An answer cut after its headers still takes the gifts away from the screen', async ({
  assert,
  browserContext,
}) => {
  const { page, list } = await givenList(assert, browserContext, 'b0a6')
  const cut = production.cutAnswer(`${new URL(list).pathname}?view=neutral`)
  await page.getByRole('button', { name: 'Actions de la liste' }).click()
  await page.getByRole('menuitem', { name: 'Vue neutre' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Vue neutre', exact: true }).click()
  await cut
  // Nothing else is done in the tab: it leaves the ordinary page by itself.
  await page.waitForURL(`${list}?view=neutral`)
  await banner(page).waitFor()
  assert.equal(await page.getByText('Tu l’offres').count(), 0)
})
