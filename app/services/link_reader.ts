import { Resolver } from 'node:dns/promises'
import type { ClientRequest, IncomingMessage, OutgoingHttpHeaders } from 'node:http'
import { request as openRequest } from 'node:https'
import { connect, isIP, isIPv4 } from 'node:net'
import { pipeline } from 'node:stream/promises'
import { connect as secure } from 'node:tls'
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib'
import { isLocalName, isPublicAddress } from '#services/public_address'

const mebibyte = 1024 * 1024
/** Some shops refuse whatever does not call itself a browser. */
const browser = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:153.0) Gecko/20100101 Firefox/153.0'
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
  | 'analysis'
  | 'answer'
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
}

/** Waits for what cannot be stopped, no longer than the signal allows. A later failure is dropped. */
export function until<T>(signal: AbortSignal, work: Promise<T>) {
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(signal.reason)
    signal.addEventListener('abort', stop, { once: true })
    if (signal.aborted) stop()
    void work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop))
  })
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

/**
 * The answer to a request, or its failure: whatever a site sends ends in one of them. The listeners
 * stay, since an error can still come once the answer is read or given up.
 */
function answerOf(request: ClientRequest) {
  return new Promise<IncomingMessage>((resolve, reject) => {
    request.on('response', resolve)
    request.on('error', reject)
    // The site leaves HTTP: Node hands the connection over, and no longer closes it.
    request.on('upgrade', (_response, socket) => {
      socket.destroy()
      reject(new LinkRefusal('answer'))
    })
    request.on('close', () => reject(new LinkRefusal('answer')))
  })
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
 * docs/features/11-link-preview.md. Every visit, redirections included, goes through `#check`, and so
 * does every push.
 */
export class LinkReader {
  #resolve: NonNullable<LinkReaderOptions['resolve']>
  #ca?: Buffer

  constructor({ resolve = resolveName, ca }: LinkReaderOptions = {}) {
    this.#resolve = resolve
    this.#ca = ca
  }

  /**
   * The address to connect to. What was typed, each redirection and the picture all come here: no
   * rule is applied elsewhere. One forbidden answer is enough to refuse the name.
   */
  async #check(url: URL, signal: AbortSignal) {
    signal.throwIfAborted()
    if (url.protocol !== 'https:') throw new LinkRefusal('protocol')
    // The default port is never written in a parsed address.
    if (url.port) throw new LinkRefusal('port')
    if (url.username || url.password) throw new LinkRefusal('credentials')
    const host = url.hostname.replaceAll(/^\[|\]$/g, '')
    if (!isIP(host) && isLocalName(host)) throw new LinkRefusal('address')
    const addresses = isIP(host) ? [host] : await until(signal, this.#resolve(host))
    if (!addresses.length || !addresses.every(isPublicAddress)) throw new LinkRefusal('address')
    return { host, address: addresses.find(isIPv4) ?? addresses[0]! }
  }

  /** A request to this link, checked and not sent yet. */
  async #open(url: URL, method: string, headers: OutgoingHttpHeaders, signal: AbortSignal) {
    const { host, address } = await this.#check(url, signal)
    return openRequest({
      method,
      host,
      path: url.pathname + url.search,
      headers: { ...headers, Host: url.host },
      signal,
      // Without an agent, the connection serves this visit only.
      createConnection: () =>
        secure({
          // The address, not the name: resolved again, it could lead elsewhere.
          socket: connect({ host: address, port: 443 }),
          host,
          servername: isIP(host) ? '' : host,
          ca: this.#ca,
          rejectUnauthorized: true,
        }),
    })
  }

  /** Reads the content behind this link, or the address it redirects to. */
  async #visit(url: URL, accept: string, maxBytes: number, signal: AbortSignal) {
    const headers = {
      'User-Agent': browser,
      'Accept': accept,
      'Accept-Language': 'fr',
      'Accept-Encoding': 'gzip, deflate, br',
    }
    const request = await this.#open(url, 'GET', headers, signal)
    request.end()
    try {
      const response = await answerOf(request)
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

  /** Refuses an address the server must not contact, without contacting it. */
  async check(link: string, signal: AbortSignal) {
    const url = URL.parse(link)
    if (!url) throw new LinkRefusal('link')
    await this.#check(url, signal)
  }

  /**
   * Sends a message, and returns the status alone: no redirection is followed, nothing is read.
   * `isStillWanted` is asked once connected, since a name can be slow to resolve and a site slow to
   * accept: if not, the connection closes with nothing written, and there is no status.
   */
  async post(
    link: string,
    { headers, body }: { headers: OutgoingHttpHeaders; body: Buffer },
    signal: AbortSignal,
    isStillWanted: () => Promise<boolean>
  ) {
    const url = URL.parse(link)
    if (!url) throw new LinkRefusal('link')
    const request = await this.#open(url, 'POST', headers, signal)
    const answer = answerOf(request)
    const connected = new Promise<void>((resolve) => {
      request.on('socket', (socket) => socket.once('secureConnect', () => resolve()))
    })
    try {
      // Without a connection, the answer is the failure.
      await Promise.race([connected, answer])
      // The answer may come after the time limit, which has closed the connection by then.
      if (!(await until(signal, isStillWanted()))) return null
      // Node writes nothing before this, not even the headers.
      request.end(body)
      const { statusCode } = await answer
      return statusCode!
    } finally {
      request.destroy()
    }
  }

  readPage(link: string, signal: AbortSignal) {
    return this.#read(link, 'text/html', 5 * mebibyte, signal)
  }

  /** The type announced for a picture is not looked at: its content says what it is. */
  async readPicture(link: string, signal: AbortSignal) {
    const picture = 'image/webp,image/png,image/jpeg'
    const { content } = await this.#read(link, picture, 10 * mebibyte, signal)
    return content
  }
}
