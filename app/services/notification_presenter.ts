import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import type { Notification } from '#secrecy/notifications'
import { listLabels, today } from '#services/list_presenter'
import { isSubscribed, vapidKeys } from '#services/push'
import env from '#start/env'

export type NotificationsPage = Awaited<ReturnType<typeof notificationsPage>>

const { urlFor } = router.urlBuilder

export async function notificationsPage(
  ctx: HttpContext,
  client: QueryClientContract,
  { more, notifications }: { more: boolean; notifications: Notification[] },
  { number, unread }: { number: number; unread: number }
) {
  const { i18n } = ctx
  const address = (page: number) => urlFor('notifications.index', [], { qs: { page } })
  return {
    title: i18n.t('notifications.title'),
    // An ordinary page, which the guard of the `<head>` takes away once the neutral view is open.
    neutral: { active: false },
    items: notifications.map((notification) => item(ctx, notification)),
    empty: i18n.t('notifications.empty'),
    readAll: unread
      ? { url: urlFor('notifications.readAll'), label: i18n.t('notifications.read_all') }
      : null,
    newerUrl: number > 1 ? address(number - 1) : null,
    olderUrl: more ? address(number + 1) : null,
    push: await pushOffer(ctx, client),
    labels: {
      ...listLabels(ctx),
      new: i18n.t('notifications.new'),
      newer: i18n.t('notifications.newer'),
      older: i18n.t('notifications.older'),
      pages: i18n.t('notifications.pages'),
    },
  }
}

function item(
  { i18n }: HttpContext,
  { id, type, data, read_at: readAt, updated_at: updatedAt }: Notification
) {
  // Whoever manages the giver reads who gives; the managed Person, who manages them.
  const key =
    type === 'manager_added'
      ? data.manager
        ? 'managed_by'
        : 'manager_of'
      : type === 'reservation_released' && data.giver
        ? 'reservation_released_for'
        : type
  return {
    id,
    kind: type,
    text: i18n.t(`notifications.${key}`, data),
    about: data.giver ? i18n.t('notifications.about', { name: data.giver }) : null,
    when: capitalized(elapsed(new Date(updatedAt), i18n.t('notifications.now'))),
    isNew: readAt === null,
    openUrl: urlFor('notifications.open', { id }),
  }
}

function capitalized(text: string) {
  return text.charAt(0).toLocaleUpperCase('fr') + text.slice(1)
}

/** « il y a 2 heures », « hier », then the day. */
function elapsed(date: Date, now: string) {
  const relative = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' })
  const timeZone = env.get('APP_TIMEZONE')
  const day = new Intl.DateTimeFormat('en-CA', { timeZone }).format(date)
  const days = Math.round((Date.parse(day) - Date.parse(today())) / 86_400_000)
  const minutes = Math.min(0, Math.ceil((date.getTime() - Date.now()) / 60_000))
  if (minutes === 0) return now
  if (days === 0 && minutes > -60) return relative.format(minutes, 'minute')
  if (days === 0) return relative.format(Math.ceil(minutes / 60), 'hour')
  if (days > -7) return relative.format(days, 'day')
  const sameYear = day.slice(0, 4) === today().slice(0, 4)
  return new Intl.DateTimeFormat('fr', {
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
    timeZone,
  }).format(date)
}

/** The push on this device, or `null` when the instance has no key to send any. */
export async function pushOffer({ i18n, session }: HttpContext, client: QueryClientContract) {
  const keys = vapidKeys()
  if (!keys) return null
  const text = (key: string) => i18n.t(`notifications.${key}`)
  return {
    publicKey: keys.publicKey,
    url: urlFor('push_subscriptions.store'),
    subscribed: await isSubscribed(client, session.sessionId),
    texts: {
      title: text('push_title'),
      titleOn: text('push_title_on'),
      help: text('push_help'),
      enable: text('push_enable'),
      disable: text('push_disable'),
      denied: text('push_denied'),
      failure: text('push_failure'),
      busy: text('push_busy'),
    },
  }
}
