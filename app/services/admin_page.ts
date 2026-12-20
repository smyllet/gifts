import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import { instanceBrand } from '#services/instance_brand'

export const adminUrl = router.urlBuilder

export function adminPage({ i18n }: HttpContext, title: string) {
  const labels = [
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
    'remove_person',
    'remove_person_help',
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
    adminLabel: i18n.t('admin.title'),
    peopleUrl: adminUrl.urlFor('admin/people.index'),
    groupsUrl: adminUrl.urlFor('admin/groups.index'),
    labels: Object.fromEntries(labels.map((label) => [label, i18n.t(`admin.${label}`)])) as Record<
      string,
      string
    >,
  }
}
