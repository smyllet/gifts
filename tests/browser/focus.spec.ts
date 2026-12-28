/// <reference lib="dom" />
import { DatabaseSync } from 'node:sqlite'
import { test } from '@japa/runner'
import type { Locator, Page } from 'playwright'
import { production } from '../bootstrap.js'
import { adopt, card, focused, member, phone, shareList, tabTo } from './gifts.js'

/** Height hidden from an element: by its panel, or else the window, a fixed bar or the notification. */
function hiddenPart(target: Locator) {
  return target.evaluate(async (element) => {
    await new Promise(requestAnimationFrame)
    const { left, right, top, bottom, height } = element.getBoundingClientRect()
    const panel = element.closest('dialog')?.getBoundingClientRect()
    let hidden = Math.max(0, (panel?.top ?? 0) - top, bottom - (panel?.bottom ?? innerHeight))
    if (panel) return Math.min(height, Math.round(hidden))
    for (const cover of document.querySelectorAll('.detail-action, .app-navigation, .toast')) {
      const box = cover.getBoundingClientRect()
      const isOver =
        !cover.contains(element) && cover.checkVisibility() && box.left < right && box.right > left
      if (isOver) hidden = Math.max(hidden, Math.min(bottom, box.bottom) - Math.max(top, box.top))
    }
    return Math.min(height, Math.round(hidden))
  })
}

const scrolled = (page: Page) => page.evaluate(() => scrollY)

test('The focus goes back to the card of a gift just released at {width}x{height}')
  .with([
    { key: 'd100', width: 390, height: 844 },
    { key: 'd101', width: 390, height: 900 },
    { key: 'd102', width: 412, height: 915 },
    { key: 'd103', width: 360, height: 640 },
    { key: 'd104', width: 1280, height: 800 },
  ])
  .run(async ({ assert, browserContext }, { key, width, height }) => {
    await using giverContext = await browserContext.browser()!.newContext(phone)
    await member(assert, browserContext, `Clémentin-${key}`)
    const { page, errors } = await member(assert, giverContext, `Ondeline-${key}`)
    const { list } = shareList(key, `Clémentin-${key}`, [`Ondeline-${key}`], 9)
    await page.setViewportSize({ width, height })
    await page.goto(list)
    const give = page.getByRole('button', { name: 'Je l’offre : Bougie 6' })
    await tabTo(give)
    await page.keyboard.press('Enter')
    await focused(page.getByRole('button', { name: 'Je l’ai acheté : Bougie 6' }))
    await tabTo(page.getByRole('button', { name: 'Actions pour Bougie 6' }), 'Shift+Tab')
    await page.keyboard.press('Enter')
    await focused(page.getByRole('menuitem').first())
    await page.keyboard.press('End')
    await focused(page.getByRole('menuitem', { name: 'Je ne l’offre plus' }))
    await page.keyboard.press('Enter')
    await tabTo(page.getByRole('dialog').getByRole('button', { name: 'Ne plus l’offrir' }))
    await page.keyboard.press('Enter')
    await give.waitFor()

    const link = page.getByRole('link', { name: 'Bougie 6', exact: true })
    await focused(link)
    assert.equal(await hiddenPart(link), 0)
    const before = await scrolled(page)
    await page.keyboard.press('Tab')
    await focused(give)
    assert.equal(await hiddenPart(give), 0)
    assert.isBelow(Math.abs((await scrolled(page)) - before), height / 2)
    assert.deepEqual(errors, [])
  })

test('The focus goes back to the card when someone was faster while the panel was open', async ({
  assert,
  browserContext,
}) => {
  await using giverContext = await browserContext.browser()!.newContext(phone)
  await using otherContext = await browserContext.browser()!.newContext(phone)
  await member(assert, browserContext, 'Clémentin-d110')
  const { page, errors } = await member(assert, giverContext, 'Ondeline-d110')
  const other = await member(assert, otherContext, 'Isoline-d110')
  const { list } = shareList('d110', 'Clémentin-d110', ['Ondeline-d110', 'Isoline-d110'])
  await page.goto(list)
  await tabTo(page.getByRole('button', { name: 'Je l’offre : Écharpe' }))
  await page.keyboard.press('Enter')
  const panel = page.getByRole('dialog')
  await panel.getByRole('radio', { name: /Rouge/ }).and(page.locator(':focus')).waitFor()

  await other.page.goto(list)
  await other.page.getByRole('button', { name: 'Je l’offre : Écharpe' }).click()
  await other.page.getByRole('radio', { name: /Bleue/ }).check()
  await other.page.getByRole('dialog').getByRole('button', { name: 'Je l’offre' }).click()
  await card(other.page, 'Écharpe').getByText('Tu l’offres · Réservé').waitFor()

  await page.keyboard.press('Space')
  await page.keyboard.press('Enter')
  await card(page, 'Écharpe').getByText('Réservé par Isoline-d110').waitFor()
  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden' })
  await focused(page.getByRole('link', { name: 'Écharpe', exact: true }))
  assert.deepEqual(errors, [])
})

test('The focus is not lost with the card of a Wish withdrawn before its gift is released', async ({
  assert,
  browserContext,
}) => {
  await using giverContext = await browserContext.browser()!.newContext(phone)
  await member(assert, browserContext, 'Clémentin-d120')
  const { page, errors } = await member(assert, giverContext, 'Ondeline-d120')
  const { list, lantern } = shareList('d120', 'Clémentin-d120', ['Ondeline-d120'])
  await page.goto(list)
  await page.getByRole('button', { name: 'Je l’offre : Lanterne' }).click()
  await page.getByRole('button', { name: 'Actions pour Lanterne' }).click()
  await page.getByRole('menuitem', { name: 'Je ne l’offre plus' }).click()
  const submit = page.getByRole('dialog').getByRole('button', { name: 'Ne plus l’offrir' })
  await submit.waitFor()
  {
    using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
    const id = lantern.split('/').at(-1)!
    fixture
      .prepare(
        "UPDATE reservations SET wish_id = NULL, withdrawn_at = '2026-01-01' WHERE wish_id = ?"
      )
      .run(id)
    fixture.prepare('DELETE FROM wishes WHERE id = ?').run(id)
  }
  await submit.click()
  await card(page, 'Lanterne').waitFor({ state: 'detached' })
  await page.locator('#main-content:focus').waitFor()
  assert.deepEqual(errors, [])
})

test('No fixed bar hides what the keyboard reaches on a Wish at {width}x{height}')
  .with([
    { key: 'd200', width: 390, height: 844 },
    { key: 'd201', width: 390, height: 900 },
    { key: 'd202', width: 412, height: 915 },
    { key: 'd203', width: 360, height: 640 },
    { key: 'd204', width: 1280, height: 800 },
  ])
  .run(async ({ assert, browserContext }, { key, width, height }) => {
    await using giverContext = await browserContext.browser()!.newContext(phone)
    await member(assert, browserContext, `Clémentin-${key}`)
    const { page, errors } = await member(assert, giverContext, `Ondeline-${key}`)
    const { scarf } = shareList(key, `Clémentin-${key}`, [`Ondeline-${key}`])
    {
      using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
      const id = scarf.split('/').at(-1)!
      fixture.prepare("UPDATE wishes SET url = 'https://exemple.test/' WHERE id = ?").run(id)
      const variant = fixture.prepare(
        "INSERT INTO wish_variants (id, wish_id, name, url, is_preferred, position) VALUES (?, ?, ?, 'https://exemple.test/', 0, ?)"
      )
      for (let rank = 2; rank < 10; rank++) variant.run(`${id}-${rank}`, id, `Teinte ${rank}`, rank)
    }
    await page.setViewportSize({ width, height })
    await page.goto(scarf)
    const links = page.getByRole('link', { name: /Voir sur exemple.test/ })
    assert.equal(await links.count(), 9)
    const back = page.locator('.page-back')
    // The bell of the header, on a phone only: it is one more stop on the way.
    const bell =
      width < 768 ? [page.locator('.topbar').getByRole('link', { name: 'Notifications' })] : []
    const action = page.getByRole('button', { name: 'Je l’offre : Écharpe' })
    const hidden: Array<[string, number, number]> = []
    const walk = async (press: 'Tab' | 'Shift+Tab', stops: Locator[]) => {
      for (const [index, stop] of stops.entries()) {
        await page.keyboard.press(press)
        await focused(stop)
        const part = await hiddenPart(stop)
        if (part) hidden.push([press, index, part])
      }
    }
    await tabTo(back)
    const all = await links.all()
    await walk('Tab', [...bell, ...all, action])
    await walk('Shift+Tab', [...all.toReversed(), ...bell, back])
    assert.deepEqual(hidden, [])
    assert.deepEqual(errors, [])
  })

test('The notification leaves the focused action of the last Wish visible at {width}x{height}')
  .with([
    { key: 'd300', width: 390, height: 844 },
    { key: 'd301', width: 390, height: 900 },
    { key: 'd302', width: 412, height: 915 },
    { key: 'd303', width: 360, height: 640 },
    { key: 'd304', width: 1280, height: 800 },
  ])
  .run(async ({ assert, browserContext }, { key, width, height }) => {
    await using giverContext = await browserContext.browser()!.newContext(phone)
    await member(assert, browserContext, `Clémentin-${key}`)
    const { page, errors } = await member(assert, giverContext, `Ondeline-${key}`)
    const { list, scarf } = shareList(key, `Clémentin-${key}`, [`Ondeline-${key}`], 5)
    {
      using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
      fixture.prepare('UPDATE wishes SET position = 99 WHERE id = ?').run(scarf.split('/').at(-1)!)
    }
    await page.setViewportSize({ width, height })
    await page.goto(list)
    await tabTo(page.getByRole('button', { name: 'Je l’offre : Écharpe' }))
    await page.keyboard.press('Enter')
    await page.getByRole('radio', { name: /Rouge/ }).and(page.locator(':focus')).waitFor()
    await page.keyboard.press('Space')
    await page.keyboard.press('Enter')
    const buy = page.getByRole('button', { name: 'Je l’ai acheté : Écharpe' })
    await focused(buy)
    await page.locator('.toast').filter({ hasText: 'Réservé.' }).waitFor()
    assert.equal(await hiddenPart(buy), 0)
    assert.deepEqual(errors, [])
  })

test(
  'SUR-1 no fixed bar hides « Proposer une surprise » from the keyboard at {width}x{height}, {wishes} Wishes'
)
  .with([
    { key: 'd400', width: 390, height: 844, wishes: 5 },
    { key: 'd401', width: 390, height: 700, wishes: 5 },
    { key: 'd402', width: 360, height: 640, wishes: 5 },
    { key: 'd403', width: 360, height: 560, wishes: 0 },
    { key: 'd404', width: 1280, height: 800, wishes: 5 },
  ])
  .run(async ({ assert, browserContext }, { key, width, height, wishes }) => {
    await using authorContext = await browserContext.browser()!.newContext(phone)
    await member(assert, browserContext, `Clémentin-${key}`)
    const { page, errors } = await member(assert, authorContext, `Ondeline-${key}`)
    const { list } = shareList(key, `Clémentin-${key}`, [`Ondeline-${key}`], 3)
    if (!wishes) {
      using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
      fixture.prepare('DELETE FROM wishes WHERE list_id = ?').run(list.split('/').at(-1)!)
    }
    await page.setViewportSize({ width, height })
    await page.goto(list)
    assert.equal(await page.locator('.wish-card').count(), wishes)
    const propose = page.getByRole('button', { name: 'Proposer une surprise' })
    await tabTo(propose)
    assert.equal(await hiddenPart(propose), 0)
    assert.deepEqual(errors, [])
  })

test(
  'SUR-1 a Surprise that could not be sent says so on screen, and the panel follows the keyboard at {width}x{height}'
)
  .with([
    { key: 'd500', width: 390, height: 844 },
    { key: 'd501', width: 360, height: 640 },
    { key: 'd502', width: 1280, height: 800 },
  ])
  .run(async ({ assert, browserContext }, { key, width, height }) => {
    await using authorContext = await browserContext.browser()!.newContext(phone)
    await member(assert, browserContext, `Clémentin-${key}`)
    const { page, errors } = await member(assert, authorContext, `Ondeline-${key}`)
    const { list } = shareList(key, `Clémentin-${key}`, [`Ondeline-${key}`])
    for (const name of ['Papyrus', 'Mamiris', 'Tontonin'])
      adopt(key, `Ondeline-${key}`, `${name}-${key}`)
    await page.setViewportSize({ width, height })
    // Before the page opens: a route set just before the request can miss it.
    await page.route('**/surprises', (route) => route.abort())
    await page.goto(list)
    await tabTo(page.getByRole('button', { name: 'Proposer une surprise' }))
    await page.keyboard.press('Enter')
    const panel = page.getByRole('dialog')
    await panel.getByLabel('Titre').and(page.locator(':focus')).waitFor()
    await page.keyboard.type('Kaléidoscope')
    await tabTo(panel.getByRole('radio', { name: 'Moi' }))
    await page.keyboard.press('Space')
    const submit = panel.getByRole('button', { name: 'Proposer', exact: true })
    await tabTo(submit)

    // The keyboard goes round the panel, both ways.
    const closing = panel.getByRole('button', { name: 'Fermer' })
    await page.keyboard.press('Tab')
    await focused(closing)
    const hidden = [await hiddenPart(closing)]
    await page.keyboard.press('Shift+Tab')
    await focused(submit)
    hidden.push(await hiddenPart(submit))

    await page.keyboard.press('Enter')
    const failure = panel
      .getByRole('alert')
      .filter({ hasText: 'Pas de connexion. Réessaie dans un instant' })
    await failure.waitFor()
    hidden.push(await hiddenPart(failure))
    assert.deepEqual(hidden, [0, 0, 0])
    await failure.and(page.locator(':focus')).waitFor()

    await page.unroute('**/surprises')
    await tabTo(submit)
    await page.keyboard.press('Enter')
    await card(page, 'Kaléidoscope').getByText('Proposée par toi').waitFor()
    assert.deepEqual(
      errors.filter((error) => !error.includes('net::ERR_FAILED')),
      []
    )
  })

test('No fixed bar hides what the keyboard reaches in my gifts at {width}x{height}')
  .with([
    { key: 'd600', width: 390, height: 844 },
    { key: 'd601', width: 390, height: 700 },
    { key: 'd602', width: 412, height: 915 },
    { key: 'd603', width: 360, height: 640 },
    { key: 'd604', width: 1280, height: 800 },
  ])
  .run(async ({ assert, browserContext }, { key, width, height }) => {
    await using giverContext = await browserContext.browser()!.newContext(phone)
    await member(assert, browserContext, `Clémentin-${key}`)
    const { page, errors } = await member(assert, giverContext, `Ondeline-${key}`)
    const { list, lantern } = shareList(key, `Clémentin-${key}`, [`Ondeline-${key}`], 1)
    await page.goto(list)
    for (const title of ['Lanterne', 'Bougie 1']) {
      await page.getByRole('button', { name: `Je l’offre : ${title}`, exact: true }).click()
      await card(page, title).getByText('Tu l’offres · Réservé').waitFor()
    }
    // Once they manage someone, giving asks in whose name.
    for (const name of ['Papyrus', 'Mamiris', 'Tontonin'])
      adopt(key, `Ondeline-${key}`, `${name}-${key}`)
    const id = lantern.split('/').at(-1)!
    {
      // « Lanterne » is changed, then bought: its page has a change to look at and no fixed action.
      using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
      fixture
        .prepare("UPDATE wishes SET price_cents = 990, url = 'https://exemple.test/' WHERE id = ?")
        .run(id)
      fixture.prepare("UPDATE reservations SET status = 'bought' WHERE wish_id = ?").run(id)
    }
    await page.setViewportSize({ width, height })
    const hidden: Array<[string, string, string, number]> = []
    const reached: number[] = []
    const walk = async (press: 'Tab' | 'Shift+Tab') => {
      const inside = page.locator('#main-content :focus')
      let stops = 0
      for (
        await page.keyboard.press(press);
        await inside.count();
        await page.keyboard.press(press)
      ) {
        const part = await hiddenPart(inside)
        if (part) hidden.push([new URL(page.url()).pathname, press, await inside.innerText(), part])
        stops++
      }
      reached.push(stops)
    }
    const gifts = `${production.httpsUrl}/gifts`
    await page.goto(gifts)
    const gift = (await page
      .getByRole('link', { name: 'Lanterne', exact: true })
      .getAttribute('href'))!
    for (const address of [gifts, `${gifts}?tab=past`, new URL(gift, gifts).href]) {
      await page.goto(address)
      await page.locator('#main-content').waitFor()
      await tabTo(page.locator('#main-content :is(a, button)').first())
      await page.keyboard.press('Shift+Tab')
      await walk('Tab')
      await walk('Shift+Tab')
    }
    assert.deepEqual(hidden, [])
    assert.equal(reached[0], reached[1])
    assert.isAbove(Math.min(...reached), 0)
    assert.deepEqual(errors, [])
  })
