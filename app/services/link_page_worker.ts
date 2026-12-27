import { parentPort, workerData } from 'node:worker_threads'
import { load, loadBuffer } from 'cheerio'

/**
 * Reads a page of a shop, on a thread of its own: some pages of 2 MB take minutes to parse, during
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

function readPage(content: Uint8Array, charset?: string) {
  const $ = loadBuffer(Buffer.from(content), {
    encoding: { transportLayerEncodingLabel: charset },
  })
  const meta = (...properties: string[]) => {
    for (const property of properties) {
      const value = $(`meta[property="${property}"]`).attr('content')?.trim()
      if (value) return value
    }
  }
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
  const isEuro = meta('product:price:currency', 'og:price:currency') === 'EUR'
  // Some shops write HTML in these texts: only what a reader would see is kept.
  const plain = (text: string) => load(text.slice(0, 5000)).text().replaceAll(/\s+/g, ' ')
  return {
    titles: [product.name, meta('og:title'), $('title').first().text()]
      .filter((title) => typeof title === 'string')
      .map(plain),
    price:
      findPrice(product) ??
      (isEuro ? meta('product:price:amount', 'og:price:amount') : undefined) ??
      null,
    picture: findPicture(product) ?? meta('og:image:secure_url', 'og:image') ?? null,
  }
}

export type ReadPage = ReturnType<typeof readPage>

const { content, charset } = workerData as { content: Uint8Array; charset?: string }
parentPort!.postMessage(readPage(content, charset))
