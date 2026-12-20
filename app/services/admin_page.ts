import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import { instanceBrand } from '#services/instance_brand'

export const adminUrl = router.urlBuilder

export function adminNavigation({ i18n }: HttpContext) {
  return {
    label: i18n.t('admin.title'),
    subtitle: i18n.t('admin.subtitle'),
    people: { href: adminUrl.urlFor('admin/people.index'), label: i18n.t('admin.people') },
    groups: { href: adminUrl.urlFor('admin/groups.index'), label: i18n.t('admin.groups') },
  }
}

export function adminPage(ctx: HttpContext, title: string) {
  const { i18n } = ctx
  const labels = [
    'actions',
    'access',
    'has_account',
    'no_account',
    'replace_link',
    'people',
    'groups',
    'name',
    'create_person',
    'create_group',
    'create',
    'create_anyway',
    'rename',
    'save',
    'remove',
    'delete_person',
    'delete_group',
    'delete_group_help',
    'delete_person_help',
    'exact_name',
    'cancel',
    'close',
    'busy',
    'failure',
    'empty_people',
    'empty_groups',
    'unmanaged',
    'without_account',
    'add',
    'invite',
    'recover',
    'recover_help',
    'invitation',
    'recovery',
    'pending_invitation',
    'pending_recovery',
    'cancel_link',
    'cancel_link_help',
    'copy',
    'share',
    'copied',
    'make_admin',
    'remove_admin',
    'admin_badge',
    'add_person',
    'add_groups',
    'add_count',
    'edit_person',
    'done',
    'select_person',
  ] as const
  return {
    ...instanceBrand(),
    title,
    homeUrl: adminUrl.urlFor('home'),
    homeLabel: i18n.t('auth.home'),
    meUrl: adminUrl.urlFor('me.show'),
    meLabel: i18n.t('auth.me'),
    navigationLabel: i18n.t('auth.navigation'),
    skipLabel: i18n.t('auth.skip'),
    adminNavigation: adminNavigation(ctx),
    labels: Object.fromEntries(
      labels.map((label) => [
        label,
        i18n.t(`admin.${label}`, label === 'add_count' ? { count: '{count}' } : {}),
      ])
    ) as Record<string, string>,
  }
}
