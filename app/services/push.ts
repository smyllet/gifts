import { randomUUIDv7 } from 'node:crypto'
import app from '@adonisjs/core/services/app'
import logger from '@adonisjs/core/services/logger'
import router from '@adonisjs/core/services/router'
import i18nManager from '@adonisjs/i18n/services/main'
import limiter from '@adonisjs/limiter/services/main'
import db from '@adonisjs/lucid/services/db'
import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database'
import { generateRequestDetails } from 'web-push'
import type { AccountSession } from '#services/account_session'
import { LinkReader, LinkRefusal } from '#services/link_reader'
import { ReadingPlaces } from '#services/reading_places'
import env from '#start/env'

export type BrowserSubscription = { endpoint: string; keys: { p256dh: string; auth: string } }
type Subscription = { id: string; endpoint: string; p256dh: string; auth: string }

/** Long enough for the answer to the action to be gone: it must not wait for the encryption. */
const delay = 1000
const longest = 10_000
/** The message is worth nothing days later: the center says it all. In seconds. */
const lifetime = 24 * 60 * 60
const places = new ReadingPlaces(4)

const toTell = new Set<string>()
const deliveries = new Set<Promise<void>>()
let timer: NodeJS.Timeout | undefined
let stopping = new AbortController()

/** The keys of the instance, or `null`: then no push is offered nor sent. */
export function vapidKeys() {
  const publicKey = env.get('VAPID_PUBLIC_KEY')
  const privateKey = env.get('VAPID_PRIVATE_KEY')
  const subject = env.get('VAPID_SUBJECT')
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null
}

/** What every push says, whatever happened: also what the service worker shows by itself. */
export function pushMessage() {
  return {
    text: i18nManager.locale('fr').t('notifications.push'),
    url: router.urlBuilder.urlFor('notifications.index'),
  }
}

/** Nothing here can fail, nor delay the action: only the accounts to tell are noted. */
export function pushAfterCommit(trx: TransactionClientContract, accountIds: string[]) {
  trx.after('commit', () => {
    for (const id of accountIds) toTell.add(id)
    if (timer) return
    timer = setTimeout(() => void deliverPushes(), delay)
    timer.unref()
  })
}

/** Sends what is noted. Never rejects: a push that fails is only a line in the log. */
export function deliverPushes() {
  clearTimeout(timer)
  timer = undefined
  const accountIds = [...toTell]
  toTell.clear()
  const delivery = Promise.all(accountIds.map((id) => quietly(() => tellAccount(id)))).then(
    () => {}
  )
  deliveries.add(delivery)
  return delivery.finally(() => deliveries.delete(delivery))
}

/** Gives up what is noted or under way, when the server stops. */
export async function stopPushes() {
  clearTimeout(timer)
  timer = undefined
  toTell.clear()
  stopping.abort()
  await Promise.all(deliveries)
  stopping = new AbortController()
}

async function quietly(run: () => Promise<unknown>) {
  try {
    await run()
  } catch (error) {
    if (stopping.signal.aborted) return
    // Neither the address nor the message of the error, which can hold it: it opens the device.
    const { code, name } = error as { code?: unknown; name?: unknown }
    const reason = error instanceof LinkRefusal ? error.reason : undefined
    logger.warn({ reason, code, name }, 'Unable to send a push')
  }
}

async function tellAccount(accountId: string) {
  const vapidDetails = vapidKeys()
  if (!vapidDetails) return
  const subscriptions = await activeSubscriptions(accountId)
  if (!subscriptions.length) return
  const { signal } = stopping
  const send = (subscription: Subscription) => () =>
    places.hold(subscription.id, signal, () => sendOne(subscription, vapidDetails, signal))
  await limiter
    .use({ requests: 1, duration: '10 minutes' })
    .attempt(`push:${accountId}`, () =>
      Promise.all(subscriptions.map((subscription) => quietly(send(subscription))))
    )
}

/** Those of a session still open for this Account, and not next to a Recipient. */
function activeSubscriptions(accountId: string): Promise<Subscription[]> {
  return db
    .query<Subscription>()
    .from('push_subscriptions')
    .join('sessions', 'sessions.id', 'push_subscriptions.session_id')
    .where('push_subscriptions.account_id', accountId)
    .whereColumn('sessions.user_id', 'push_subscriptions.account_id')
    .where('sessions.expires_at', '>', new Date())
    .whereNull('sessions.neutral_entry')
    .select('push_subscriptions.id', 'endpoint', 'p256dh', 'auth')
}

async function sendOne(
  { id, endpoint, p256dh, auth }: Subscription,
  vapidDetails: NonNullable<ReturnType<typeof vapidKeys>>,
  signal: AbortSignal
) {
  const { headers, body } = generateRequestDetails(
    { endpoint, keys: { p256dh, auth } },
    JSON.stringify(pushMessage()),
    { vapidDetails, TTL: lifetime }
  )
  const reader = await app.container.make(LinkReader)
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(longest)])
  const status = await reader.post(endpoint, { headers, body }, deadline)
  if (status === 404 || status === 410)
    await db.from('push_subscriptions').where({ id, endpoint }).delete()
  else if (status < 200 || status > 299) throw new LinkRefusal('status')
}

/** Whether the server accepts to contact this address: checked again before each push. */
export async function checkSubscription(reader: LinkReader, { endpoint }: BrowserSubscription) {
  await reader.check(endpoint, AbortSignal.timeout(longest))
}

/** One subscription for each session. A browser that changes Account brings its own along. */
export async function saveSubscription(
  trx: TransactionClientContract,
  { accountId, sessionId }: AccountSession,
  { endpoint, keys }: BrowserSubscription
) {
  await trx
    .from('push_subscriptions')
    .where('endpoint', endpoint)
    .orWhere('session_id', sessionId)
    .delete()
  await trx.table('push_subscriptions').insert({
    id: randomUUIDv7(),
    account_id: accountId,
    session_id: sessionId,
    endpoint,
    ...keys,
  })
}

export async function removeSubscription(trx: TransactionClientContract, sessionId: string) {
  await trx.from('push_subscriptions').where('session_id', sessionId).delete()
}

export async function isSubscribed(client: QueryClientContract, sessionId: string) {
  const row = await client.from('push_subscriptions').where('session_id', sessionId).first()
  return row !== null
}
