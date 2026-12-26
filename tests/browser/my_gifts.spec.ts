/// <reference lib="dom" />
import type { Assert } from '@japa/assert'
import { randomUUIDv7 } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { test } from '@japa/runner'
import type { BrowserContext, Page } from 'playwright'
import { production } from '../bootstrap.js'
import {
  adopt,
  card,
  focused,
  leaveGroup,
  member,
  phone,
  seriousViolations,
  shareList,
  signOut,
  tabTo,
} from './gifts.js'

const gifts = () => `${production.httpsUrl}/gifts`
const panelOf = (page: Page) => page.getByRole('dialog')

function change(sql: string, ...values: string[]) {
  // The instance may be writing at the same moment: wait for it.
  using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  if (!fixture.prepare(sql).run(...values).changes) throw new Error(`Nothing changed: ${sql}`)
}

/** A giver of « Lanterne » and of « Écharpe » in red, on the List of someone else. */
async function givenGifts(assert: Assert, context: BrowserContext, key: string) {
  const ownerName = `Oursonne-${key}`
  const giverName = `Tisserand-${key}`
  const owner = await member(assert, context, ownerName)
  await signOut(owner.page)
  const { page, errors } = await member(assert, context, giverName)
  const urls = shareList(key, ownerName, [giverName])
  await page.goto(urls.list)
  await page.getByRole('button', { name: 'Je l’offre : Lanterne' }).click()
  await card(page, 'Lanterne').getByText('Tu l’offres · Réservé').waitFor()
  await page.getByRole('button', { name: 'Je l’offre : Écharpe' }).click()
  await panelOf(page).getByRole('radio', { name: /Rouge/ }).check()
  await panelOf(page).getByRole('button', { name: 'Je l’offre', exact: true }).click()
  await card(page, 'Écharpe').getByText('Tu l’offres · Réservé').waitFor()
  return { page, errors, ownerName, giverName, ...urls }
}

test('GFT-11 Paul sees the change then the removal, while Léa changes her List as ever', async ({
  assert,
  browserContext,
}) => {
  await using paulContext = await browserContext.browser()!.newContext(phone)
  const lea = await member(assert, browserContext, 'Léonie-d001')
  const paul = await member(assert, paulContext, 'Paulin-d001')
  const { list } = shareList('d001', 'Léonie-d001', ['Paulin-d001'])

  await paul.page.goto(list)
  await paul.page.getByRole('button', { name: 'Je l’offre : Lanterne' }).click()
  await card(paul.page, 'Lanterne').getByText('Tu l’offres · Réservé').waitFor()
  await paul.page.getByRole('link', { name: 'Mes cadeaux', exact: true }).click()
  await paul.page.waitForURL(gifts())
  await card(paul.page, 'Lanterne').getByText('Réservé', { exact: true }).waitFor()
  assert.equal(await paul.page.locator('.gift-alert').count(), 0)

  // Only what the server sends while Léa acts: what Paul reads next is his.
  const edited = production.recordAnswers()
  const panel = panelOf(lea.page)
  const act = async (title: string, action: string) => {
    await lea.page.getByRole('button', { name: `Actions pour ${title}` }).click()
    await lea.page.getByRole('menuitem', { name: action, exact: true }).click()
  }
  await lea.page.goto(list)
  await act('Lanterne', 'Modifier')
  await panel.getByLabel('Titre').fill('Grande lanterne')
  await panel.getByRole('button', { name: 'Enregistrer' }).click()
  await lea.page.getByRole('link', { name: 'Grande lanterne', exact: true }).waitFor()
  await lea.page.waitForLoadState('networkidle')
  const received = [...edited]

  await paul.page.reload()
  const gift = card(paul.page, 'Lanterne')
  await gift.getByText('Léonie-d001 a modifié ce souhait').waitFor()
  assert.equal(await gift.locator('.diff-list del').innerText(), 'Lanterne')
  assert.equal(await gift.locator('.diff-list ins').innerText(), 'Grande lanterne')
  await gift.getByRole('button', { name: 'J’ai vu' }).click()
  const seen = card(paul.page, 'Grande lanterne')
  await seen.waitFor()
  assert.equal(await seen.locator('.gift-alert').count(), 0)
  await paul.page.waitForLoadState('networkidle')

  const removed = production.recordAnswers()
  await act('Grande lanterne', 'Retirer')
  await panel.getByText('Si quelqu’un l’avait réservé, il sera prévenu.').waitFor()
  await panel.getByRole('button', { name: 'Retirer', exact: true }).click()
  await lea.page.getByRole('link', { name: 'Grande lanterne' }).waitFor({ state: 'detached' })
  await lea.page.getByRole('link', { name: 'Mes cadeaux', exact: true }).click()
  await lea.page.getByText('Tu n’as rien réservé pour l’instant.').waitFor()
  await lea.page.waitForLoadState('networkidle')
  // Whatever Léa received, nothing names Paul or says that someone gives her anything.
  received.push(...removed)
  assert.isAbove(received.length, 5)
  assert.deepEqual(
    received.filter((answer) => /Paulin|"bought"|Tu l’offres/.test(answer)),
    []
  )

  await paul.page.reload()
  await seen.getByText('Léonie-d001 a retiré ce souhait').waitFor()
  await seen.getByText('Léonie-d001 ne sait pas que tu l’avais réservé.').waitFor()
  await seen.getByRole('button', { name: 'Je l’offre quand même' }).click()
  await seen.locator('.gift-alert').waitFor({ state: 'detached' })
  await seen.getByText('Réservé', { exact: true }).waitFor()
  assert.deepEqual([...lea.errors, ...paul.errors], [])
})

test('A gift is bought, changed and given up from the keyboard, and the focus stays useful', async ({
  assert,
  browserContext,
}) => {
  const { page, errors, ownerName } = await givenGifts(assert, browserContext, 'd002')
  change(
    "UPDATE wishes SET price_cents = 4250 WHERE title = 'Lanterne' AND list_id LIKE '%d00200000002'"
  )
  await page.goto(gifts())
  assert.deepEqual(await seriousViolations(page), [])
  const lantern = card(page, 'Lanterne')
  const title = (name: string) => page.getByRole('link', { name, exact: true })
  const inWindow = async () => {
    // Neither under the bar of the phone nor out of the window.
    const covered = await page.evaluate(() => {
      const element = document.activeElement!
      const { left, top, width, height } = element.getBoundingClientRect()
      const met = document.elementFromPoint(left + width / 2, top + height / 2)
      return !met || !(element.contains(met) || met.contains(element))
    })
    assert.isFalse(covered)
  }

  await lantern.getByText(`${ownerName} a modifié ce souhait`).waitFor()
  await tabTo(lantern.getByRole('button', { name: 'J’ai vu' }))
  await page.keyboard.press('Enter')
  await lantern.locator('.gift-alert').waitFor({ state: 'detached' })
  await page.getByText('C’est noté.').waitFor()
  await focused(title('Lanterne'))
  await inWindow()

  await tabTo(lantern.getByRole('button', { name: 'Je l’ai acheté : Lanterne' }))
  await page.keyboard.press('Enter')
  await lantern.getByText('Acheté', { exact: true }).waitFor()
  await focused(title('Lanterne'))
  await inWindow()

  const scarf = card(page, 'Écharpe')
  await tabTo(scarf.getByRole('button', { name: 'Actions pour Écharpe' }), 'Tab')
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Changer de version' }).press('Enter')
  await panelOf(page).getByRole('radio', { name: /Rouge/ }).and(page.locator(':focus')).waitFor()
  await page.keyboard.press('ArrowDown')
  await tabTo(panelOf(page).getByRole('button', { name: 'Enregistrer' }))
  await page.keyboard.press('Enter')
  await scarf.getByText('Bleue').waitFor()
  await panelOf(page).waitFor({ state: 'hidden' })
  await focused(scarf.getByRole('button', { name: 'Actions pour Écharpe' }))

  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Je ne l’offre plus' }).press('Enter')
  await focused(panelOf(page).getByRole('button', { name: 'Annuler' }))
  await tabTo(panelOf(page).getByRole('button', { name: 'Ne plus l’offrir' }))
  await page.keyboard.press('Enter')
  await scarf.waitFor({ state: 'detached' })
  await page.locator('#main-content:focus').waitFor()

  // From its own page, the giver goes back to what they still give.
  await title('Lanterne').click()
  await page.waitForURL(/\/gifts\/.+/)
  assert.deepEqual(await seriousViolations(page), [])
  await page.getByRole('button', { name: 'Actions pour Lanterne' }).click()
  await page.getByRole('menuitem', { name: 'Je ne l’offre plus' }).click()
  await panelOf(page).getByRole('button', { name: 'Ne plus l’offrir' }).click()
  await page.waitForURL(gifts())
  await page.getByText('Tu n’as rien réservé pour l’instant.').waitFor()
  await page.locator('#main-content:focus').waitFor()
  await tabTo(page.getByRole('link', { name: 'Voir les listes' }))
  await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: /Bonjour/ }).waitFor()
  assert.deepEqual(errors, [])
})

test('The gifts of a managed Person, the past ones and a lost List are one key away', async ({
  assert,
  browserContext,
}) => {
  const { page, errors, giverName, list } = await givenGifts(assert, browserContext, 'd003')
  adopt('d003', giverName, 'Papyrus-d003')
  await page.goto(gifts())
  const who = page.getByRole('group', { name: 'Qui offre' })
  const tabs = page.getByRole('navigation', { name: 'État des cadeaux' })
  await tabTo(who.getByRole('link', { name: 'Papyrus-d003' }))
  await page.keyboard.press('Enter')
  await page.getByText('Papyrus-d003 n’a rien réservé pour l’instant.').waitFor()
  await focused(who.getByRole('link', { name: 'Papyrus-d003' }))
  await tabTo(tabs.getByRole('link', { name: 'Passés' }))
  await page.keyboard.press('Enter')
  await page.getByText('Aucun cadeau passé.').waitFor()
  await focused(tabs.getByRole('link', { name: 'Passés' }))
  assert.equal(await page.getByRole('link', { name: 'Voir les listes' }).count(), 0)
  await who.getByRole('link', { name: 'Moi' }).click()
  await page.getByText('Aucun cadeau passé.').waitFor()

  change(
    "UPDATE wishes SET received_at = '2026-01-01' WHERE title = 'Lanterne' AND list_id = ?",
    list.split('/').at(-1)!
  )
  await page.goto(gifts())
  await tabs.getByRole('link', { name: 'Passés' }).click()
  await card(page, 'Lanterne').getByText('Oursonne-d003 a noté l’avoir reçu').waitFor()
  assert.deepEqual(await seriousViolations(page), [])

  leaveGroup('d003', giverName)
  await page.goto(gifts())
  const scarf = card(page, 'Écharpe')
  await scarf
    .getByText('Tu n’as plus accès à cette liste. Voici ce que tu avais réservé.')
    .waitFor()
  assert.deepEqual(await seriousViolations(page), [])
  await scarf.getByRole('button', { name: 'Je l’ai acheté : Écharpe' }).click()
  await scarf.getByText('Acheté', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
})

test('In the neutral view « Mes cadeaux » only offers to leave it, also in a tab left behind', async ({
  assert,
  browserContext,
}) => {
  const { page, errors, list } = await givenGifts(assert, browserContext, 'd004')
  const other = await browserContext.newPage()
  other.setDefaultTimeout(8000)
  await other.goto(gifts())
  await card(other, 'Lanterne').waitFor()

  await page.bringToFront()
  await page.getByRole('button', { name: 'Actions de la liste' }).click()
  await page.getByRole('menuitem', { name: 'Vue neutre' }).click()
  await panelOf(page).getByRole('button', { name: 'Vue neutre', exact: true }).click()
  await page.waitForURL(`${list}?view=neutral`)

  await other.bringToFront()
  await other.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await other.waitForURL(`${gifts()}?view=neutral`)
  assert.equal(await other.locator('.wish-card').count(), 0)

  await page.bringToFront()
  await page.getByRole('link', { name: 'Mes cadeaux', exact: true }).click()
  await page.waitForURL(`${gifts()}?view=neutral`)
  await page.getByRole('heading', { level: 1, name: 'Mes cadeaux' }).waitFor()
  assert.notMatch(await page.locator('body').innerText(), /Lanterne|Écharpe|Réservé|Total/)
  assert.deepEqual(await seriousViolations(page), [])
  const quit = page.getByRole('button', { name: 'Quitter la vue neutre' })
  await tabTo(quit)
  await page.keyboard.press('Enter')
  await panelOf(page).getByRole('heading', { name: 'Quitter la vue neutre ?' }).waitFor()
  await focused(panelOf(page).getByRole('button', { name: 'Annuler' }))
  await page.keyboard.press('Enter')
  await focused(quit)
  await page.keyboard.press('Enter')
  await panelOf(page).getByRole('button', { name: 'Quitter', exact: true }).click()
  await page.waitForURL(gifts())
  await card(page, 'Lanterne').waitFor()
  assert.deepEqual(errors, [])
})

test('« Mes cadeaux » holds in {width} pixels with a text at {zoom} %')
  .with([
    { width: 390, height: 844, zoom: 100, key: 'd005' },
    { width: 360, height: 640, zoom: 100, key: 'd006' },
    { width: 360, height: 640, zoom: 200, key: 'd007' },
    { width: 1280, height: 800, zoom: 100, key: 'd008' },
  ])
  .run(async ({ assert, browserContext }, { width, height, zoom, key }) => {
    const { page } = await givenGifts(assert, browserContext, key)
    change(
      "UPDATE wishes SET title = 'Lanterne-de-très-longue-veillée-au-bord-de-la-rivière', price_cents = 123456 WHERE title = 'Lanterne' AND list_id LIKE ?",
      `%${key}00000002`
    )
    // A version that comes with a link too long for a line.
    change(
      'INSERT INTO wish_variants (id, wish_id, name, url, is_preferred, position) SELECT ?, id, ?, ?, 0, 2 FROM wishes WHERE id LIKE ?',
      randomUUIDv7(),
      'Verte',
      `https://boutique.example/${'laine'.repeat(30)}`,
      `%${key}00000004`
    )
    await page.setViewportSize({ width, height })
    await page.goto(gifts())
    await page.locator('html').evaluate((html, size) => (html.style.fontSize = `${size}%`), zoom)
    await page.getByText(/^Verte, https/).waitFor()
    const { overflow, small } = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      small: [...document.querySelectorAll('#main-content a, #main-content button, nav a')]
        .filter((element) => element.checkVisibility() && !element.matches('.wish-link'))
        .filter((element) => element.getBoundingClientRect().height < 48)
        .map((element) => element.textContent),
    }))
    assert.equal(overflow, 0)
    assert.deepEqual(small, [])
    const cut = await page
      .locator('nav')
      .filter({ hasText: 'Mes cadeaux' })
      .getByRole('link')
      .evaluateAll(
        (links) =>
          links.filter((link) => link.checkVisibility() && link.scrollWidth > link.clientWidth)
            .length
      )
    assert.equal(cut, 0)
  })

test('RSV-1 the avatar of who gives keeps the colour of that Person', async ({
  assert,
  browserContext,
}) => {
  const { page, errors, giverName, list, lantern } = await givenGifts(
    assert,
    browserContext,
    'd009'
  )
  change("UPDATE people SET color = 'lavender' WHERE name = ?", giverName)
  for (const url of [list, lantern]) {
    await page.goto(url)
    const avatar = page.locator('.status-note .person-avatar').first()
    await avatar.waitFor()
    assert.equal(
      await avatar.evaluate((element) => getComputedStyle(element).color),
      'rgb(199, 188, 255)'
    )
  }
  assert.deepEqual(errors, [])
})

test('GFT-5 another version chosen from the alert leaves the keyboard on the gift {where}')
  .with([
    { where: 'in my gifts', key: 'd010', own: false },
    { where: 'on its page', key: 'd011', own: true },
  ])
  .run(async ({ assert, browserContext }, { key, own }) => {
    const { page, errors } = await givenGifts(assert, browserContext, key)
    change(
      'DELETE FROM wish_variants WHERE name = ? AND wish_id LIKE ?',
      'Rouge',
      `%${key}00000004`
    )
    await page.goto(gifts())
    const title = own
      ? page.getByRole('heading', { level: 1, name: 'Écharpe' })
      : page.getByRole('link', { name: 'Écharpe', exact: true })
    if (own) {
      await page.getByRole('link', { name: 'Écharpe', exact: true }).click()
      await page.waitForURL(/\/gifts\/.+/)
    }
    const alert = page.locator('.gift-alert')
    await tabTo(alert.getByRole('button', { name: 'Changer de version' }))
    await page.keyboard.press('Enter')
    await panelOf(page).getByRole('radio', { name: /Bleue/ }).and(page.locator(':focus')).waitFor()
    await page.keyboard.press('Space')
    await tabTo(panelOf(page).getByRole('button', { name: 'Enregistrer' }))
    // On a real network the reloaded page arrives once the panel has given the focus back.
    let release!: () => void
    const held = new Promise<void>((resolve) => (release = resolve))
    await page.route('**/gifts**', async (route) => {
      await held
      await route.fallback()
    })
    await page.keyboard.press('Enter')
    await panelOf(page).waitFor({ state: 'hidden' })
    await focused(alert.getByRole('button', { name: 'Changer de version' }))
    release()
    await alert.waitFor({ state: 'detached' })
    await focused(title)
    assert.deepEqual(errors, [])
  })

test(
  'LST-9 leaving the neutral view of « Mes cadeaux » takes the keyboard to the content, seen in {width} pixels'
)
  .with([
    { width: 390, height: 844, key: 'd012' },
    { width: 360, height: 640, key: 'd013' },
    { width: 1280, height: 800, key: 'd014' },
  ])
  .run(async ({ assert, browserContext }, { width, height, key }) => {
    const { page, errors } = await givenGifts(assert, browserContext, key)
    await page.setViewportSize({ width, height })
    await page.goto(`${gifts()}?view=neutral`)
    const quit = page.getByRole('button', { name: 'Quitter la vue neutre' })
    await tabTo(quit)
    await page.keyboard.press('Enter')
    await focused(panelOf(page).getByRole('button', { name: 'Annuler' }))
    await tabTo(panelOf(page).getByRole('button', { name: 'Quitter', exact: true }))
    await page.keyboard.press('Enter')
    await card(page, 'Lanterne').waitFor()
    await panelOf(page).waitFor({ state: 'hidden' })
    const main = page.locator('#main-content')
    await focused(main)
    const ring = await main.evaluate((element) => {
      const { outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(element)
      const reach = Number.parseFloat(outlineWidth) + Number.parseFloat(outlineOffset)
      const { left, right, top } = element.getBoundingClientRect()
      return { outlineStyle, left: left - reach, right: right + reach, top: top - reach }
    })
    assert.equal(ring.outlineStyle, 'solid')
    assert.isAtLeast(ring.left, 0)
    assert.isAtLeast(ring.top, 0)
    assert.isAtMost(ring.right, await page.evaluate(() => document.documentElement.clientWidth))
    assert.deepEqual(errors, [])
  })

test('Who gives is only shown to someone who manages a Person, whatever is given')
  .with([
    { width: 390, height: 844, key: 'd015' },
    { width: 1280, height: 800, key: 'd016' },
  ])
  .run(async ({ assert, browserContext }, { width, height, key }) => {
    const { page, errors, giverName } = await givenGifts(assert, browserContext, key)
    await page.setViewportSize({ width, height })
    await page.goto(gifts())
    await card(page, 'Lanterne').waitFor()
    const who = page.getByRole('group', { name: 'Qui offre' })
    const tabs = page.getByRole('navigation', { name: 'État des cadeaux' })
    const alone = (await tabs.boundingBox())!
    assert.equal(await who.count(), 0)

    adopt(key, giverName, `Papyrus-${key}`)
    await page.goto(gifts())
    // The managed Person gives nothing: showing them says nothing about their gifts.
    await who.getByRole('link', { name: `Papyrus-${key}` }).waitFor()
    assert.equal(await who.getByRole('link').count(), 2)
    const beside = (await tabs.boundingBox())!
    assert.deepEqual([alone.x, alone.width], [beside.x, beside.width])
    assert.deepEqual(errors, [])
  })
