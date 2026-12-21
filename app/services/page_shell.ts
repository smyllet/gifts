import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import { instanceBrand } from '#services/instance_brand'

export function adminNavigation({ i18n }: HttpContext) {
  const url = router.urlBuilder
  return {
    label: i18n.t('admin.title'),
    subtitle: i18n.t('admin.subtitle'),
    people: { href: url.urlFor('admin/people.index'), label: i18n.t('admin.people') },
    groups: { href: url.urlFor('admin/groups.index'), label: i18n.t('admin.groups') },
  }
}

/** What every signed-in page needs around its content. */
export function pageShell(ctx: HttpContext) {
  const { auth, i18n } = ctx
  const url = router.urlBuilder
  return {
    ...instanceBrand(),
    homeUrl: url.urlFor('home'),
    homeLabel: i18n.t('auth.home'),
    myListsUrl: url.urlFor('my_lists.index'),
    myListsLabel: i18n.t('lists.mine'),
    meUrl: url.urlFor('me.show'),
    meLabel: i18n.t('auth.me'),
    navigationLabel: i18n.t('auth.navigation'),
    skipLabel: i18n.t('auth.skip'),
    ...(auth.user!.isAdmin ? { adminNavigation: adminNavigation(ctx) } : {}),
  }
}
