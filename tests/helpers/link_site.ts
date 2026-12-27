import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import type { IncomingMessage, RequestListener } from 'node:http'
import { createServer } from 'node:https'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import app from '@adonisjs/core/services/app'
import { LinkReader } from '#services/link_reader'

export const siteAddress = '93.184.215.14'

let certificate: Promise<{ key: Buffer; cert: Buffer }> | undefined

async function createCertificate() {
  const directory = await mkdtemp(join(tmpdir(), 'gifts-link-site-'))
  try {
    await promisify(execFile)(
      'openssl',
      [
        ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1'],
        ...['-subj', '/CN=boutique.test'],
        ...['-addext', 'subjectAltName=DNS:boutique.test,DNS:images.test,IP:93.184.215.14'],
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

/**
 * A shop on this machine, which the application believes to be on the Internet. Names have the
 * addresses of `hosts`, else a public one. The checks of `LinkReader` run whole: only what follows
 * them, the opening of the socket, leads here, and `connections` keeps the address it was given.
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
  const server = createServer({ key, cert }, (request, response) => {
    requests.push(request)
    response.on('error', () => {})
    answer(request, response)
  }).listen(0, '127.0.0.1')
  server.on('tlsClientError', () => {})
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('The site has no port')
  app.container.swap(
    LinkReader,
    () =>
      new LinkReader({
        ca: trusted ? cert : undefined,
        resolve: async (host) => {
          lookups.push(host)
          return hosts[host] ? hosts[host]() : [siteAddress]
        },
        connect: (checked) => {
          connections.push(checked)
          return connect(address.port, '127.0.0.1')
        },
      })
  )
  return {
    requests,
    connections,
    lookups,
    async close() {
      app.container.restore(LinkReader)
      server.closeAllConnections()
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
