import { parentPort, workerData } from 'node:worker_threads'
import { load, loadBuffer, type CheerioAPI } from 'cheerio'

/**
 * Reads a page of a shop, on a thread of its own: some pages of 5 MB take minutes to parse, during
 * which the application would answer nobody. Node runs this file alone, so it only imports packages.
 */

type Fields = Record<string, unknown>

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [value])
const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null

/** The first product: alone, in a list, in a graph, or as the subject of the page. */
function findProduct(documents: unknown[]) {
  const queue = [...documents]
  for (const node of queue) {
    if (Array.isArray(node)) for (const item of node) queue.push(item)
    else if (isFields(node)) {
      const types = list(node['@type'])
      if (types.some((type) => /^(https?:\/\/schema\.org\/)?Product$/.test(String(type))))
        return node
      queue.push(node['@graph'], node.mainEntity)
    }
  }
  return {}
}

/** The first price in euros. */
function findPrice(product: Fields) {
  const offers = list(product.offers).filter(isFields)
  const priced = offers.flatMap((offer) => [
    offer,
    ...list(offer.priceSpecification).filter(isFields),
  ])
  const inEuros = priced.find(
    (offer) => offer.priceCurrency === 'EUR' && (offer.price ?? offer.lowPrice) !== undefined
  )
  return inEuros && String(inEuros.price ?? inEuros.lowPrice)
}

function findPicture(product: Fields) {
  const [image] = list(product.image)
  const address = isFields(image) ? (image.url ?? image.contentUrl) : image
  return typeof address === 'string' ? address : undefined
}

const amazon =
  /(^|\.)amazon\.(ae|ca|cn|co\.jp|co\.uk|co\.za|com|com\.(au|be|br|mx|tr)|de|eg|es|fr|ie|in|it|nl|pl|sa|se|sg)$/

/** The amount a text starts with, in euros only: `1 249,90 €`, `1.249,90€` or `€1,249.90`. */
function eurosIn(text: string) {
  const [, after, before] = /^\s*(?:€\s*([\d.,\s]*\d)|(\d[\d.,\s]*)€)/.exec(text) ?? []
  const amount = (after ?? before)?.replaceAll(/\s/g, '')
  const [, euros, cents = '00'] = /^(.+?)(?:[.,](\d{2}))?$/.exec(amount ?? '') ?? []
  return euros && `${euros.replaceAll(/[.,]/g, '')}.${cents}`
}

/** Amazon gives no standard data. Any other price of the page may be that of another product. */
function readAmazon($: CheerioAPI) {
  const firstText = (selector: string) =>
    $(selector)
      .toArray()
      .map((tag) => $(tag).text())
      .find((text) => text.trim())
  const photo = $('#landingImage').first()
  return {
    title: firstText('#productTitle'),
    price:
      eurosIn(firstText('#apex-pricetopay-accessibility-label') ?? '') ??
      eurosIn(firstText('.priceToPay') ?? ''),
    // Before the scripts run, the page may only hold a placeholder written in the address.
    picture: [photo.attr('data-old-hires'), photo.attr('src')].find((address) =>
      address?.startsWith('https://')
    ),
  }
}

function readPage(content: Uint8Array, host: string, charset?: string) {
  const $ = loadBuffer(Buffer.from(content), {
    encoding: { transportLayerEncodingLabel: charset },
  })
  const metas = (property: string) =>
    $(`meta[property="${property}"]`)
      .toArray()
      .flatMap((tag) => $(tag).attr('content')?.trim() || [])
  const meta = (...properties: string[]) => properties.flatMap(metas)[0]
  // An amount and its currency come from the same family of tags. Several currencies there would
  // leave the one of the amount to be guessed.
  const metaPrice = ['product', 'og'].flatMap((family) => {
    const currencies = metas(`${family}:price:currency`)
    const inEuros = currencies.length && currencies.every((currency) => currency === 'EUR')
    return inEuros ? metas(`${family}:price:amount`) : []
  })[0]
  const documents = $('script[type="application/ld+json"]')
    .toArray()
    .map((script) => {
      try {
        return JSON.parse($(script).text())
      } catch {
        return null
      }
    })
  const product = findProduct(documents)
  const shop = amazon.test(host) ? readAmazon($) : undefined
  // Some shops write HTML in these texts: only what a reader would see is kept.
  const plain = (text: string) => load(text.slice(0, 5000)).text().replaceAll(/\s+/g, ' ')
  return {
    titles: [product.name, meta('og:title'), shop?.title, $('title').first().text()]
      .filter((title) => typeof title === 'string')
      .map(plain),
    price: findPrice(product) ?? metaPrice ?? shop?.price ?? null,
    picture:
      findPicture(product) ?? meta('og:image:secure_url', 'og:image') ?? shop?.picture ?? null,
  }
}

export type ReadPage = ReturnType<typeof readPage>

const { content, host, charset } = workerData as {
  content: Uint8Array
  host: string
  charset?: string
}
parentPort!.postMessage(readPage(content, host, charset))
