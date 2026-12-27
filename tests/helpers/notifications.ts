import { createDecipheriv, createECDH, hkdfSync, randomBytes, randomUUIDv7 } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { ApiClient, ApiResponse } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import { generateVAPIDKeys } from 'web-push'
import type { NotificationsPage } from '#services/notification_presenter'
import env from '#start/env'
import type { pageShell } from '#services/page_shell'
import { pageProps } from './lists.js'
import type { Member } from './surprises.js'

/** What a page receives around its content: `unread` is worked out by the server. */
type PageShell = Omit<ReturnType<typeof pageShell>, 'unread'> & {
  unread?: Awaited<ReturnType<ReturnType<typeof pageShell>['unread']>>
}

export type Row = {
  id: string
  account_id: string
  type: string
  about_person_id: string | null
  reservation_id: string | null
  gift_id: string | null
  recipient_person_id: string | null
  list_id: string | null
  data: string
  read_at: string | null
  updated_at: string
}

/** Every notification kept, whoever reads it, oldest first. */
export function rows(): Promise<Row[]> {
  return db.query<Row>().from('notifications').orderBy(['created_at', 'id'])
}

/** Who is told what, as « name: type ». */
export async function told() {
  const found = await db
    .from('notifications')
    .join('accounts', 'accounts.id', 'notifications.account_id')
    .join('people', 'people.id', 'accounts.person_id')
    .select('people.name', 'notifications.type')
  return found.map(({ name, type }) => `${name}: ${type}`).sort()
}

export async function accountOf(personId: string): Promise<string> {
  const { id } = await db.from('accounts').where('person_id', personId).select('id').firstOrFail()
  return id
}

export async function makeNotification(personId: string, columns: Partial<Row> = {}) {
  const id = randomUUIDv7()
  const now = new Date().toISOString()
  await db.table('notifications').insert({
    id,
    account_id: await accountOf(personId),
    type: 'wish_changed',
    data: JSON.stringify({ author: 'Léa', title: 'Le Petit Prince' }),
    created_at: now,
    updated_at: now,
    ...columns,
  })
  return id
}

export async function center(client: ApiClient, { cookies }: Member, query = '') {
  const props = await pageProps(client, cookies, `/notifications${query}`)
  return props as unknown as NotificationsPage & PageShell
}

export async function itemsOf(client: ApiClient, member: Member, query = '') {
  const { items } = await center(client, member, query)
  return items
}

/** A gift, as the texts of the interface write it. */
export const quoted = (title: string) => ['«\u00A0', '\u00A0»'].join(title)

/** Sends a request, and checks its status. */
export async function answers(status: number, request: PromiseLike<ApiResponse>) {
  const response = await request
  response.assertStatus(status)
  return response
}

/** The number on the bell, on a page that is not the center. */
export async function bell(client: ApiClient, { cookies }: Member, path = '/my-lists') {
  const { unread } = (await pageProps(client, cookies, path)) as unknown as PageShell
  return unread?.count ?? 0
}

const variables = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'] as const

/** One pair for the whole run: the pages hold the public one, the same in both worlds. */
const { publicKey, privateKey } = generateVAPIDKeys()

/** Lets the instance send pushes. Returns what takes the keys away. */
export function giveKeys() {
  env.set('VAPID_PUBLIC_KEY', publicKey)
  env.set('VAPID_PRIVATE_KEY', privateKey)
  env.set('VAPID_SUBJECT', 'mailto:admin@example.test')
  return () => variables.forEach((name) => env.set(name, ''))
}

/** A browser that accepted: what it gives to the server, and how it reads what it receives. */
export function makeBrowser(endpoint = `https://boutique.test/push/${randomUUIDv7()}`) {
  const keys = createECDH('prime256v1')
  const ownKey = keys.generateKeys()
  const auth = randomBytes(16)
  return {
    endpoint,
    path: new URL(endpoint).pathname,
    subscription: {
      endpoint,
      keys: { p256dh: ownKey.toString('base64url'), auth: auth.toString('base64url') },
    },
    /** RFC 8291 and RFC 8188, for the only record of a short message. */
    read(body: Buffer) {
      const salt = body.subarray(0, 16)
      const serverKey = body.subarray(21, 21 + body[20]!)
      const sealed = body.subarray(21 + body[20]!)
      const info = Buffer.concat([Buffer.from('WebPush: info\0'), ownKey, serverKey])
      const secret = Buffer.from(hkdfSync('sha256', keys.computeSecret(serverKey), auth, info, 32))
      const derived = (name: string, size: number) =>
        Buffer.from(hkdfSync('sha256', secret, salt, `Content-Encoding: ${name}\0`, size))
      const decipher = createDecipheriv(
        'aes-128-gcm',
        derived('aes128gcm', 16),
        derived('nonce', 12)
      )
      decipher.setAuthTag(sealed.subarray(-16))
      const text = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()])
      // The record ends with one delimiter, before any padding.
      return text.subarray(0, text.lastIndexOf(2)).toString()
    },
  }
}

export type Browser = ReturnType<typeof makeBrowser>

export async function subscribe({ send }: Member, browser = makeBrowser()) {
  const response = await send('post', '/push-subscriptions', browser.subscription)
  response.assertStatus(200)
  return browser
}

/** The addresses the server still sends to, sorted. */
export async function endpoints(): Promise<string[]> {
  const found = await db.from('push_subscriptions').select('endpoint').orderBy('endpoint')
  return found.map(({ endpoint }) => endpoint)
}

export async function bodyOf(request: IncomingMessage) {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(chunk)
  return Buffer.concat(chunks)
}
