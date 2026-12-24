import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import type { Person } from '#services/lists'

/**
 * Held by a browser in the neutral view, for all its tabs. Only its presence counts, its value says
 * nothing, and it never opens anything: it only takes Secrets away. The guard of the `<head>` reads
 * it to refuse an ordinary page made before it, so scripts can.
 */
export const neutralViewCookie = 'gifts-neutral-view'

function cookieOptions({ session }: HttpContext) {
  return { ...session.config.cookie, httpOnly: false }
}

/** Whether this browser is in the neutral view: only « Quitter » or the end of the session ends it. */
export function inNeutralView({ request }: HttpContext) {
  return neutralViewCookie in request.cookiesList()
}

export function leaveNeutralView(ctx: HttpContext) {
  if (inNeutralView(ctx)) ctx.response.clearCookie(neutralViewCookie, cookieOptions(ctx))
}

/**
 * Whether a browser in the neutral view asks for an ordinary page: it must then get `toNeutral`,
 * before any Secret is read. The Recipient reads the same page as ever.
 */
export function strays(ctx: HttpContext, person: Person) {
  return person.id !== ctx.auth.user!.personId && inNeutralView(ctx) && !isNeutral(ctx)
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
  if (active) holdNeutralView(ctx)
  const account = await client.from('accounts').where('person_id', person.id).select('id').first()
  return {
    ...neutralTexts(ctx, path, person.name),
    // Without an Account, the Recipient reads the screens of the others.
    suggested: !account,
  }
}

/** « Mes cadeaux » in a browser in the neutral view: only the way out, whatever is offered. */
export function neutralGifts(ctx: HttpContext, path: string) {
  holdNeutralView(ctx)
  return { ...neutralTexts(ctx, path), suggested: false }
}

function holdNeutralView(ctx: HttpContext) {
  // The history goes with the ordinary pages, so that « Précédent » finds none of them again.
  ctx.inertia.clearHistory()
  // Prolonged at each page, like the session: the neutral view never ends by itself.
  ctx.response.plainCookie(neutralViewCookie, '1', { ...cookieOptions(ctx), encode: false })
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
