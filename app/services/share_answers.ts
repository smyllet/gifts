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
 * cookie of that entry, without the one that ends it, and until the time the page says. The one that
 * ends outlives an answer that arrives late and brings the view back; the page can also write it alone,
 * without a network. Neither gives any right: the server reads the row, and the second only hides.
 */
export const visitorCookie = 'gifts-shared-visitor'
export const viewCookie = 'gifts-shared-view'
export const endedCookie = 'gifts-shared-ended'

const answerAge = 60 * 60
/** A « Non » opens nothing during its last instant, in milliseconds. */
export const answerMargin = 1000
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

/**
 * Every name this browser goes by: two first visits at once each give it one, in a cookie of its own.
 * All count, so that neither hides what was answered under the other.
 */
function answerIds({ request }: HttpContext, link: Link) {
  return Object.keys(request.cookiesList())
    .filter((name) => name.startsWith(`${visitorCookie}-`))
    .map((name) => name.slice(visitorCookie.length + 1))
    .filter((visitor) => tokenPattern.test(visitor))
    .map((visitor) => `${link.link_id}.${visitor}`)
}

/**
 * The most careful answer of this browser: « Oui » first. An entry it says is over is no answer: it
 * hid it without reaching the server. An answer counts until its very end; a page asks for `margin`, so
 * that a « Non » about to end no longer opens it. « Oui » hides: it needs none.
 */
export async function givenAnswer(
  ctx: HttpContext,
  client: QueryClientContract,
  link: Link,
  margin = 0
) {
  const now = Date.now()
  const answers = await client
    .query<Answer>()
    .from('sessions')
    .whereIn('id', answerIds(ctx, link))
    .where('expires_at', '>', new Date(now))
    .orderBy('revealed_entry')
    .select('revealed_entry', 'expires_at')
  const cookies = ctx.request.cookiesList()
  return (
    answers.find(
      ({ revealed_entry: entry, expires_at: end }) =>
        !entry || (end > now + margin && !(`${endedCookie}-${entry}` in cookies))
    ) ?? null
  )
}

function endEntry(ctx: HttpContext, entry: string) {
  sendVisible(ctx, `${endedCookie}-${entry}`, '1', answerAge)
}

/** Takes away what the browser may still show of an entry that is over. */
export function endFormerView(ctx: HttpContext, entry: string | null = null) {
  const view = received(ctx, viewCookie, entryPattern)
  if (!view || view === entry) return
  ctx.response.clearCookie(viewCookie, { ...cookieOptions(ctx), httpOnly: false })
  endEntry(ctx, view)
}

/** What the browser of a Guest keeps along with the page it is about to receive. */
export function sendAnswer(ctx: HttpContext, link: Link, answer: Answer | null) {
  if (!answerIds(ctx, link).length)
    ctx.response.plainCookie(`${visitorCookie}-${randomBytes(32).toString('base64url')}`, '1', {
      ...cookieOptions(ctx),
      encode: false,
    })
  const entry = answer?.revealed_entry ?? null
  endFormerView(ctx, entry)
  if (answer && entry)
    sendVisible(ctx, viewCookie, entry, Math.floor((answer.expires_at - Date.now()) / 1000))
}

/** Forgets every « Non » of this browser, and what they opened. « Oui » hides already: it stays. */
export async function takeBack(ctx: HttpContext, trx: TransactionClientContract, link: Link) {
  const revealed = () =>
    trx.from('sessions').whereIn('id', answerIds(ctx, link)).whereNotNull('revealed_entry')
  const rows = await revealed().select('revealed_entry')
  await revealed().delete()
  endFormerView(ctx)
  for (const { revealed_entry: entry } of rows)
    if (entry !== received(ctx, viewCookie, entryPattern)) endEntry(ctx, entry)
}

/**
 * The most careful answer wins: a « Non » neither replaces a « Oui » nor makes a former « Non » last,
 * and « Cacher » leaves a « Oui », which another « Oui » does not make last. Any other answer than
 * these three changes nothing. The caller has already written in `trx`.
 */
export async function keepAnswer(
  ctx: HttpContext,
  trx: TransactionClientContract,
  link: Link,
  answer: unknown
) {
  const ids = answerIds(ctx, link)
  if (!ids.length || (answer !== 'yes' && answer !== 'no' && answer !== 'hide')) return
  const given = await givenAnswer(ctx, trx, link)
  if (answer === 'no' && given) return
  await takeBack(ctx, trx, link)
  if (answer === 'hide' || (given && !given.revealed_entry)) return
  await trx.from('sessions').whereIn('id', ids).delete()
  await trx.table('sessions').insert({
    id: ids[0],
    data: '{}',
    expires_at: new Date(Date.now() + answerAge * 1000),
    share_link_id: link.link_id,
    revealed_entry: answer === 'no' ? randomUUIDv7() : null,
  })
}
