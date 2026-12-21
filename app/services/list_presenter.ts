import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import env from '#start/env'
import { byName, type List } from '#services/lists'

export type ListCard = ReturnType<typeof listCard>

const dayInMs = 86_400_000

/** The current day of the instance, as `YYYY-MM-DD`. */
export function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: env.get('APP_TIMEZONE') }).format(new Date())
}

function daysLeft(day: string) {
  return Math.round((Date.parse(day) - Date.parse(today())) / dayInMs)
}

/** Next occasions first, then Lists without a date, then past occasions from the latest. */
export function bySoonest(a: List, b: List) {
  const now = today()
  const rank = ({ occasion_on: day }: List) => (day === null ? 1 : day >= now ? 0 : 2)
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

export function listCard(ctx: HttpContext, list: List, draft = false) {
  return {
    id: list.id,
    href: router.urlBuilder.urlFor('lists.show', { id: list.id }),
    name: list.name,
    ...occasion(ctx, list.occasion_on),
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
  'save',
  'empty_mine',
  'managed',
  'archived',
  'wishes',
  'no_wishes',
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
