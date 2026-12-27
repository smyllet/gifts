/// <reference lib="dom" />
import AxeBuilder from '@axe-core/playwright'
import type { Assert } from '@japa/assert'
import { test } from '@japa/runner'
import type { BrowserContext, Locator, Page } from 'playwright'
import sharp from 'sharp'
import { production } from '../bootstrap.js'
import { enroll } from './enroll.js'

async function openNewList(assert: Assert, browserContext: BrowserContext, name: string) {
  const page = await enroll(assert, browserContext, name)
  page.setDefaultTimeout(8000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (entry) => {
    // A refused form logs its 422 response; anything else is a defect.
    if (entry.type() === 'error' && !entry.text().includes('status of 422')) {
      errors.push(entry.text())
    }
  })
  await page.goto(`${production.httpsUrl}/my-lists`)
  await page.getByRole('button', { name: 'Créer une liste', exact: true }).click()
  await page.getByRole('dialog').getByLabel('Nom', { exact: true }).fill('Solstice')
  await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: 'Solstice', level: 1 }).waitFor()
  await page.getByText('Aucun souhait pour l’instant.').waitFor()
  return { page, panel: page.getByRole('dialog'), errors }
}

async function addWishes(page: Page, titles: string[]) {
  const panel = page.getByRole('dialog')
  for (const title of titles) {
    await page.getByRole('button', { name: 'Ajouter un souhait', exact: true }).click()
    await panel.getByLabel('Titre').fill(title)
    await panel.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await page.getByRole('heading', { name: title, level: 3 }).waitFor()
    await panel.waitFor({ state: 'hidden' })
  }
}

/** Waits for the titles in this order, in the page or in the panel. */
async function waitForOrder(page: Page, selector: string, titles: string[]) {
  await page.waitForFunction(
    ([lines, expected]) =>
      [...document.querySelectorAll(lines!)].map((line) => line.textContent.trim()).join('|') ===
      expected,
    [selector, titles.join('|')]
  )
}

const focused = (target: Locator) => target.and(target.page().locator(':focus')).waitFor()

async function tabTo(target: Locator) {
  const page = target.page()
  for (let tab = 0; tab < 30; tab++) {
    await page.keyboard.press('Tab')
    if (await target.evaluate((element) => element.matches(':focus-visible'))) break
  }
  await target.and(page.locator(':focus-visible')).waitFor()
}

async function openOrder(page: Page) {
  await page.getByRole('button', { name: 'Actions de la liste' }).click()
  await page.getByRole('menuitem', { name: 'Changer l’ordre' }).click()
  await page.getByRole('dialog').getByRole('heading', { name: 'Changer l’ordre' }).waitFor()
}

async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  return violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')
}

test('WSH-12 a Wish with a photo and two Variants is added, moved up, then removed', async ({
  assert,
  browserContext,
}) => {
  const { page, panel, errors } = await openNewList(assert, browserContext, 'Oriflore')
  await addWishes(page, ['Lanterne'])

  await page.getByRole('button', { name: 'Ajouter un souhait', exact: true }).click()
  await panel.getByLabel('Titre').fill('Carnet relié')
  const photo = await sharp({
    create: { width: 1200, height: 900, channels: 3, background: '#4a7c59' },
  })
    .jpeg()
    .toBuffer()
  await panel
    .getByLabel('Ajouter une photo', { exact: true })
    .setInputFiles({ name: 'carnet.jpg', mimeType: 'image/jpeg', buffer: photo })
  await panel.getByRole('button', { name: 'Retirer la photo', exact: true }).waitFor()

  await panel.getByRole('button', { name: 'Ajouter une version' }).click()
  const first = panel.getByRole('group', { name: 'Version 1', exact: true })
  const second = panel.getByRole('group', { name: 'Version 2', exact: true })
  await focused(first.getByLabel('Nom'))
  await first.getByLabel('Nom').fill('Ligné')
  await first.getByLabel('Prix (€)').fill('12')
  await second.getByLabel('Nom').fill('Pointillé')
  await second.getByLabel('Prix (€)').fill('18,50')
  await second.getByLabel('Préférée').check()
  assert.deepEqual(await seriousViolations(page), [])
  await panel.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await page.getByText('Souhait ajouté.').waitFor()
  await panel.waitFor({ state: 'hidden' })
  await waitForOrder(page, '.wish-title', ['Lanterne', 'Carnet relié'])

  await page.getByRole('link', { name: 'Carnet relié' }).click()
  await page.getByRole('heading', { name: 'Carnet relié', level: 1 }).waitFor()
  await page.getByRole('heading', { name: 'Ligné', level: 3 }).waitFor()
  await page.getByRole('listitem').filter({ hasText: 'Pointillé' }).getByText('Préférée').waitFor()
  await page.waitForFunction(
    () => document.querySelector<HTMLImageElement>('.detail-media img')?.naturalWidth === 1200
  )
  assert.deepEqual(await seriousViolations(page), [])
  await page.getByRole('link', { name: 'Solstice' }).click()

  await openOrder(page)
  await panel.getByRole('button', { name: 'Monter Carnet relié' }).click()
  await waitForOrder(page, '.order-title', ['Carnet relié', 'Lanterne'])
  // « Monter » is off at the top: the focus goes to the other button of the line.
  await focused(panel.getByRole('button', { name: 'Descendre Carnet relié' }))
  assert.deepEqual(await seriousViolations(page), [])
  await panel.getByRole('button', { name: 'Enregistrer' }).click()
  await page.getByText('Ordre enregistré.').waitFor()
  await waitForOrder(page, '.wish-title', ['Carnet relié', 'Lanterne'])
  await page.reload()
  await waitForOrder(page, '.wish-title', ['Carnet relié', 'Lanterne'])

  await page.getByRole('button', { name: 'Actions pour Carnet relié' }).click()
  await page.getByRole('menuitem', { name: 'Retirer', exact: true }).click()
  await panel.getByRole('heading', { name: 'Retirer « Carnet relié » ?' }).waitFor()
  await panel.getByText('Si quelqu’un l’avait réservé, il sera prévenu.').waitFor()
  await panel.getByRole('button', { name: 'Retirer', exact: true }).click()
  await page.getByText('Souhait retiré.').waitFor()
  await waitForOrder(page, '.wish-title', ['Lanterne'])
  assert.deepEqual(errors, [])
})

test('WSH-13 dragging a Wish changes the order, which a reload keeps', async ({
  assert,
  browserContext,
}) => {
  const { page, panel, errors } = await openNewList(assert, browserContext, 'Mirabrume')
  await addWishes(page, ['Lanterne', 'Carnet', 'Théière'])
  await openOrder(page)
  const line = (title: string) => panel.getByRole('listitem').filter({ hasText: title })
  const middle = async (target: Locator) => {
    const box = (await target.boundingBox())!
    return [box.x + box.width / 2, box.y + box.height / 2] as const
  }
  await page.mouse.move(...(await middle(line('Théière').locator('.order-title'))))
  await page.mouse.down()
  const [x, y] = await middle(line('Lanterne'))
  await page.mouse.move(x, y - 4, { steps: 8 })
  await page.mouse.up()
  await waitForOrder(page, '.order-title', ['Théière', 'Lanterne', 'Carnet'])
  await panel.getByRole('button', { name: 'Enregistrer' }).click()
  await page.getByText('Ordre enregistré.').waitFor()
  await waitForOrder(page, '.wish-title', ['Théière', 'Lanterne', 'Carnet'])
  await page.reload()
  await waitForOrder(page, '.wish-title', ['Théière', 'Lanterne', 'Carnet'])
  assert.deepEqual(errors, [])
})

test('WSH-1 and WSH-3 a refused Wish keeps what was typed and points at the field', async ({
  assert,
  browserContext,
}) => {
  const { page, panel, errors } = await openNewList(assert, browserContext, 'Vermélia')
  await page.getByRole('button', { name: 'Ajouter un souhait', exact: true }).click()
  const title = panel.getByLabel('Titre')
  const link = panel.getByLabel('Lien', { exact: true })
  await title.fill('Longue-vue')
  await panel.getByLabel('Note').fill('Pour les nuits claires')
  await link.fill('javascript:alert(1)')
  await panel.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await panel.locator('input[aria-invalid="true"]').and(link).waitFor()
  await focused(link)
  assert.equal(await title.inputValue(), 'Longue-vue')
  assert.equal(await panel.getByLabel('Note').inputValue(), 'Pour les nuits claires')
  assert.equal(await link.inputValue(), 'javascript:alert(1)')

  await link.fill('boutique.test/longue-vue')
  await panel.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await page.getByRole('link', { name: 'Longue-vue' }).click()
  const visit = page.getByRole('link', { name: /Voir sur boutique\.test/ })
  await visit.waitFor()
  assert.equal(await visit.getAttribute('href'), 'https://boutique.test/longue-vue')
  assert.equal(await visit.getAttribute('rel'), 'noopener noreferrer')
  assert.equal(await visit.getAttribute('target'), '_blank')
  assert.deepEqual(errors, [])
})

test('The keyboard alone adds, reorders, edits and removes a Wish at 360px and 200% text', async ({
  assert,
  browserContext,
}) => {
  const { page, panel, errors } = await openNewList(assert, browserContext, 'Clairépine')
  await page.setViewportSize({ width: 360, height: 640 })
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  const fits = async () =>
    assert.isTrue(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const long = 'Constellation'.repeat(6)
  const add = page.getByRole('button', { name: 'Ajouter un souhait', exact: true })
  const title = panel.getByLabel('Titre')
  for (const name of [long, 'Boussole']) {
    await tabTo(add)
    await page.keyboard.press('Enter')
    await focused(title)
    await page.keyboard.insertText(name)
    await fits()
    await page.keyboard.press('Enter')
    await page.getByRole('heading', { name, level: 3 }).waitFor()
    await panel.waitFor({ state: 'hidden' })
    await focused(add)
    await fits()
  }

  await page.reload()
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  await tabTo(page.getByRole('button', { name: 'Actions de la liste' }))
  await page.keyboard.press('Enter')
  const order = page.getByRole('menuitem', { name: 'Changer l’ordre' })
  for (let step = 0; step < 4; step++) {
    if (await order.evaluate((element) => element === document.activeElement)) break
    await page.keyboard.press('ArrowDown')
  }
  await focused(order)
  await page.keyboard.press('Enter')
  const up = panel.getByRole('button', { name: 'Monter Boussole' })
  await tabTo(up)
  await fits()
  for (const button of [up, panel.getByRole('button', { name: 'Descendre Boussole' })]) {
    const box = (await button.boundingBox())!
    assert.isAtLeast(box.height, 48)
    assert.isAtLeast(box.width, 48)
  }
  await page.keyboard.press('Enter')
  await waitForOrder(page, '.order-title', ['Boussole', long])
  await focused(panel.getByRole('button', { name: 'Descendre Boussole' }))
  await tabTo(panel.getByRole('button', { name: 'Enregistrer' }))
  await page.keyboard.press('Enter')
  await waitForOrder(page, '.wish-title', ['Boussole', long])

  const actions = page.getByRole('button', { name: 'Actions pour Boussole' })
  await panel.waitFor({ state: 'hidden' })
  await tabTo(actions)
  await page.keyboard.press('Enter')
  await focused(page.getByRole('menuitem', { name: 'Modifier', exact: true }))
  await page.keyboard.press('Enter')
  await focused(title)
  await page.keyboard.press('Control+A')
  await page.keyboard.insertText('Sextant')
  await page.keyboard.press('Enter')
  await waitForOrder(page, '.wish-title', ['Sextant', long])
  await panel.waitFor({ state: 'hidden' })

  const renamed = page.getByRole('button', { name: 'Actions pour Sextant' })
  await focused(renamed)
  await page.keyboard.press('Enter')
  const remove = page.getByRole('menuitem', { name: 'Retirer', exact: true })
  await focused(page.getByRole('menuitem', { name: 'Modifier', exact: true }))
  await page.keyboard.press('End')
  await focused(remove)
  await page.keyboard.press('Enter')
  await tabTo(panel.getByRole('button', { name: 'Retirer', exact: true }))
  await fits()
  await page.keyboard.press('Enter')
  await waitForOrder(page, '.wish-title', [long])
  await page.getByText('Souhait retiré.').waitFor()
  await page.locator('#main-content:focus').waitFor()
  assert.deepEqual(errors, [])
})

test('A photo on its way says so next to its button, and the handle to drag is 48px wide', async ({
  assert,
  browserContext,
}) => {
  const { page, panel, errors } = await openNewList(assert, browserContext, 'Pervenchelle')
  await addWishes(page, ['Lanterne', 'Carnet'])
  await openOrder(page)
  for (const handle of await panel.locator('.order-handle').all()) {
    const box = (await handle.boundingBox())!
    assert.isAtLeast(box.width, 48)
    assert.isAtLeast(box.height, 48)
  }
  await panel.getByRole('button', { name: 'Annuler' }).click()

  let arrive = () => {}
  const held = new Promise<void>((resolve) => (arrive = resolve))
  await page.route('**/images', async (route) => {
    await held
    await route.continue()
  })
  await page.getByRole('button', { name: 'Ajouter un souhait', exact: true }).click()
  await panel.getByLabel('Titre').fill('Boussole')
  await panel.getByRole('button', { name: 'Ajouter une version' }).click()
  const second = panel.getByRole('group', { name: 'Version 2', exact: true })
  await panel
    .getByRole('group', { name: 'Version 1', exact: true })
    .getByLabel('Nom')
    .fill('Laiton')
  await second.getByLabel('Nom').fill('Cuivre')
  const buffer = await sharp({
    create: { width: 60, height: 40, channels: 3, background: '#4a7c59' },
  })
    .jpeg()
    .toBuffer()
  await second
    .getByLabel(/Ajouter une photo/)
    .setInputFiles({ name: 'cuivre.jpg', mimeType: 'image/jpeg', buffer })
  const message = panel.getByText('Envoi de la photo…')
  await second.getByText('Envoi de la photo…').waitFor()
  assert.equal(await message.count(), 1)
  const [said, button] = [
    (await message.boundingBox())!,
    (await second.locator('.photo-field').boundingBox())!,
  ]
  assert.isBelow(said.y - (button.y + button.height), 24)
  const add = panel.getByRole('button', { name: 'Ajouter', exact: true })
  assert.equal(await add.getAttribute('aria-disabled'), 'true')
  arrive()
  await second.getByRole('button', { name: /Retirer la photo/ }).waitFor()
  assert.equal(await message.count(), 0)
  await add.click()
  await page.getByText('Souhait ajouté.').waitFor()
  assert.deepEqual(errors, [])
})

test('A Wish whose answer is lost is added once, though the form is sent again', async ({
  assert,
  browserContext,
}) => {
  const { page, panel } = await openNewList(assert, browserContext, 'Ondeline-9f01')
  const add = page.getByRole('button', { name: 'Ajouter un souhait', exact: true })
  const send = panel.getByRole('button', { name: 'Ajouter', exact: true })
  const lanterns = page.getByRole('heading', { name: 'Lanterne', level: 3 })
  await add.click()
  await panel.getByLabel('Titre').fill('Lanterne')
  const cut = production.cutAnswer(`${new URL(page.url()).pathname}/wishes`)
  await send.click()
  await cut
  await panel.getByRole('alert').getByText('Pas de connexion. Réessaie dans un instant').waitFor()
  assert.equal(await panel.getByLabel('Titre').inputValue(), 'Lanterne')
  await send.click()
  await panel.waitFor({ state: 'hidden' })
  await lanterns.waitFor()
  await page.reload()
  await lanterns.first().waitFor()
  assert.equal(await lanterns.count(), 1)

  // The same words in a form opened again are another Wish.
  await addWishes(page, ['Écharpe'])
  await add.click()
  await panel.getByLabel('Titre').fill('Lanterne')
  await send.click()
  await panel.waitFor({ state: 'hidden' })
  await lanterns.nth(1).waitFor()
  assert.equal(await lanterns.count(), 2)
})
