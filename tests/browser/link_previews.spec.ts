/// <reference lib="dom" />
import type { RequestListener } from 'node:http'
import type { Assert } from '@japa/assert'
import { test } from '@japa/runner'
import type { BrowserContext, Locator, Page } from 'playwright'
import sharp from 'sharp'
import { production } from '../bootstrap.js'
import { card, focused, member, phone, seriousViolations, shareList, tabTo } from './gifts.js'

const link = 'https://boutique.test/theiere'
const unreadable = 'Page inaccessible. Champs à remplir manuellement.'
const networkCut = 'Pas de connexion. Réessaie dans un instant'

/** A shop selling a teapot, which refuses to show any other page. */
async function openShop() {
  const photo = await sharp({
    create: { width: 1200, height: 900, channels: 3, background: '#4a7c59' },
  })
    .jpeg()
    .toBuffer()
  const product = {
    '@type': 'Product',
    'name': 'Théière en fonte',
    'image': '/photo.jpg',
    'offers': { price: '49.90', priceCurrency: 'EUR' },
  }
  const answer: RequestListener = (request, response) => {
    if (request.url === '/photo.jpg') response.end(photo)
    else if (request.url === '/theiere')
      response
        .writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        .end(`<script type="application/ld+json">${JSON.stringify(product)}</script>`)
    else response.writeHead(403).end()
  }
  production.answerLinks(answer)
}

/** The List of `owner`, open on the form that adds a Wish. */
async function openForm(assert: Assert, context: BrowserContext, key: string, owner: string) {
  await openShop()
  const { page, errors } = await member(assert, context, owner)
  const { list } = shareList(key, owner, [])
  await page.goto(list)
  const panel = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Ajouter un souhait', exact: true }).click()
  await panel.getByLabel('Titre').waitFor()
  return { page, panel, list, errors }
}

const fillButton = (scope: Page | Locator) =>
  scope.getByRole('button', { name: 'Remplir depuis le lien', exact: true })
const photoOf = (scope: Locator) => scope.locator('.photo-preview img')
/** A refusal of the route is written in the console by the browser itself. */
const unexpected = (errors: string[]) =>
  errors.filter((error) => !/status of 4(22|29)|ERR_INTERNET_DISCONNECTED/.test(error))
const drawn = (photo: Locator) =>
  photo.evaluate(async (image: HTMLImageElement) => {
    await image.decode()
    return image.naturalWidth
  })

test('PRE-9 a pasted link fills the form of a Wish, and an unreadable one leaves it to be typed', async ({
  assert,
  browserContext,
}) => {
  const { page, panel, errors } = await openForm(assert, browserContext, '7a01', 'Odalie')
  assert.equal(await fillButton(panel).count(), 0)
  await panel.getByLabel('Lien').fill(link)
  await fillButton(panel).click()
  await panel.getByText('Titre, prix et photo ajoutés.').waitFor()
  assert.equal(await panel.getByLabel('Titre').inputValue(), 'Théière en fonte')
  assert.equal(await panel.getByLabel('Prix').inputValue(), '49,90')
  assert.equal(await drawn(photoOf(panel)), 400)
  assert.deepEqual(await seriousViolations(page), [])
  await panel.getByLabel('Titre').fill('Théière noire')
  await panel.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await page.getByText('Souhait ajouté.').waitFor()
  await card(page, 'Théière noire').getByText('49,90').waitFor()
  assert.equal(await drawn(card(page, 'Théière noire').locator('img')), 400)

  await page.getByRole('button', { name: 'Ajouter un souhait', exact: true }).click()
  await panel.getByLabel('Lien').fill('https://boutique.test/refus')
  await fillButton(panel).click()
  await panel.getByRole('alert').getByText(unreadable, { exact: true }).waitFor()
  assert.deepEqual(await seriousViolations(page), [])
  assert.equal(await panel.getByLabel('Lien').inputValue(), 'https://boutique.test/refus')
  await panel.getByLabel('Titre').fill('Bouilloire')
  await panel.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await card(page, 'Bouilloire').waitFor()
  assert.deepEqual(unexpected(errors), [])
})

test('A page that cannot be read leaves the title its address holds, and nothing typed is replaced', async ({
  assert,
  browserContext,
}) => {
  const { page, panel, errors } = await openForm(assert, browserContext, '7a09', 'Bourrache')
  await panel.getByLabel('Lien').fill('https://boutique.test/lampe-de-chevet/p-1234567')
  await fillButton(panel).click()
  const status = panel.getByRole('status')
  await status.getByText('Page inaccessible. Titre repris du lien, à vérifier.').waitFor()
  assert.equal(await panel.getByLabel('Titre').inputValue(), 'Lampe de chevet')
  assert.equal(await panel.getByLabel('Prix').inputValue(), '')
  assert.deepEqual(await seriousViolations(page), [])
  await panel.getByLabel('Titre').fill('Ma lampe')
  await fillButton(panel).click()
  await panel.getByRole('alert').getByText(unreadable, { exact: true }).waitFor()
  assert.equal(await panel.getByLabel('Titre').inputValue(), 'Ma lampe')
  await panel.getByRole('button', { name: 'Ajouter une version' }).click()
  const second = panel.getByRole('group', { name: 'Version 2', exact: true })
  await second.getByLabel('Lien').fill('https://192.168.1.1/lampe-de-bureau')
  await second.getByRole('button', { name: /^Remplir depuis le lien/ }).click()
  await second.getByText('Page inaccessible. Nom repris du lien, à vérifier.').waitFor()
  assert.equal(await second.getByLabel('Nom').inputValue(), 'Lampe de bureau')
  assert.deepEqual(unexpected(errors), [])
})

test('PRE-2 a field filled before the answer comes is kept, the others are filled', async ({
  assert,
  browserContext,
}) => {
  const { panel, errors } = await openForm(assert, browserContext, '7a02', 'Pimprenelle')
  await panel.getByLabel('Prix').fill('12')
  await panel.getByLabel('Lien').fill(link)
  const answer = production.holdAnswer('/link-preview')
  await fillButton(panel).click()
  await panel.getByRole('status').getByText('Lecture de la page…').waitFor()
  await answer.prepared
  // Nothing is held while the page is being read.
  await panel.getByLabel('Titre').fill('Mon titre')
  await panel.getByLabel('Note').fill('La noire')
  answer.release()
  await panel.getByText('Photo ajoutée.').waitFor()
  assert.equal(await panel.getByLabel('Titre').inputValue(), 'Mon titre')
  assert.equal(await panel.getByLabel('Prix').inputValue(), '12')
  assert.equal(await panel.getByLabel('Note').inputValue(), 'La noire')
  assert.equal(await panel.getByLabel('Lien').inputValue(), link)
  const photo = await photoOf(panel).getAttribute('src')
  assert.isString(photo)
  await fillButton(panel).click()
  await panel.getByText('Aucun champ vide à remplir.').waitFor()
  assert.equal(await photoOf(panel).getAttribute('src'), photo)
  assert.equal(await panel.getByLabel('Titre').inputValue(), 'Mon titre')
  assert.deepEqual(errors, [])
})

test('An answer that comes late fills neither another link nor a form already sent', async ({
  assert,
  browserContext,
}) => {
  const { page, panel, errors } = await openForm(assert, browserContext, '7a03', 'Quetsche')
  const answered = () =>
    page.waitForEvent('requestfailed', (request) => request.url().endsWith('/link-preview'))
  await panel.getByLabel('Lien').fill(link)
  const first = production.holdAnswer('/link-preview')
  await fillButton(panel).click()
  await first.prepared
  const abandoned = answered()
  await panel.getByLabel('Lien').fill('https://boutique.test/refus')
  await abandoned
  first.release()
  await fillButton(panel).click()
  await panel.getByRole('alert').getByText(unreadable).waitFor()
  assert.equal(await panel.getByLabel('Titre').inputValue(), '')

  await panel.getByLabel('Lien').fill(link)
  await panel.getByText(unreadable).waitFor({ state: 'detached' })
  const second = production.holdAnswer('/link-preview')
  await fillButton(panel).click()
  await second.prepared
  await panel.getByLabel('Titre').fill('Sans attendre')
  // The reading is given up as soon as the form leaves, not once it is saved.
  const saving = Promise.withResolvers<void>()
  await browserContext.route('**/wishes', async (route) => {
    await saving.promise
    await route.continue()
  })
  const given = answered()
  await panel.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await given
  second.release()
  assert.equal(await panel.getByLabel('Titre').inputValue(), 'Sans attendre')
  saving.resolve()
  await card(page, 'Sans attendre').waitFor()
  assert.equal(await card(page, 'Sans attendre').locator('img').count(), 0)
  await page.getByRole('button', { name: 'Ajouter un souhait', exact: true }).click()
  assert.equal(await panel.getByLabel('Titre').inputValue(), '')
  assert.equal(await photoOf(panel).count(), 0)
  assert.deepEqual(unexpected(errors), [])
})

test('The keyboard alone fills a Variant from its own link at 360px and 200% text', async ({
  assert,
  browserContext,
}) => {
  const { page, panel, errors } = await openForm(assert, browserContext, '7a04', 'Romarin')
  await page.setViewportSize({ width: 360, height: 640 })
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  await panel.getByLabel('Titre').fill('Service à thé')
  await panel.getByRole('button', { name: 'Ajouter une version' }).click()
  const second = panel.getByRole('group', { name: 'Version 2', exact: true })
  await second.getByLabel('Prix').fill('5')
  await second.getByLabel('Lien').focus()
  await page.keyboard.type(link)
  const button = second.getByRole('button', { name: 'Remplir depuis le lien (Version 2)' })
  await tabTo(button)
  await page.keyboard.press('Enter')
  await second.getByText('Nom et photo ajoutés.').waitFor()
  // The button keeps the focus under its new name.
  await focused(second.getByRole('button', { name: 'Remplir depuis le lien (Théière en fonte)' }))
  assert.equal(await second.getByLabel('Nom').inputValue(), 'Théière en fonte')
  assert.equal(await second.getByLabel('Prix').inputValue(), '5')
  await photoOf(second).waitFor()
  const first = panel.getByRole('group', { name: 'Version 1', exact: true })
  assert.equal(await first.getByLabel('Nom').inputValue(), '')
  assert.equal(await panel.getByLabel('Titre').inputValue(), 'Service à thé')
  const size = await fillButtonBox(second)
  assert.isAtLeast(size.height, 48)
  assert.isAtMost(size.x + size.width, 360)
  assert.isTrue(await panel.evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth))
  assert.deepEqual(await seriousViolations(page), [])
  assert.deepEqual(errors, [])
})

async function fillButtonBox(scope: Locator) {
  const box = await scope.getByRole('button', { name: /^Remplir depuis le lien/ }).boundingBox()
  return box!
}

test('A Surprise is filled from its link, and its recipient reads nothing about it', async ({
  assert,
  browserContext,
}) => {
  await openShop()
  await using authorContext = await browserContext.browser()!.newContext(phone)
  const owner = await member(assert, browserContext, 'Sarriette')
  const { page, errors } = await member(assert, authorContext, 'Tamaris')
  const { list } = shareList('7a05', 'Sarriette', ['Tamaris'])
  await page.goto(list)
  const panel = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Proposer une surprise' }).click()
  await panel.getByLabel('Lien').fill(link)
  await fillButton(panel).click()
  await panel.getByText('Titre, prix et photo ajoutés.').waitFor()
  assert.equal(await panel.getByLabel('Titre').inputValue(), 'Théière en fonte')
  assert.deepEqual(await seriousViolations(page), [])
  await panel.getByRole('button', { name: 'Proposer', exact: true }).click()
  const proposed = card(page, 'Théière en fonte')
  await proposed.getByText('49,90').waitFor()
  const photo = await proposed.locator('img').getAttribute('src')
  const refused = await owner.page.request.get(new URL(photo!, production.httpsUrl).href)
  assert.equal(refused.status(), 404)
  await owner.page.goto(list)
  await card(owner.page, 'Lanterne').waitFor()
  assert.notInclude(await owner.page.content(), 'Théière')
  assert.deepEqual([...errors, ...owner.errors], [])
})

/** What parts the neighbours of the button from each other while it is absent, in pixels. */
async function gapWithoutButton(scope: Locator) {
  const part = scope.locator('.link-fill')
  await part.waitFor({ state: 'attached' })
  return part.evaluate((element) => {
    const above = element.previousElementSibling!.getBoundingClientRect()
    const below = element.nextElementSibling!.getBoundingClientRect()
    const { rowGap } = getComputedStyle(element.parentElement!)
    return {
      found: Math.round(below.top - above.bottom),
      wanted: Math.round(Number.parseFloat(rowGap)),
    }
  })
}

test('Without a link, the absent button leaves no second gap in any of the three forms', async ({
  assert,
  browserContext,
}) => {
  const { panel, errors } = await openForm(assert, browserContext, '7a07', 'Verveine')
  const wish = await gapWithoutButton(panel)
  assert.isAbove(wish.wanted, 0)
  assert.equal(wish.found, wish.wanted)
  await panel.getByRole('button', { name: 'Ajouter une version' }).click()
  const second = panel.getByRole('group', { name: 'Version 2', exact: true })
  const variant = await gapWithoutButton(second)
  assert.isAbove(variant.wanted, 0)
  assert.equal(variant.found, variant.wanted)
  await second.getByLabel('Lien').fill(link)
  await second.getByRole('button', { name: /^Remplir depuis le lien/ }).waitFor()

  await using authorContext = await browserContext.browser()!.newContext(phone)
  const author = await member(assert, authorContext, 'Angelique')
  await author.page.goto(shareList('7a08', 'Verveine', ['Angelique']).list)
  await author.page.getByRole('button', { name: 'Proposer une surprise' }).click()
  const form = author.page.getByRole('dialog')
  await form.getByLabel('Titre').waitFor()
  const surprise = await gapWithoutButton(form)
  assert.isAbove(surprise.wanted, 0)
  assert.equal(surprise.found, surprise.wanted)
  assert.deepEqual([...errors, ...author.errors], [])
})

test('A cut network and too many links are both said, and the form can still be typed', async ({
  assert,
  browserContext,
}) => {
  const { page, panel, errors } = await openForm(assert, browserContext, '7a06', 'Ulmaire')
  await panel.getByLabel('Lien').fill(link)
  await browserContext.setOffline(true)
  await fillButton(panel).click()
  await panel.getByRole('alert').getByText(networkCut).waitFor()
  assert.equal(await panel.getByLabel('Lien').inputValue(), link)
  await browserContext.setOffline(false)
  // Cut in the middle of the answer: nothing is filled by half.
  const cut = production.cutAnswer('/link-preview')
  await fillButton(panel).click()
  await cut
  await panel.getByRole('alert').getByText(networkCut).waitFor()
  assert.equal(await panel.getByLabel('Titre').inputValue(), '')

  await page.evaluate(async () => {
    const token = /XSRF-TOKEN=([^;]+)/.exec(document.cookie)![1]!
    for (let count = 0; count < 30; count++)
      await fetch('/link-preview', {
        method: 'POST',
        headers: { 'Accept': 'application/json', 'X-XSRF-TOKEN': decodeURIComponent(token) },
      })
  })
  await fillButton(panel).click()
  await panel.getByRole('alert').getByText('Limite de 30 liens par heure atteinte.').waitFor()
  await panel.getByLabel('Titre').fill('À la main')
  await panel.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await card(page, 'À la main').waitFor()
  assert.deepEqual(
    unexpected(errors).filter((error) => !error.includes('ERR_')),
    []
  )
})
