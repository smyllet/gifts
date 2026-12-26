import { randomUUIDv7 } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import db from '@adonisjs/lucid/services/db'
import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database'
import type { Person } from '#services/lists'

/**
 * The neutral view belongs to the session of the Account, in `sessions.neutral_entry`: the identifier
 * of the current entry, or nothing in the ordinary view. It therefore never ends before the session,
 * and what counts is the order in which the server handles requests, not the one of its answers.
 *
 * The session is written back at the end of each request, but only its own columns: every change
 * here is a single statement on this one, which a slow request cannot undo.
 *
 * The browser holds a copy in a cookie, for the guard of the `<head>` alone, so scripts can read it.
 * Its name ends with the identifier of the entry: an answer that arrives late can only bring back or
 * clear the copy of an entry already ended. `NeutralViewMiddleware` puts the copies right.
 */
export const neutralViewCookie = 'gifts-neutral-view'

function cookieOptions({ session }: HttpContext) {
  return { ...session.config.cookie, httpOnly: false }
}

/** Every cookie the guard of the `<head>` reads as a copy: former entries, or none, included. */
function receivedCopies({ request }: HttpContext) {
  return Object.keys(request.cookiesList()).filter(
    (name) => name === neutralViewCookie || name.startsWith(`${neutralViewCookie}-`)
  )
}

function sendCopy(ctx: HttpContext, entry: string) {
  ctx.response.plainCookie(`${neutralViewCookie}-${entry}`, '1', {
    ...cookieOptions(ctx),
    encode: false,
  })
}

/** Clears the copies held by the browser, but the one of `entry`. */
export function clearCopies(ctx: HttpContext, entry?: string | null) {
  for (const name of receivedCopies(ctx))
    if (name !== `${neutralViewCookie}-${entry}`) ctx.response.clearCookie(name, cookieOptions(ctx))
}

/** Keeps the entry under way, if any: two tabs that enter together share it. */
async function enterNeutralView({ session }: HttpContext, client: QueryClientContract) {
  const [row] = await client.rawQuery<{ neutral_entry: string }[]>(
    'UPDATE sessions SET neutral_entry = COALESCE(neutral_entry, ?) WHERE id = ? RETURNING neutral_entry',
    [randomUUIDv7(), session.sessionId]
  )
  return row?.neutral_entry
}

function currentEntry({ session }: HttpContext, client: QueryClientContract) {
  return client
    .query<{ neutral_entry: string | null }>()
    .from('sessions')
    .where('id', session.sessionId)
    .select('neutral_entry')
    .first()
}

/**
 * Whether this browser is in the neutral view: only « Quitter » or the end of the session ends it.
 * A session closed in the meantime counts as neutral.
 */
export async function inNeutralView(ctx: HttpContext, client: QueryClientContract) {
  const session = await currentEntry(ctx, client)
  return !session || session.neutral_entry !== null
}

export async function leaveNeutralView(ctx: HttpContext) {
  await db.from('sessions').where('id', ctx.session.sessionId).update({ neutral_entry: null })
  clearCopies(ctx)
}

/** Puts the copies of the browser right; returns whether one was wrong. */
export async function alignCopies(ctx: HttpContext) {
  const received = receivedCopies(ctx)
  const session = await currentEntry(ctx, db.connection())
  if (!session) return false
  const { neutral_entry: entry } = session
  const expected = entry ? [`${neutralViewCookie}-${entry}`] : []
  if (received.length === expected.length && expected.every((name) => received.includes(name)))
    return false
  clearCopies(ctx, entry)
  if (entry) sendCopy(ctx, entry)
  return true
}

/**
 * Reads a page that may hold Secrets in one state of the database, the check of the neutral view
 * included: whatever is written once it is open never shows. Only queries go in there, all on this
 * `trx`: the caller renders afterwards.
 */
export function readPage<T>(
  ctx: HttpContext,
  read: (trx: TransactionClientContract) => Promise<T>
) {
  return db.transaction(async (trx) => {
    // Entering writes: the SQLite write lock comes before a read can establish a stale snapshot.
    if (isNeutral(ctx)) await trx.rawQuery('UPDATE sessions SET id = id WHERE 0')
    return read(trx)
  })
}

/**
 * Whether a browser in the neutral view asks for an ordinary page: it must then get `toNeutral`,
 * before any Secret is read. The Recipient reads the same page as ever.
 */
export async function strays(ctx: HttpContext, client: QueryClientContract, person: Person) {
  if (person.id === ctx.auth.user!.personId || isNeutral(ctx)) return false
  return inNeutralView(ctx, client)
}

export function toNeutral({ response }: HttpContext, path: string) {
  return response.redirect().withQs(false).toPath(neutral(path))
}

/**
 * Whether the page is asked without any Secret, to browse a List next to its Recipient. Whatever
 * the value of `view`: an unknown one must not show what a neutral page hides.
 */
export function isNeutral({ request }: HttpContext) {
  return 'view' in request.qs()
}

/** An address of this instance, which stays neutral when the page is. */
export function inView(ctx: HttpContext, path: string) {
  return isNeutral(ctx) ? neutral(path) : path
}

/**
 * The way into the neutral view of a List or of a Wish, whose ordinary address is `path`, or out of
 * it. `null` for the Recipient, who reads no Secret in the first place.
 */
export async function neutralView(
  ctx: HttpContext,
  client: QueryClientContract,
  person: Person,
  path: string
) {
  if (person.id === ctx.auth.user!.personId) return null
  const active = isNeutral(ctx)
  if (active) await holdNeutralView(ctx, client)
  const account = await client.from('accounts').where('person_id', person.id).select('id').first()
  return {
    ...neutralTexts(ctx, path, person.name),
    // Without an Account, the Recipient reads the screens of the others.
    suggested: !account,
  }
}

/** « Mes cadeaux » in a browser in the neutral view: only the way out, whatever is offered. */
export async function neutralGifts(ctx: HttpContext, client: QueryClientContract, path: string) {
  await holdNeutralView(ctx, client)
  return { ...neutralTexts(ctx, path), suggested: false }
}

async function holdNeutralView(ctx: HttpContext, client: QueryClientContract) {
  // The history goes with the ordinary pages, so that « Précédent » finds none of them again.
  ctx.inertia.clearHistory()
  const entry = await enterNeutralView(ctx, client)
  if (entry) sendCopy(ctx, entry)
}

function neutralTexts(ctx: HttpContext, path: string, name = '') {
  const active = isNeutral(ctx)
  const text = (key: string) => ctx.i18n.t(`neutral.${key}`, { name })
  const panel = active ? 'quit' : 'enter'
  return {
    active,
    url: active ? path : neutral(path),
    leaveUrl: active ? router.urlBuilder.urlFor('neutral_view.destroy') : null,
    label: text('label'),
    action: text(panel),
    actionLabel: text(`${panel}_label`),
    title: text(`${panel}_title`),
    help: text(`${panel}_help`),
    done: text(`${panel}_done`),
    refused: text('refused'),
  }
}

function neutral(path: string) {
  return `${path}?view=neutral`
}
