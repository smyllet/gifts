import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import type { IncomingMessage, RequestListener } from 'node:http'
import { createServer } from 'node:https'
import { Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mock } from 'node:test'
import { promisify } from 'node:util'
import app from '@adonisjs/core/services/app'
import { LinkReader } from '#services/link_reader'

export const siteAddress = '93.184.215.14'

/** Every name a test gives to the shop. */
const names = [
  ...['boutique.test', 'images.test', 'mon-amazon.fr', 'amazon.boutique.test'],
  ...['amazon.fr.boutique.test', 'amazon.fr', 'www.amazon.fr', 'www.amazon.com.be'],
].map((name) => `DNS:${name}`)

let certificate: Promise<{ key: Buffer; cert: Buffer }> | undefined

async function createCertificate() {
  const directory = await mkdtemp(join(tmpdir(), 'gifts-link-site-'))
  try {
    await promisify(execFile)(
      'openssl',
      [
        ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1'],
        ...['-subj', '/CN=boutique.test'],
        ...['-addext', `subjectAltName=${names.join()},IP:${siteAddress}`],
        ...['-keyout', 'site.key', '-out', 'site.crt'],
      ],
      { cwd: directory }
    )
    const [key, cert] = await Promise.all(
      ['site.key', 'site.crt'].map((file) => readFile(join(directory, file)))
    )
    return { key: key!, cert: cert! }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

/** Leads the connections to port 443 to `port` of this machine, whatever host they are for. */
function divertConnections(port: number, connections: string[]) {
  const { connect } = Socket.prototype
  const { mock: diversion } = mock.method(
    Socket.prototype,
    'connect',
    function (this: Socket, ...given: unknown[]) {
      // `net.connect` gives its arguments in an array.
      const [options, done] = (Array.isArray(given[0]) ? given[0] : given) as [
        { host: string; port: number },
        (() => void)?,
      ]
      if (Number(options.port) !== 443) return Reflect.apply(connect, this, given)
      connections.push(options.host)
      return Reflect.apply(connect, this, [{ host: '127.0.0.1', port }, done ?? undefined])
    }
  )
  return () => diversion.restore()
}

/**
 * A shop on this machine, which the application believes to be on the Internet. Names have the
 * addresses of `hosts`, else a public one. `LinkReader` runs whole, with its own way to connect: only
 * the sockets of Node lead here, and `connections` keeps the host each one was asked for.
 */
export async function openLinkSite(
  answer: RequestListener,
  {
    hosts = {},
    trusted = true,
  }: { hosts?: Record<string, () => string[] | Promise<string[]>>; trusted?: boolean } = {}
) {
  certificate ??= createCertificate()
  const { key, cert } = await certificate
  const requests: IncomingMessage[] = []
  const connections: string[] = []
  const lookups: string[] = []
  const sockets = new Set<Socket>()
  const server = createServer({ key, cert }, (request, response) => {
    requests.push(request)
    response.on('error', () => {})
    answer(request, response)
  }).listen(0, '127.0.0.1')
  server.on('tlsClientError', () => {})
  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('The site has no port')
  const restoreConnections = divertConnections(address.port, connections)
  app.container.swap(
    LinkReader,
    () =>
      new LinkReader({
        ca: trusted ? cert : undefined,
        resolve: async (host) => {
          lookups.push(host)
          return hosts[host] ? hosts[host]() : [siteAddress]
        },
      })
  )
  return {
    requests,
    connections,
    lookups,
    server,
    /** The connections still open. */
    sockets,
    async close() {
      app.container.restore(LinkReader)
      restoreConnections()
      for (const socket of sockets) socket.destroy()
      await new Promise((done) => server.close(done))
    },
  }
}

export type LinkSite = Awaited<ReturnType<typeof openLinkSite>>

/** A page of a shop, from what its head holds. */
export const shopPage = (head: string) =>
  `<!doctype html><html lang="fr"><head><meta charset="utf-8">${head}</head><body></body></html>`

export const productData = (product: object) =>
  `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Product',
    ...product,
  })}</script>`
