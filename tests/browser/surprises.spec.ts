/// <reference lib="dom" />
import { randomUUIDv7 } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { test } from '@japa/runner'
import { production } from '../bootstrap.js'
import {
  adopt,
  card,
  dismissAdmin,
  everythingIn,
  focused,
  member,
  phone,
  seriousViolations,
  shareList,
  tabTo,
} from './gifts.js'

test('SUR-9 Sophie proposes a Surprise for Léa, Paul reserves it, and Léa sees nothing', async ({
  assert,
  browserContext,
}) => {
  await using paulContext = await browserContext.browser()!.newContext(phone)
  await using sophieContext = await browserContext.browser()!.newContext(phone)
  const lea = await member(assert, browserContext, 'Léamarine')
  const paul = await member(assert, paulContext, 'Paulorée')
  const sophie = await member(assert, sophieContext, 'Sophilune')
  for (const name of ['Paulorée', 'Sophilune']) dismissAdmin(name)
  const { list, lantern } = shareList('5a01', 'Léamarine', ['Paulorée', 'Sophilune'])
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
  await sophie.page.getByRole('heading', { level: 2, name: 'Surprises' }).waitFor()
  await sophie.page.getByText('Léamarine ne les voit pas').waitFor()
  const panel = sophie.page.getByRole('dialog')
  await sophie.page.getByRole('button', { name: 'Proposer une surprise' }).click()
  await panel.getByRole('heading', { name: 'Proposer une surprise' }).waitFor()
  await panel.getByText('Léamarine ne la verra pas.').waitFor()
  // Sophie manages nobody: there is nothing to choose.
  assert.equal(await panel.getByRole('radio').count(), 0)
  assert.equal(await panel.getByText('Proposée par').count(), 0)
  assert.isFalse(await panel.getByRole('checkbox', { name: 'Je l’offre moi-même' }).isChecked())
  assert.deepEqual(await seriousViolations(sophie.page), [])
  await panel.getByLabel('Titre').fill('Kaléidoscope')
  await panel.getByLabel('Prix').fill('24,50')
  await panel.getByLabel('Lien').fill('https://exemple.test/kaleidoscope')
  await panel.getByRole('button', { name: 'Proposer', exact: true }).click()
  await sophie.page.getByText('Surprise proposée.').waitFor()
  await card(sophie.page, 'Kaléidoscope').getByText('Proposée par toi').waitFor()
  await sophie.page.getByRole('button', { name: 'Je l’offre : Kaléidoscope' }).waitFor()
  assert.deepEqual(await seriousViolations(sophie.page), [])

  await paul.page.goto(list)
  await card(paul.page, 'Kaléidoscope').getByText('Proposée par Sophilune').waitFor()
  await paul.page.getByRole('link', { name: 'Kaléidoscope', exact: true }).click()
  await paul.page.getByText('Proposée par Sophilune. Léamarine ne la voit pas.').waitFor()
  const surprise = paul.page.url()
  await paul.page.getByRole('button', { name: 'Je l’offre : Kaléidoscope' }).click()
  await paul.page.getByText('Réservé. Léamarine ne le voit pas.').waitFor()
  await paul.page.locator('.status-note').filter({ hasText: 'Tu l’offres · Réservé' }).waitFor()
  assert.deepEqual(await seriousViolations(paul.page), [])
  await sophie.page.reload()
  await card(sophie.page, 'Kaléidoscope').getByText('Réservé par Paulorée').waitFor()

  // Léa's pages have not moved, and the address itself answers like any unknown one.
  assert.deepEqual(await readPages(), before)
  const everything = JSON.stringify(before)
  for (const word of ['urprise', 'Kaléidoscope', 'Réserv']) assert.notInclude(everything, word)
  const unknown = surprise.replace(/[^/]+$/, '019b3f42-8500-7010-8000-00000000dead')
  const [secret, missing] = [
    await everythingIn(lea.page, surprise),
    await everythingIn(lea.page, unknown),
  ]
  assert.equal(secret.status, 404)
  assert.equal(secret.text, missing.text)
  const withoutAddress = ({ html }: typeof secret, url: string) =>
    html.replaceAll(url.split('/').at(-1)!, '<id>')
  assert.equal(withoutAddress(secret, surprise), withoutAddress(missing, unknown))
  assert.deepEqual(
    lea.errors.filter((error) => !error.includes('status of 404')),
    []
  )
  for (const { errors } of [paul, sophie]) assert.deepEqual(errors, [])
})

test('The keyboard alone proposes, gives, changes and removes a Surprise at 360px and 200% text', async ({
  assert,
  browserContext,
}) => {
  await using authorContext = await browserContext.browser()!.newContext(phone)
  const long = 'Constellationnaire'.repeat(3)
  await member(assert, browserContext, long)
  const { page, errors } = await member(assert, authorContext, 'Marivoile')
  const { list } = shareList('5a02', long, ['Marivoile'])
  adopt('5a02', 'Marivoile', 'Papyvert')
  const panel = page.getByRole('dialog')
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto(list)
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  const fits = async () =>
    assert.isTrue(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await fits()

  await tabTo(page.getByRole('button', { name: 'Proposer une surprise' }))
  await page.keyboard.press('Enter')
  await panel.getByLabel('Titre').and(page.locator(':focus')).waitFor()
  await page.keyboard.type('Kaléidoscope')
  // Nobody is chosen in advance: the form says who is missing, and stays open.
  assert.equal(await panel.getByRole('radio', { checked: true }).count(), 0)
  const submit = panel.getByRole('button', { name: 'Proposer', exact: true })
  assert.equal(await submit.getAttribute('aria-disabled'), 'true')
  await fits()
  await tabTo(panel.getByRole('radio', { name: 'Moi' }))
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  assert.isTrue(await panel.getByRole('radio', { name: 'Papyvert' }).isChecked())
  await tabTo(panel.getByRole('checkbox', { name: 'Papyvert l’offre' }))
  await page.keyboard.press('Space')
  await tabTo(submit)
  await page.keyboard.press('Enter')
  const surprise = page.getByRole('link', { name: 'Kaléidoscope', exact: true })
  await card(page, 'Kaléidoscope').getByText('Proposée par Papyvert').waitFor()
  await card(page, 'Kaléidoscope').getByText('Réservé par Papyvert').waitFor()
  await focused(surprise)
  await fits()

  const menu = page.getByRole('button', { name: 'Actions pour Kaléidoscope' })
  await tabTo(menu)
  await page.keyboard.press('Enter')
  await focused(page.getByRole('menuitem', { name: 'Papyvert ne l’offre plus' }))
  await page.keyboard.press('ArrowDown')
  await focused(page.getByRole('menuitem', { name: 'Modifier' }))
  await page.keyboard.press('Enter')
  await panel.getByLabel('Titre').and(page.locator(':focus')).waitFor()
  assert.equal(await panel.getByRole('radio').count(), 0)
  assert.equal(await panel.getByRole('checkbox').count(), 0)
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Boussole')
  await page.keyboard.press('Enter')
  const compass = page.getByRole('link', { name: 'Boussole', exact: true })
  await compass.waitFor()
  await focused(page.getByRole('button', { name: 'Actions pour Boussole' }))

  // From its own page, the removal leads back to the List.
  await tabTo(compass, 'Shift+Tab')
  await page.keyboard.press('Enter')
  await page.waitForURL(/\/surprises\//)
  await page.getByText(`Proposée par Papyvert. ${long} ne la voit pas.`).waitFor()
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  await fits()
  await tabTo(page.getByRole('button', { name: 'Actions pour Boussole' }))
  await page.keyboard.press('Enter')
  await page.keyboard.press('End')
  await focused(page.getByRole('menuitem', { name: 'Retirer' }))
  await page.keyboard.press('Enter')
  await panel.getByRole('heading', { name: 'Retirer « Boussole » ?' }).waitFor()
  await tabTo(panel.getByRole('button', { name: 'Retirer', exact: true }))
  await fits()
  await page.keyboard.press('Enter')
  await page.waitForURL(list)
  await page.getByText('Surprise retirée.').waitFor()
  assert.equal(await compass.count(), 0)
  assert.deepEqual(errors, [])
})

test('The page of a Surprise and the message of its removal go with the neutral view', async ({
  assert,
  browserContext,
}) => {
  await using authorContext = await browserContext.browser()!.newContext(phone)
  await member(assert, browserContext, 'Oriflore')
  const { page } = await member(assert, authorContext, 'Tisselune')
  const { list } = shareList('5a03', 'Oriflore', ['Tisselune'])
  const panel = page.getByRole('dialog')
  await page.goto(list)
  for (const title of ['Kaléidoscope', 'Boussole']) {
    await page.getByRole('button', { name: 'Proposer une surprise' }).click()
    await panel.getByLabel('Titre').fill(title)
    await panel.getByRole('button', { name: 'Proposer', exact: true }).click()
    await card(page, title).getByText('Proposée par toi').waitFor()
  }
  const address = (title: string) =>
    page.getByRole('link', { name: title, exact: true }).evaluate((link) => {
      return (link as HTMLAnchorElement).href
    })
  const [kept, removed] = [await address('Kaléidoscope'), await address('Boussole')]
  const left = await authorContext.newPage()
  const removing = await authorContext.newPage()
  for (const tab of [left, removing]) tab.setDefaultTimeout(8000)
  await left.goto(kept)
  await left.getByRole('heading', { level: 1, name: 'Kaléidoscope' }).waitFor()
  await removing.goto(removed)
  await removing.getByRole('button', { name: 'Actions pour Boussole' }).click()
  await removing.getByRole('menuitem', { name: 'Retirer' }).click()
  const answer = production.holdAnswer(new URL(removed).pathname)
  await removing.getByRole('dialog').getByRole('button', { name: 'Retirer', exact: true }).click()
  assert.include(await answer.prepared, 'Surprise retirée.')

  await page.getByRole('button', { name: 'Actions de la liste' }).click()
  await page.getByRole('menuitem', { name: 'Vue neutre' }).click()
  await panel.getByRole('button', { name: 'Vue neutre', exact: true }).click()
  await page.locator('.secrecy-banner.is-neutral').waitFor()

  answer.release()
  await removing.waitForURL(`${list}?view=neutral`)
  await removing.locator('.secrecy-banner.is-neutral').waitFor()
  await removing.waitForLoadState('networkidle')
  assert.notInclude(await removing.locator('body').innerText(), 'urprise')

  // Looked at again, the page left open is asked for again by its address, where nothing is.
  const [asked] = await Promise.all([
    left.waitForResponse(kept),
    left.evaluate(() => window.dispatchEvent(new Event('focus'))),
  ])
  assert.equal(asked.status(), 404)
  await left.getByRole('heading', { level: 1, name: 'Page introuvable' }).waitFor()
  assert.notInclude(await left.locator('body').innerText(), 'Kaléidoscope')
})

test('A Surprise whose answer is lost is proposed once, though the form is sent again', async ({
  assert,
  browserContext,
}) => {
  const { page } = await member(assert, browserContext, 'Tisserine-902c')
  const owner = 'Oursonne-902c'
  {
    using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
    fixture.prepare('INSERT INTO people (id, name) VALUES (?, ?)').run(randomUUIDv7(), owner)
  }
  const { list } = shareList('902c', owner, ['Tisserine-902c'])
  await page.goto(list)
  const panel = page.getByRole('dialog')
  const send = panel.getByRole('button', { name: 'Proposer', exact: true })
  await page.getByRole('button', { name: 'Proposer une surprise' }).click()
  await panel.getByLabel('Titre').fill('Kaléidoscope')
  const cut = production.cutAnswer(`${new URL(list).pathname}/surprises`)
  await send.click()
  await cut
  await panel.getByRole('alert').getByText('Pas de connexion. Réessaie dans un instant').waitFor()
  await send.click()
  await panel.waitFor({ state: 'hidden' })
  await card(page, 'Kaléidoscope').first().waitFor()
  await page.reload()
  await card(page, 'Kaléidoscope').first().waitFor()
  assert.equal(await card(page, 'Kaléidoscope').count(), 1)
})
