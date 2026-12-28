/// <reference lib="dom" />
import { randomUUIDv7 } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { getActiveTest, test } from '@japa/runner'
import type { Locator, Page } from 'playwright'
import { production } from '../bootstrap.js'
import {
  card,
  dismissAdmin,
  focused,
  member,
  phone,
  seriousViolations,
  shareList,
  tabTo,
} from './gifts.js'

/** Puts the occasion of the List in the past, and gives its owner another open List. */
function afterTheOccasion(list: string, next: string) {
  using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  const id = list.split('/').at(-1)!
  fixture.prepare("UPDATE lists SET occasion_on = '2020-12-25' WHERE id = ?").run(id)
  fixture
    .prepare(
      'INSERT INTO lists (id, person_id, name) SELECT ?, person_id, ? FROM lists WHERE id = ?'
    )
    .run(randomUUIDv7(), next, id)
  // The administration scenarios that run next walk by Tab through every Group left behind.
  getActiveTest()!.cleanup(() => {
    using database = new DatabaseSync(production.databasePath, { timeout: 5000 })
    database
      .prepare(
        'DELETE FROM groups WHERE id IN (SELECT group_id FROM list_groups WHERE list_id = ?)'
      )
      .run(id)
  })
}

const title = (page: Page, name: string) => page.getByRole('heading', { level: 1, name })
const listMenu = (page: Page) =>
  page.getByRole('button', { name: 'Actions de la liste', exact: true })
const item = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true })

test('END-9 Léa notes two Wishes as received, copies the others to « Anniversaire », then archives', async ({
  assert,
  browserContext,
}) => {
  await using giverContext = await browserContext.browser()!.newContext(phone)
  const lea = await member(assert, browserContext, 'Léandouce')
  const giver = await member(assert, giverContext, 'Paulazur')
  dismissAdmin('Paulazur')
  const { list } = shareList('e901', 'Léandouce', ['Paulazur'], 2)
  afterTheOccasion(list, 'Anniversaire')
  await giver.page.goto(list)
  for (const wish of ['Lanterne', 'Bougie 1']) {
    await giver.page.getByRole('button', { name: `Je l’offre : ${wish}` }).click()
    await card(giver.page, wish).getByText('Tu l’offres · Réservé').waitFor()
  }
  assert.equal(await giver.page.getByText('Solstice est passé.').count(), 0)

  const { page } = lea
  await page.goto(list)
  await page.getByText('Solstice est passé.').waitFor()
  await page.getByText('Note ce que tu as reçu, puis range la liste.').waitFor()
  assert.deepEqual(await seriousViolations(page), [])
  for (const wish of ['Lanterne', 'Écharpe']) {
    await page.getByRole('button', { name: `Actions pour ${wish}` }).click()
    await item(page, 'Noter comme reçu').click()
    await card(page, wish).getByText('Reçu', { exact: true }).waitFor()
  }
  await page.getByText('Noté comme reçu.').waitFor()

  // Who offered one of them reads the same status, and the others can no longer reserve it.
  await giver.page.goto(list)
  await card(giver.page, 'Lanterne').getByText('Reçu', { exact: true }).waitFor()
  assert.equal(await card(giver.page, 'Lanterne').getByText('Tu l’offres').count(), 0)
  assert.equal(await giver.page.getByRole('button', { name: 'Je l’offre : Écharpe' }).count(), 0)
  await giver.page.getByRole('button', { name: 'Je l’offre : Bougie 2' }).waitFor()

  await listMenu(page).click()
  await item(page, 'Reprendre des souhaits').click()
  await title(page, 'Reprendre dans une autre liste').waitFor()
  for (const [wish, checked] of [
    ['Lanterne', false],
    ['Écharpe', false],
    ['Bougie 1', true],
    ['Bougie 2', true],
  ] as const)
    assert.equal(await page.getByRole('checkbox', { name: wish }).isChecked(), checked, wish)
  assert.isTrue(await page.getByRole('radio', { name: 'Anniversaire' }).isChecked())
  assert.deepEqual(await seriousViolations(page), [])
  await page.getByRole('button', { name: 'Reprendre', exact: true }).click()
  await title(page, 'Anniversaire').waitFor()
  await page.getByText('2 souhaits repris.').waitFor()
  assert.deepEqual(await page.locator('.wish-title').allInnerTexts(), ['Bougie 1', 'Bougie 2'])

  await page.goto(list)
  await listMenu(page).click()
  await item(page, 'Archiver').click()
  const panel = page.getByRole('dialog')
  await panel.getByText('Elle passe en lecture seule et quitte l’accueil des autres.').waitFor()
  assert.deepEqual(await seriousViolations(page), [])
  await panel.getByRole('button', { name: 'Archiver', exact: true }).click()
  await page.getByText('Liste archivée.').waitFor()
  await page.getByText('Solstice est passé.').waitFor({ state: 'detached' })
  assert.equal(await page.getByRole('button', { name: /Actions pour/ }).count(), 0)
  await listMenu(page).click()
  assert.deepEqual(await page.getByRole('menuitem').allInnerTexts(), [
    'Reprendre des souhaits',
    'Rouvrir la liste',
    'Supprimer la liste',
  ])
  await page.goto(`${production.httpsUrl}/my-lists`)
  await page.getByRole('region', { name: 'Archivées' }).getByText('Solstice').waitFor()

  // The others lose the List, and who offered keeps their copy.
  assert.equal((await giver.page.goto(list))!.status(), 404)
  await giver.page.goto(`${production.httpsUrl}/gifts?tab=past`)
  for (const wish of ['Lanterne', 'Bougie 1'])
    await giver.page.getByRole('heading', { name: wish }).waitFor()
  assert.deepEqual(lea.errors, [])
  assert.deepEqual(
    giver.errors.filter((error) => !error.includes('status of 404')),
    []
  )
})

test('PWA-5 offline, every action after the occasion says so once and keeps what was chosen', async ({
  assert,
  browserContext,
}) => {
  const { page, errors } = await member(assert, browserContext, 'Capucine')
  const { list } = shareList('e903', 'Capucine', [], 1)
  afterTheOccasion(list, 'Anniversaire')
  const failure = page.getByText('Pas de connexion. Réessaie dans un instant', { exact: true })
  const offline = async (action: Locator, area: Page | Locator = page) => {
    await page.waitForLoadState('networkidle')
    await browserContext.setOffline(true)
    await action.click()
    await area.locator('[role=alert], [role=status]').and(failure).waitFor()
    assert.equal(await failure.count(), 1)
    await browserContext.setOffline(false)
  }
  const open = (path: string) => page.goto(path, { waitUntil: 'networkidle' })
  const button = (name: string) => page.getByRole('button', { name, exact: true })

  await open(list)
  await offline(button('Écarter le rappel'))
  await page.getByText('Solstice est passé.').waitFor()
  await open(list)
  await button('Actions pour Lanterne').click()
  await offline(item(page, 'Noter comme reçu'))
  assert.equal(await card(page, 'Lanterne').getByText('Reçu', { exact: true }).count(), 0)
  await open(list)
  await listMenu(page).click()
  await item(page, 'Archiver').click()
  const panel = page.getByRole('dialog')
  await offline(panel.getByRole('button', { name: 'Archiver', exact: true }), panel)

  await open(`${list}/copy`)
  await page.getByRole('checkbox', { name: 'Écharpe' }).uncheck()
  await page.getByRole('radio', { name: 'Une nouvelle liste' }).check()
  await offline(button('Reprendre'))
  await failure.and(page.locator(':focus')).waitFor()
  assert.isFalse(await page.getByRole('checkbox', { name: 'Écharpe' }).isChecked())
  assert.isTrue(await page.getByRole('radio', { name: 'Une nouvelle liste' }).isChecked())
  await button('Reprendre').click()
  await page.getByText('2 souhaits repris.').waitFor()
  assert.deepEqual(
    errors.filter((error) => !error.includes('ERR_INTERNET_DISCONNECTED')),
    []
  )
})

test('The keyboard alone puts a List away and opens it again at 360px and 200% text', async ({
  assert,
  browserContext,
}) => {
  const long = 'Constellationnaire'.repeat(3)
  const { page, errors } = await member(assert, browserContext, 'Orlandine')
  const { list, lantern } = shareList('e902', 'Orlandine', [], 1)
  afterTheOccasion(list, long)
  await page.setViewportSize({ width: 360, height: 640 })
  const open = async (url: string) => {
    await page.goto(url)
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
    await fits()
  }
  const fits = async () =>
    assert.isTrue(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const choose = async (trigger: ReturnType<typeof listMenu>, name: string) => {
    await tabTo(trigger)
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem').first().and(page.locator(':focus')).waitFor()
    await fits()
    for (let step = 0; step < 12; step++) {
      if (await item(page, name).evaluate((element) => element === document.activeElement)) break
      await page.keyboard.press('ArrowDown')
    }
    await item(page, name).and(page.locator(':focus')).waitFor()
    await page.keyboard.press('Enter')
  }

  // From the page of a Wish, there and back, without losing one's place.
  await open(lantern)
  const actions = page.getByRole('button', { name: 'Actions pour Lanterne' })
  const received = page.locator('.status-note').getByText('Reçu', { exact: true })
  await choose(actions, 'Noter comme reçu')
  await received.waitFor()
  await focused(actions)
  await fits()
  await page.keyboard.press('Enter')
  await item(page, 'Pas encore reçu').waitFor()
  await page.keyboard.press('Escape')
  await item(page, 'Pas encore reçu').waitFor({ state: 'detached' })
  await page.keyboard.press('Shift+Tab')
  await choose(actions, 'Pas encore reçu')
  await received.waitFor({ state: 'detached' })
  await page.getByText('Le souhait n’est plus noté comme reçu.').waitFor()

  await open(list)
  await tabTo(page.getByRole('button', { name: 'Écarter le rappel' }))
  await page.keyboard.press('Enter')
  await page.getByText('Rappel écarté.').waitFor()
  await page.getByText('Solstice est passé.').waitFor({ state: 'detached' })
  await page.locator('#main-content:focus').waitFor()
  await open(list)
  assert.equal(await page.getByText('Solstice est passé.').count(), 0)

  await choose(listMenu(page), 'Reprendre des souhaits')
  await title(page, 'Reprendre dans une autre liste').waitFor()
  await fits()
  const submit = page.getByRole('button', { name: 'Reprendre', exact: true })
  for (const wish of ['Lanterne', 'Écharpe', 'Bougie 1']) {
    await tabTo(page.getByRole('checkbox', { name: wish }))
    await page.keyboard.press('Space')
  }
  // Nothing is chosen any more: the page says what is missing, and stays.
  await tabTo(submit)
  await page.keyboard.press('Enter')
  await page.getByRole('alert').getByText('Choisis au moins un souhait.').waitFor()
  await focused(page.getByRole('alert'))
  await fits()
  await tabTo(page.getByRole('checkbox', { name: 'Écharpe' }), 'Shift+Tab')
  await page.keyboard.press('Space')
  await tabTo(page.getByRole('radio', { name: long }))
  await page.keyboard.press('ArrowDown')
  assert.isTrue(await page.getByRole('radio', { name: 'Une nouvelle liste' }).isChecked())
  await tabTo(submit)
  await page.keyboard.press('Enter')
  await title(page, 'Solstice (suite)').waitFor()
  await page.getByText('1 souhait repris.').waitFor()
  await page.locator('#main-content:focus').waitFor()
  await fits()

  await open(list)
  const panel = page.getByRole('dialog')
  for (const [name, confirm, done] of [
    ['Archiver', 'Archiver', 'Liste archivée.'],
    ['Rouvrir la liste', 'Rouvrir', 'Liste rouverte.'],
  ] as const) {
    await choose(listMenu(page), name)
    await panel.waitFor()
    await fits()
    await tabTo(panel.getByRole('button', { name: confirm, exact: true }))
    await page.keyboard.press('Enter')
    await page.getByText(done).waitFor()
    await focused(listMenu(page))
  }
  await page.getByRole('button', { name: 'Actions pour Lanterne' }).waitFor()
  // The refused form above logs its answer; anything else is a defect.
  assert.deepEqual(
    errors.filter((error) => !error.includes('status of 422')),
    []
  )
})
