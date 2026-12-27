import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import env from '#start/env'
import { imageUrl } from '#services/images'
import { byName, type List } from '#services/lists'
import { inView } from '#services/neutral_view'

export type ListCard = ReturnType<typeof listCard>

const dayInMs = 86_400_000

/** The current day of the instance, as `YYYY-MM-DD`. */
export function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: env.get('APP_TIMEZONE') }).format(new Date())
}

function daysLeft(day: string) {
  return Math.round((Date.parse(day) - Date.parse(today())) / dayInMs)
}

type Dated = Pick<List, 'id' | 'name' | 'occasion_on'>

/** Next occasions first, then Lists without a date, then past occasions from the latest. */
export function bySoonest(a: Dated, b: Dated) {
  const now = today()
  const rank = ({ occasion_on: day }: Dated) => (day === null ? 1 : day >= now ? 0 : 2)
  const order = rank(a) - rank(b)
  if (order) return order
  const days = (a.occasion_on ?? '').localeCompare(b.occasion_on ?? '')
  return (rank(a) === 2 ? -days : days) || byName(a, b)
}

/** « de Léa », « d’Émile ». */
export function ofPerson(name: string) {
  return `${/^[aeiouyhœæ]/i.test(name.normalize('NFD')) ? 'd’' : 'de '}${name}`
}

export function occasion({ i18n }: HttpContext, day: string | null) {
  if (!day) return { date: i18n.t('lists.no_date'), countdown: null }
  const left = daysLeft(day)
  const thisYear = day.slice(0, 4) === today().slice(0, 4)
  const date = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
    // « 25 décembre » alone is clear within this year and the twelve months ahead.
    ...(thisYear || (left >= 0 && left < 365) ? {} : { year: 'numeric' }),
  }).format(new Date(day))
  return { date, countdown: left < 0 ? null : i18n.t('lists.countdown', { days: left }) }
}

/** What proposes to put a List away, from the day after its occasion until someone dismisses it. */
export function reminder(
  { i18n }: HttpContext,
  list: List,
  person: { name: string },
  own: boolean
) {
  const due = !list.reminder_dismissed_at && isPast(list.occasion_on)
  if (!due) return null
  return {
    title: i18n.t('lists.reminder_title', { name: list.name }),
    text: i18n.t(own ? 'lists.reminder' : 'lists.reminder_managed', { name: person.name }),
    url: router.urlBuilder.urlFor('lists.dismissReminder', { id: list.id }),
  }
}

export function isPast(day: string | null) {
  return day !== null && day < today()
}

/** The first three pictures and the number of Wishes of each List, the same for every reader. */
export async function wishSummaries(client: QueryClientContract, listIds: string[]) {
  const wishes = await client
    .from('wishes')
    .whereIn('list_id', listIds)
    .orderBy(['position', 'id'])
    .select('list_id', 'image_id')
  const summaries = new Map<string, WishSummary>()
  for (const { list_id: listId, image_id: image } of wishes) {
    const { photos, count } = summaries.get(listId) ?? { photos: [], count: 0 }
    summaries.set(listId, {
      count: count + 1,
      photos: image && photos.length < 3 ? [...photos, imageUrl(image, 400)] : photos,
    })
  }
  return summaries
}

type WishSummary = { photos: string[]; count: number }

export function listCard(ctx: HttpContext, list: List, wishes?: WishSummary, draft = false) {
  return {
    id: list.id,
    href: inView(ctx, router.urlBuilder.urlFor('lists.show', { id: list.id })),
    name: list.name,
    ...occasion(ctx, list.occasion_on),
    photos: wishes?.photos ?? [],
    count: ctx.i18n.t('lists.wish_count', { count: wishes?.count ?? 0 }),
    badge: draft ? ctx.i18n.t('lists.draft') : null,
  }
}

const labels = [
  'groups',
  'name',
  'name_placeholder',
  'occasion',
  'groups_help',
  'delete_help',
  'actions',
  'create',
  'create_short',
  'edit',
  'delete',
  'delete_short',
  'copy',
  'copy_title',
  'copy_to',
  'copy_new',
  'copy_submit',
  'reminder_dismiss',
  'save',
  'empty_mine',
  'managed',
  'archived',
  'wishes',
  'no_wishes',
  'no_wishes_help',
  'cancel',
  'close',
  'busy',
  'failure',
  'done',
] as const

export function listLabels({ i18n }: HttpContext) {
  return Object.fromEntries(labels.map((label) => [label, i18n.t(`lists.${label}`)])) as Record<
    (typeof labels)[number],
    string
  >
}
