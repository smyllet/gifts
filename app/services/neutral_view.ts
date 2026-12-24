import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import type { List, Person } from '#services/lists'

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
 * Whether the page is neutral, or `null` for the Recipient, who reads no Secret in the first place.
 * The history goes with the ordinary pages, so that « Précédent » finds none of them again.
 */
export function neutralMode(ctx: HttpContext, person: Person) {
  if (person.id === ctx.auth.user!.personId) return null
  const active = isNeutral(ctx)
  if (active) ctx.inertia.clearHistory()
  return { active }
}

/** The way into the neutral view of a List, or out of it. */
export async function neutralView(
  ctx: HttpContext,
  client: QueryClientContract,
  list: List,
  person: Person
) {
  const mode = neutralMode(ctx, person)
  if (!mode) return null
  const account = await client.from('accounts').where('person_id', person.id).select('id').first()
  const path = router.urlBuilder.urlFor('lists.show', { id: list.id })
  const text = (key: string) => ctx.i18n.t(`neutral.${key}`, { name: person.name })
  const panel = mode.active ? 'quit' : 'enter'
  return {
    ...mode,
    url: mode.active ? path : neutral(path),
    // Without an Account, the Recipient reads the screens of the others.
    suggested: !account,
    label: text('label'),
    action: text(panel),
    actionLabel: text(`${panel}_label`),
    title: text(`${panel}_title`),
    help: text(`${panel}_help`),
    done: text(`${panel}_done`),
  }
}

function neutral(path: string) {
  return `${path}?view=neutral`
}
