import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import db from '@adonisjs/lucid/services/db'
import { SecrecyService } from '#secrecy/secrecy_service'
import { personViewer } from '#secrecy/viewer'
import { instanceBrand } from '#services/instance_brand'
import { inNeutralView, inView, isNeutral } from '#services/neutral_view'

export function adminNavigation(ctx: HttpContext) {
  const { i18n } = ctx
  const url = router.urlBuilder
  return {
    label: i18n.t('admin.title'),
    subtitle: i18n.t('admin.subtitle'),
    people: { href: inView(ctx, url.urlFor('admin/people.index')), label: i18n.t('admin.people') },
    groups: { href: inView(ctx, url.urlFor('admin/groups.index')), label: i18n.t('admin.groups') },
  }
}

/**
 * What is new, or no property at all: without news as in the neutral view, which must not say more.
 * The view and the number are read in the same state.
 */
async function unread(ctx: HttpContext) {
  if (isNeutral(ctx)) return undefined
  const count = await db.transaction(async (trx) => {
    if (await inNeutralView(ctx, trx)) return 0
    return SecrecyService.unreadNotifications(trx, personViewer(ctx.auth.user!.personId))
  })
  return count ? { count, label: ctx.i18n.t('notifications.unread', { count }) } : undefined
}

/** What every signed-in page needs around its content. */
export function pageShell(ctx: HttpContext) {
  const { auth, i18n } = ctx
  const url = router.urlBuilder
  return {
    ...instanceBrand(),
    homeUrl: inView(ctx, url.urlFor('home')),
    homeLabel: i18n.t('auth.home'),
    myListsUrl: inView(ctx, url.urlFor('my_lists.index')),
    myListsLabel: i18n.t('lists.mine'),
    giftsUrl: inView(ctx, url.urlFor('gifts.index')),
    giftsLabel: i18n.t('gifts.title'),
    meUrl: inView(ctx, url.urlFor('me.show')),
    meLabel: i18n.t('auth.me'),
    notificationsUrl: inView(ctx, url.urlFor('notifications.index')),
    notificationsLabel: i18n.t('notifications.title'),
    unread: () => unread(ctx),
    navigationLabel: i18n.t('auth.navigation'),
    skipLabel: i18n.t('auth.skip'),
    ...(auth.user!.isAdmin ? { adminNavigation: adminNavigation(ctx) } : {}),
  }
}
