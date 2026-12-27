import { Worker } from 'node:worker_threads'
import { convertImage } from '#services/images'
import type { ReadPage } from '#services/link_page_worker'
import { LinkRefusal, until, type LinkReader } from '#services/link_reader'
import { ReadingPlaces } from '#services/reading_places'
import { nameIssue, normalizeName } from '#validators/name'
import { priceCents } from '#validators/wish'

const maxDuration = 8000
const maxTitle = 140

// A page or a picture can take almost 600 MiB: more at once would stop an instance of 2 GiB.
const places = new ReadingPlaces(2)

/**
 * Parses the page on another thread, stopped with the signal whatever it is doing. Only its end
 * settles the promise: until then it holds memory, and may still fail.
 */
function parsePage(content: Buffer, type: string, signal: AbortSignal) {
  const charset = /charset\s*=\s*"?([^\s;"]+)/i.exec(type)?.[1]
  return new Promise<ReadPage>((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.resolve('#services/link_page_worker')), {
      workerData: { content, charset },
      // Nothing read from a stranger needs the secrets of the instance.
      env: {},
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: 256 },
    })
    const stop = () => void worker.terminate()
    let page: ReadPage | undefined
    let failure: unknown = new LinkRefusal('analysis')
    worker.on('message', (read: ReadPage) => {
      page = read
      stop()
    })
    worker.on('error', (error) => (failure = error))
    worker.on('exit', () => {
      signal.removeEventListener('abort', stop)
      if (page) resolve(page)
      else reject(failure)
    })
    signal.addEventListener('abort', stop, { once: true })
    if (signal.aborted) stop()
  })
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
 * the reason is for the log only. The time limit covers the wait for a place. The answer comes no
 * later, even when the place is still held by what cannot be stopped at once.
 */
export function previewLink(
  reader: LinkReader,
  link: string,
  { accountId, abandoned }: { accountId: string; abandoned: AbortSignal }
) {
  const signal = AbortSignal.any([AbortSignal.timeout(maxDuration), abandoned])
  return until(
    signal,
    places.hold(accountId, signal, () => readProduct(reader, link, signal))
  )
}

async function readProduct(reader: LinkReader, link: string, signal: AbortSignal) {
  const { content, type, url } = await reader.readPage(link, signal)
  const page = await parsePage(content, type, signal)
  const title = readableTitle(page.titles)
  const cents = page.price === null ? null : priceCents(page.price)
  if (!title && cents === null && !page.picture) throw new LinkRefusal('nothing')
  if (!page.picture) return { title, cents, image: null }
  const address = URL.parse(page.picture, url)
  if (!address) throw new LinkRefusal('link')
  const picture = await reader.readPicture(address.href, signal)
  signal.throwIfAborted()
  const image = await convertImage(picture)
  if (typeof image === 'string') throw new LinkRefusal('picture')
  return { title, cents, image }
}
