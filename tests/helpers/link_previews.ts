import { once } from 'node:events'
import type { RequestListener } from 'node:http'
import { mock } from 'node:test'
import type { ApiClient } from '@japa/api-client'
import app from '@adonisjs/core/services/app'
import limiter from '@adonisjs/limiter/services/main'
import db from '@adonisjs/lucid/services/db'
import { type demoPeople } from '#services/demo_account'
import { openLinkSite, shopPage, type LinkSite } from './link_site.js'
import { managerApi, managerSession } from './managers.js'

export const failure = {
  message: 'On n’a pas réussi à lire cette page. Tu peux remplir toi-même.',
}
export const link = 'https://boutique.test/theiere?ref=canary-query'

export async function signIn(client: ApiClient, person: (typeof demoPeople)[number]) {
  const cookies = await managerSession(client, person)
  const send = managerApi(client, cookies)
  return { cookies, send, preview: (url: unknown) => send('post', '/link-preview', { url }) }
}

/** Answers a page at every address, except the pictures. */
export function shop(head: string, image?: Buffer): RequestListener {
  return (request, response) => {
    if (image && request.url === '/photo.jpg')
      response.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(image)
    else response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(shopPage(head))
  }
}

/** The shop of the running test, if any. */
export const current: { site?: LinkSite } = {}

export async function open(...options: Parameters<typeof openLinkSite>) {
  await current.site?.close()
  return (current.site = await openLinkSite(...options))
}

/** Forgets what a test left; returns the same, for what comes after it. */
export async function clearPreviews() {
  const clear = async () => {
    mock.restoreAll()
    await current.site?.close()
    current.site = undefined
    await db.from('people').delete()
    await db.from('groups').delete()
    await db.from('images').delete()
    await db.from('sessions').delete()
    await limiter.clear()
  }
  await clear()
  return clear
}

/** Once the application has closed every connection to the shop. */
export async function disconnected({ sockets }: LinkSite) {
  for (const socket of sockets) if (!socket.closed) await once(socket, 'close')
}

/** Every line of the log written while `run` lasts. */
export async function logged(run: () => Promise<unknown>) {
  const { pino } = await app.container.make('logger')
  const lines: string[] = []
  const { level } = pino
  // Before the transport, which writes from another thread.
  const key = Object.getOwnPropertySymbols(pino).find((own) => own.description === 'pino.stream')!
  const stream = Reflect.get(pino, key) as { write(line: string): void }
  const { mock: written } = mock.method(stream, 'write', (line: string) => lines.push(line))
  pino.level = 'trace'
  try {
    await run()
  } finally {
    pino.level = level
    written.restore()
  }
  return lines
}

/** Puts the time limit of the readings in the hands of the test. */
export function holdDeadlines() {
  const durations: number[] = []
  const deadlines: AbortController[] = []
  mock.method(AbortSignal, 'timeout', (duration: number) => {
    durations.push(duration)
    const deadline = new AbortController()
    deadlines.push(deadline)
    return deadline.signal
  })
  return {
    /** How long each reading was given, in the order they were asked for. */
    durations,
    expire: (reading = deadlines.length - 1) =>
      deadlines[reading]!.abort(new DOMException('Too late', 'TimeoutError')),
  }
}
