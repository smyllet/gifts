import { randomBytes, randomUUIDv7 } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database'

/**
 * What a Guest answered to « C'est toi ? », for one link and one browser, during an hour. It is a row
 * of `sessions` of its own, `<link>.<visitor>`, and not a value of the Guest's session: that one lives
 * in a cookie, which a slow request would write back after « Cacher les réservations ».
 *
 * `revealed_entry` names what a « Non » opened; it is empty after « Oui ». A page that shows Secrets
 * carries it, and the guard of the `<head>` only leaves it on screen while the browser holds the view
 * cookie of that entry, without the one that ends it. The latter outlives an answer that arrives late
 * and brings the former back. Neither gives any right: the server only reads the row.
 */
export const visitorCookie = 'gifts-shared-visitor'
export const viewCookie = 'gifts-shared-view'
export const endedCookie = 'gifts-shared-ended'

const answerAge = 60 * 60
const tokenPattern = /^[\w-]{43}$/
const entryPattern = /^[0-9a-f-]{36}$/

type Answer = { revealed_entry: string | null; expires_at: number }
type Link = { link_id: string }

/** Every cookie of a link stays on its address: another one neither sends nor reads it. */
function cookieOptions({ session, params }: HttpContext, maxAge?: number) {
  return { ...session.config.cookie, path: `/p/${params.token}`, maxAge }
}

function received({ request }: HttpContext, name: string, pattern: RegExp) {
  const value: unknown = request.plainCookie(name, { encoded: false })
  return typeof value === 'string' && pattern.test(value) ? value : null
}

function sendVisible(ctx: HttpContext, name: string, value: string, maxAge: number) {
  const options = { ...cookieOptions(ctx, maxAge), httpOnly: false, encode: false }
  ctx.response.plainCookie(name, value, options)
}

/** Only the time left counts: an answer about to end no longer opens a page. */
function currentAnswer(client: QueryClientContract, id: string) {
  return client
    .query<Answer>()
    .from('sessions')
    .where('id', id)
    .where('expires_at', '>', new Date(Date.now() + 1000))
    .select('revealed_entry', 'expires_at')
    .first()
}

export async function givenAnswer(ctx: HttpContext, client: QueryClientContract, link: Link) {
  const visitor = received(ctx, visitorCookie, tokenPattern)
  return visitor ? currentAnswer(client, `${link.link_id}.${visitor}`) : null
}

/** Takes away what the browser may still show of an entry that is over. */
export function endFormerView(ctx: HttpContext, entry: string | null = null) {
  if (!tokenPattern.test(ctx.params.token)) return
  const view = received(ctx, viewCookie, entryPattern)
  if (!view || view === entry) return
  ctx.response.clearCookie(viewCookie, { ...cookieOptions(ctx), httpOnly: false })
  sendVisible(ctx, `${endedCookie}-${view}`, '1', answerAge)
}

/** What the browser of a Guest keeps along with the page it is about to receive. */
export function sendAnswer(ctx: HttpContext, answer: Answer | null) {
  if (!received(ctx, visitorCookie, tokenPattern))
    ctx.response.plainCookie(visitorCookie, randomBytes(32).toString('base64url'), {
      ...cookieOptions(ctx),
      encode: false,
    })
  const entry = answer?.revealed_entry ?? null
  endFormerView(ctx, entry)
  if (answer && entry)
    sendVisible(ctx, viewCookie, entry, Math.floor((answer.expires_at - Date.now()) / 1000))
}

/**
 * The most careful answer wins: a « Non » neither replaces a « Oui » nor makes a former « Non » last.
 * Any other answer than these three changes nothing. The caller has already written in `trx`.
 */
export async function keepAnswer(
  ctx: HttpContext,
  trx: TransactionClientContract,
  link: Link,
  answer: unknown
) {
  const visitor = received(ctx, visitorCookie, tokenPattern)
  if (!visitor || (answer !== 'yes' && answer !== 'no' && answer !== 'hide')) return
  const id = `${link.link_id}.${visitor}`
  const former = await currentAnswer(trx, id)
  if (answer === 'no' && former) return
  await trx.from('sessions').where('id', id).delete()
  if (answer !== 'hide')
    await trx.table('sessions').insert({
      id,
      data: '{}',
      expires_at: new Date(Date.now() + answerAge * 1000),
      share_link_id: link.link_id,
      revealed_entry: answer === 'no' ? randomUUIDv7() : null,
    })
  endFormerView(ctx)
  if (former?.revealed_entry)
    sendVisible(ctx, `${endedCookie}-${former.revealed_entry}`, '1', answerAge)
}
