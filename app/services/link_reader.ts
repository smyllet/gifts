import { Resolver } from 'node:dns/promises'
import { once } from 'node:events'
import type { IncomingMessage } from 'node:http'
import { get } from 'node:https'
import { connect, isIP, isIPv4, type Socket } from 'node:net'
import { pipeline } from 'node:stream/promises'
import { connect as secure } from 'node:tls'
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib'
import { isPublicAddress } from '#services/public_address'

const maxRedirects = 3
const redirects = [301, 302, 303, 307, 308]

const decoders = {
  'gzip': createGunzip,
  'x-gzip': createGunzip,
  'deflate': createInflate,
  'br': createBrotliDecompress,
}

type LinkProblem =
  | 'address'
  | 'credentials'
  | 'encoding'
  | 'link'
  | 'nothing'
  | 'picture'
  | 'port'
  | 'protocol'
  | 'redirects'
  | 'status'
  | 'type'
  | 'weight'

/** Why a link is not read. The reason is for the log: a page never says it. */
export class LinkRefusal extends Error {
  constructor(readonly reason: LinkProblem) {
    super(`Link refused: ${reason}`)
  }
}

export interface LinkReaderOptions {
  /** Every address a name has. */
  resolve?: (hostname: string) => Promise<string[]>
  /** The authorities trusted instead of those of Node. */
  ca?: Buffer
  /** Opens the connection, to an address that was checked. */
  connect?: (address: string) => Socket
}

/** Waits for what cannot be stopped, no longer than the signal allows. */
export async function until<T>(signal: AbortSignal, work: Promise<T>) {
  const waiting = new AbortController()
  try {
    const stopped = once(signal, 'abort', { signal: waiting.signal }).then(() => {
      throw signal.reason
    })
    signal.throwIfAborted()
    return await Promise.race([work, stopped])
  } finally {
    waiting.abort()
  }
}

async function resolveName(hostname: string) {
  const resolver = new Resolver({ timeout: 2000, tries: 2 })
  const answers = await Promise.allSettled([
    resolver.resolve4(hostname),
    resolver.resolve6(hostname),
  ])
  const addresses = answers.flatMap((answer) => (answer.status === 'fulfilled' ? answer.value : []))
  if (!addresses.length && answers[0].status === 'rejected') throw answers[0].reason
  return addresses
}

async function* limited(source: AsyncIterable<Buffer>, maxBytes: number) {
  let bytes = 0
  for await (const chunk of source) {
    bytes += chunk.length
    if (bytes > maxBytes) throw new LinkRefusal('weight')
    yield chunk
  }
}

/** The limit applies to what is received, then to what it becomes once decompressed. */
async function readBody(response: IncomingMessage, maxBytes: number, signal: AbortSignal) {
  const encoding = response.headers['content-encoding']?.trim().toLowerCase() || 'identity'
  const chunks: Buffer[] = []
  const keep = async (source: AsyncIterable<Buffer>) => {
    for await (const chunk of limited(source, maxBytes)) chunks.push(chunk)
  }
  if (encoding === 'identity') await pipeline(response, keep, { signal })
  else {
    const decoder = Object.entries(decoders).find(([name]) => name === encoding)?.[1]
    if (!decoder) throw new LinkRefusal('encoding')
    const received = (source: AsyncIterable<Buffer>) => limited(source, maxBytes)
    await pipeline(response, received, decoder(), keep, { signal })
  }
  return Buffer.concat(chunks)
}

/**
 * Visits an address chosen by someone, without lending them the network of the server: see
 * docs/features/11-link-preview.md. Every visit, redirections included, goes through `#check`.
 */
export class LinkReader {
  #resolve: NonNullable<LinkReaderOptions['resolve']>
  #connect: NonNullable<LinkReaderOptions['connect']>
  #ca?: Buffer

  constructor({
    resolve = resolveName,
    connect: open = (address) => connect({ host: address, port: 443 }),
    ca,
  }: LinkReaderOptions = {}) {
    this.#resolve = resolve
    this.#connect = open
    this.#ca = ca
  }

  /** The address to connect to. One forbidden answer is enough to refuse the name. */
  async #check(url: URL, signal: AbortSignal) {
    if (url.protocol !== 'https:') throw new LinkRefusal('protocol')
    // The default port is never written in a parsed address.
    if (url.port) throw new LinkRefusal('port')
    if (url.username || url.password) throw new LinkRefusal('credentials')
    const host = url.hostname.replaceAll(/^\[|\]$/g, '')
    const addresses = isIP(host) ? [host] : await until(signal, this.#resolve(host))
    if (!addresses.length || !addresses.every(isPublicAddress)) throw new LinkRefusal('address')
    return { host, address: addresses.find(isIPv4) ?? addresses[0]! }
  }

  /** Reads the content behind this link, or the address it redirects to. */
  async #visit(url: URL, accept: string, maxBytes: number, signal: AbortSignal) {
    const { host, address } = await this.#check(url, signal)
    const request = get({
      host,
      path: url.pathname + url.search,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; LinkPreview/1.0)',
        'Accept': accept,
        'Accept-Language': 'fr',
        'Accept-Encoding': 'gzip, deflate, br',
        'Host': url.host,
      },
      signal,
      createConnection: () =>
        secure({
          socket: this.#connect(address),
          host,
          servername: isIP(host) ? '' : host,
          ca: this.#ca,
          rejectUnauthorized: true,
        }),
    })
    // An error can still come once the answer is read or given up.
    request.on('error', () => {})
    try {
      const [response] = (await once(request, 'response')) as [IncomingMessage]
      const { location } = response.headers
      if (redirects.includes(response.statusCode!) && location) return { location }
      if (response.statusCode !== 200) throw new LinkRefusal('status')
      const type = response.headers['content-type'] ?? ''
      if (accept === 'text/html' && !/^text\/html\s*(;|$)/i.test(type))
        throw new LinkRefusal('type')
      return { type, content: await readBody(response, maxBytes, signal) }
    } finally {
      request.destroy()
    }
  }

  async #read(link: string, accept: string, maxBytes: number, signal: AbortSignal) {
    let target = link
    let base: string | undefined
    for (let followed = 0; followed <= maxRedirects; followed++) {
      const url = URL.parse(target, base)
      if (!url) throw new LinkRefusal('link')
      const answer = await this.#visit(url, accept, maxBytes, signal)
      if (answer.location === undefined) return { ...answer, url: url.href }
      target = answer.location
      base = url.href
    }
    throw new LinkRefusal('redirects')
  }

  readPage(link: string, signal: AbortSignal) {
    return this.#read(link, 'text/html', 2 * 1024 * 1024, signal)
  }

  /** The type announced for a picture is not looked at: its content says what it is. */
  async readPicture(link: string, signal: AbortSignal) {
    const picture = 'image/webp,image/png,image/jpeg'
    const { content } = await this.#read(link, picture, 10 * 1024 * 1024, signal)
    return content
  }
}
