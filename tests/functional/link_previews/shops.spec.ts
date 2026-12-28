import { test } from '@japa/runner'
import { demoPeople } from '#services/demo_account'
import { clearPreviews, open, shop, signIn } from '#tests/helpers/link_previews'
import { productData } from '#tests/helpers/link_site'
import { picture } from '#tests/helpers/wishes'

const [, lea] = demoPeople
const product = '/dp/B000000000'
const photo = 'https://images.test/photo.jpg'
/** The block of the main price. */
const mainPrice = (shown: string) => `<div id="corePriceDisplay_desktop_feature_div">${shown}</div>`
/** What the shop shows of a teapot, without any standard data. */
const teapot =
  '<title>Théière : Boutique : Cuisine</title><input id="productTitle" value="">' +
  '<span id="productTitle">  Théière en fonte </span>' +
  `<img id="landingImage" data-old-hires="${photo}" src="/petite.jpg">` +
  '<span class="a-offscreen">3,00 €</span>' +
  mainPrice(
    '<span id="apex-pricetopay-accessibility-label"> 1 249,90 € avec 5 % d’économies </span>'
  )

test.group('Link preview of Amazon', (group) => {
  group.each.setup(() => clearPreviews())

  test('The page of a product gives its title, its price and its picture', async ({
    assert,
    client,
  }) => {
    const site = await open(shop(teapot, await picture()))
    const { preview } = await signIn(client, lea)
    const response = await preview(`https://www.amazon.fr${product}`)
    response.assertStatus(200)
    const { image, ...texts } = response.body()
    assert.deepEqual(texts, { title: 'Théière en fonte', price: '1249,90' })
    assert.isString(image.id)
    assert.deepEqual(site.lookups, ['www.amazon.fr', 'images.test'])
  })

  test('Only a site of Amazon is read this way: {host}')
    .with([
      { host: 'amazon.fr', title: 'Théière en fonte' },
      { host: 'www.amazon.com.be', title: 'Théière en fonte' },
      { host: 'amazon.fr.boutique.test', title: 'Théière : Boutique : Cuisine' },
      { host: 'mon-amazon.fr', title: 'Théière : Boutique : Cuisine' },
      { host: 'amazon.boutique.test', title: 'Théière : Boutique : Cuisine' },
    ])
    .run(async ({ assert, client }, { host, title }) => {
      await open(shop(teapot, await picture()))
      const { preview } = await signIn(client, lea)
      const response = await preview(`https://${host}${product}`)
      response.assertStatus(200)
      assert.equal(response.body().title, title)
      assert.equal(response.body().price === '', title !== 'Théière en fonte')
      assert.equal(response.body().image === null, title !== 'Théière en fonte')
    })

  test('A short link is read by the site it leads to', async ({ assert, client }) => {
    const page = shop(teapot, await picture())
    await open((request, response) => {
      if (request.headers.host === 'boutique.test')
        response.writeHead(301, { Location: `https://www.amazon.fr${product}` }).end()
      else page(request, response)
    })
    const { preview } = await signIn(client, lea)
    const response = await preview('https://boutique.test/court')
    response.assertStatus(200)
    assert.equal(response.body().title, 'Théière en fonte')
  })

  test('The price is the main one, in euros, or none: {shown}')
    .with([
      {
        shown: '<b class="priceToPay"><i class="a-offscreen"> </i><i>7,50€</i></b>',
        price: '7,50',
      },
      { shown: '<b class="priceToPay"><i>12,00€</i><i>12,00€</i></b>', price: '12' },
      { shown: '<b class="priceToPay">1.249,90 €</b>', price: '1249,90' },
      { shown: '<b class="priceToPay">€1,249.90</b>', price: '1249,90' },
      { shown: '<b class="priceToPay">1 249 €</b>', price: '1249' },
      { shown: '<b class="priceToPay">$12.00</b>', price: '' },
      { shown: '<b class="a-price"><i class="a-offscreen">3,00 €</i></b>', price: '' },
    ])
    .run(async ({ assert, client }, { shown, price }) => {
      await open(shop(`<span id="productTitle">Théière</span>${mainPrice(shown)}`))
      const { preview } = await signIn(client, lea)
      const response = await preview(`https://www.amazon.fr${product}`)
      response.assertStatus(200)
      assert.deepEqual(response.body(), { title: 'Théière', price, image: null })
    })

  test('The price of another product is never taken: {shown}')
    .with([
      { shown: '<div id="sims"><b class="priceToPay">19,90 €</b></div>' },
      { shown: '<b id="apex-pricetopay-accessibility-label">19,90 €</b>' },
      { shown: `${mainPrice('Indisponible')}<b class="priceToPay">19,90 €</b>` },
    ])
    .run(async ({ assert, client }, { shown }) => {
      await open(shop(`<span id="productTitle">Théière</span>${shown}`))
      const { preview } = await signIn(client, lea)
      const response = await preview(`https://www.amazon.fr${product}`)
      response.assertStatus(200)
      assert.deepEqual(response.body(), { title: 'Théière', price: '', image: null })
    })

  test('The main price is found in each block that shows it: {block}')
    .with([
      { block: 'corePriceDisplay_desktop_feature_div' },
      { block: 'corePrice_feature_div' },
      { block: 'corePrice_desktop' },
    ])
    .run(async ({ assert, client }, { block }) => {
      const other = '<b class="priceToPay">19,90 €</b>'
      await open(shop(`${other}<div id="${block}"><b class="priceToPay">7,50€7,50€</b></div>`))
      const { preview } = await signIn(client, lea)
      const response = await preview(`https://www.amazon.fr${product}`)
      response.assertStatus(200)
      assert.equal(response.body().price, '7,50')
    })

  test('An amount is read whole, or not at all: {shown}')
    .with([
      { shown: '€12 5% de remise', price: '12' },
      { shown: '€12.50 5% de remise', price: '12,50' },
      { shown: '€12 500% de remise', price: '12' },
      { shown: '€12€12', price: '12' },
      { shown: '12€12€', price: '12' },
      { shown: '1\u00a0249,90\u00a0€', price: '1249,90' },
      { shown: '1\u202f249,90\u202f€', price: '1249,90' },
      { shown: '€1\u00a0249,90', price: '1249,90' },
      { shown: '€1,249', price: '1249' },
      { shown: '€7,5', price: '' },
      { shown: '7,5 €', price: '' },
      { shown: '€12 500 g', price: '' },
      { shown: '€12,5% de remise', price: '' },
      { shown: '€125%', price: '' },
      { shown: '12€50', price: '' },
      { shown: '12 5 €', price: '' },
      { shown: '€1.249.90', price: '' },
      { shown: '1,24,90 €', price: '' },
    ])
    .run(async ({ assert, client }, { shown, price }) => {
      const main = mainPrice(`<b class="priceToPay">${shown}</b>`)
      await open(shop(`<span id="productTitle">Théière</span>${main}`))
      const { preview } = await signIn(client, lea)
      const response = await preview(`https://www.amazon.fr${product}`)
      response.assertStatus(200)
      assert.equal(response.body().price, price)
    })

  test('A price without end costs nothing: {kind}')
    .with([
      { kind: 'spaces', shown: `€${' '.repeat(4_000_000)}` },
      { kind: 'digits', shown: `€${'1'.repeat(4_000_000)}` },
      { kind: 'groups', shown: `€1${' 234'.repeat(1_000_000)}` },
    ])
    .run(async ({ assert, client }, { shown }) => {
      const main = mainPrice(`<b class="priceToPay">${shown}</b>`)
      await open(shop(`<span id="productTitle">Théière</span>${main}`))
      const { preview } = await signIn(client, lea)
      const response = await preview(`https://www.amazon.fr${product}`)
      response.assertStatus(200)
      assert.deepEqual(response.body(), { title: 'Théière', price: '', image: null })
    })

  test('The picture shown is taken without a larger one, unless it is only a placeholder')
    .with([
      { src: photo, isFound: true },
      { src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', isFound: false },
    ])
    .run(async ({ assert, client }, { src, isFound }) => {
      const image = `<img id="landingImage" data-old-hires="" src="${src}">`
      const page = shop(`<span id="productTitle">Théière</span>${image}`, await picture())
      await open(page)
      const { preview } = await signIn(client, lea)
      const response = await preview(`https://www.amazon.fr${product}`)
      response.assertStatus(200)
      assert.equal(response.body().image !== null, isFound)
    })

  test('Standard data comes first, and is only completed', async ({ assert, client }) => {
    const data = productData({
      name: 'Théière noire',
      offers: { price: '20', priceCurrency: 'EUR' },
    })
    await open(shop(data + teapot, await picture()))
    const { preview } = await signIn(client, lea)
    const response = await preview(`https://www.amazon.fr${product}`)
    response.assertStatus(200)
    const { image, ...texts } = response.body()
    assert.deepEqual(texts, { title: 'Théière noire', price: '20' })
    assert.isString(image.id)
  })
})
