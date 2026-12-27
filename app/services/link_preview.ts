import { once } from 'node:events'
import { Worker } from 'node:worker_threads'
import { convertImage } from '#services/images'
import type { ReadPage } from '#services/link_page_worker'
import { LinkRefusal, until, type LinkReader } from '#services/link_reader'
import { nameIssue, normalizeName } from '#validators/name'
import { priceCents } from '#validators/wish'

const maxDuration = 8000
const maxTitle = 140

/** Parses the page on another thread, stopped with the signal whatever it is doing. */
async function parsePage(content: Buffer, type: string, signal: AbortSignal) {
  const charset = /charset\s*=\s*"?([^\s;"]+)/i.exec(type)?.[1]
  const worker = new Worker(new URL(import.meta.resolve('#services/link_page_worker')), {
    workerData: { content, charset },
    // Nothing read from a stranger needs the secrets of the instance.
    env: {},
    execArgv: [],
    resourceLimits: { maxOldGenerationSizeMb: 256 },
  })
  try {
    const [page] = await once(worker, 'message', { signal })
    return page as ReadPage
  } finally {
    await worker.terminate()
  }
}

/** Cut to the length a typed title may have. An invisible one is none. */
function readableTitle(titles: string[]) {
  const cut = titles.map((title) =>
    normalizeName([...normalizeName(title)].slice(0, maxTitle).join(''))
  )
  return cut.find((title) => !nameIssue(title, maxTitle)) ?? ''
}

/**
 * What the page behind a link says of a product. Any failure is thrown, that of the picture too:
 * the reason is for the log only.
 */
export async function previewLink(reader: LinkReader, link: string) {
  const signal = AbortSignal.timeout(maxDuration)
  const { content, type, url } = await reader.readPage(link, signal)
  const page = await parsePage(content, type, signal)
  const title = readableTitle(page.titles)
  const cents = page.price === null ? null : priceCents(page.price)
  if (!title && cents === null && !page.picture) throw new LinkRefusal('nothing')
  if (!page.picture) return { title, cents, image: null }
  const address = URL.parse(page.picture, url)
  if (!address) throw new LinkRefusal('link')
  const picture = await reader.readPicture(address.href, signal)
  const image = await until(signal, convertImage(picture))
  if (typeof image === 'string') throw new LinkRefusal('picture')
  return { title, cents, image }
}
