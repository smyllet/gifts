import { randomUUIDv7 } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import env from '#start/env'
import { SecrecyService } from '#secrecy/secrecy_service'
import { adminTransaction } from '#services/admin_transaction'
import { revokeOtherSessions } from '#services/revoke_sessions'
import {
  createPersonValidator,
  deletePersonValidator,
  appearanceValidator,
} from '#validators/administration'
import { managerChoices, managersFor } from '#services/managers'
import type { Avatar } from '../../../inertia/avatar_palette.js'
import { assignAvatar, avatarLabels } from '#services/person_appearance'
import { adminPage, adminUrl } from '#services/admin_page'

function personNameKey(name: string) {
  return name
    .normalize('NFD')
    .toLowerCase()
    .replace(/[\p{M}\p{White_Space}]/gu, '')
}

function personBadges(
  hasAccount: boolean,
  isAdmin: boolean,
  hasManager: boolean,
  pending: boolean
) {
  const badges: string[] = []
  if (isAdmin) badges.push('admin_badge')
  if (!hasAccount) {
    if (pending) badges.push('pending_invitation')
    if (!hasManager) badges.push('unmanaged')
    else if (!pending) badges.push('without_account')
  }
  return badges
}

export default class PeopleController {
  async index(ctx: HttpContext) {
    const people = await db
      .query<
        Avatar & {
          id: string
          name: string
          account_id: string | null
          is_admin: number | null
          has_manager: number
          pending_invitation: number
        }
      >()
      .from('people')
      .leftJoin('accounts', 'accounts.person_id', 'people.id')
      .select(
        'people.id',
        'people.name',
        'people.color',
        'people.shape',
        'accounts.id as account_id',
        'accounts.is_admin'
      )
      .select(
        db.raw(
          'exists (select 1 from managers where managed_person_id = people.id) as has_manager'
        ),
        db.raw(
          'exists (select 1 from one_time_links where person_id = people.id and kind = ? and expires_at > ?) as pending_invitation',
          ['invitation', Date.now()]
        )
      )
      .orderBy(['people.name', 'people.id'])
    const memberships = await db
      .query<{ person_id: string; name: string }>()
      .from('group_people')
      .join('groups', 'groups.id', 'group_people.group_id')
      .select('group_people.person_id', 'groups.name')
      .orderBy('groups.name')
    const groupsByPerson = Map.groupBy(memberships, (membership) => membership.person_id)
    const groups = await db
      .query<{ id: string; name: string }>()
      .from('groups')
      .select('id', 'name')
      .orderBy('name')
    return ctx.inertia.render('admin/people/index', {
      ...adminPage(ctx, ctx.i18n.t('admin.people')),
      createUrl: adminUrl.urlFor('admin/people.store'),
      people: people.map((person) => ({
        name: person.name,
        color: person.color,
        shape: person.shape,
        groups: groupsByPerson.get(person.id)?.map((group) => group.name) ?? [],
        badges: personBadges(
          Boolean(person.account_id),
          Boolean(person.is_admin),
          Boolean(person.has_manager),
          Boolean(person.pending_invitation)
        ),
        href: adminUrl.urlFor('admin/people.show', { id: person.id }),
      })),
      groups,
    })
  }

  async show(ctx: HttpContext) {
    const { id } = ctx.params
    const person = await db
      .query<Avatar & { name: string; account_id: string | null; is_admin: number | null }>()
      .from('people')
      .leftJoin('accounts', 'accounts.person_id', 'people.id')
      .where('people.id', id)
      .select(
        'people.name',
        'people.color',
        'people.shape',
        'accounts.id as account_id',
        'accounts.is_admin'
      )
      .firstOrFail()
    const groups = await db
      .query<{ id: string; name: string }>()
      .from('group_people')
      .join('groups', 'groups.id', 'group_people.group_id')
      .where('person_id', id)
      .select('groups.id', 'groups.name')
      .orderBy('groups.name')
    const kind = person.account_id ? 'recovery' : 'invitation'
    const pending = await db
      .query<{ expires_at: number }>()
      .from('one_time_links')
      .where({ person_id: id, kind })
      .where('expires_at', '>', Date.now())
      .select('expires_at')
      .first()
    const self = id === ctx.auth.user!.personId
    const managers = await managersFor(db.connection(), id)
    const groupChoices = await db
      .from('groups')
      .whereNotIn(
        'id',
        groups.map((group) => group.id)
      )
      .select('id', 'name')
      .orderBy(['name', 'id'])
    return ctx.inertia.render('admin/people/show', {
      person: { name: person.name, color: person.color, shape: person.shape },
      avatarLabels: avatarLabels(ctx),
      groupChoices,
      groupStoreUrl: adminUrl.urlFor('admin/person_groups.store', { id }),
      badges: personBadges(
        Boolean(person.account_id),
        Boolean(person.is_admin),
        managers.length > 0,
        Boolean(pending)
      ),
      managerWarning:
        !person.account_id && managers.length === 1
          ? ctx.i18n.t('managers.warning', { name: person.name })
          : null,
      managers: managers.map((manager) => ({
        ...manager,
        deleteUrl: adminUrl.urlFor('admin/managers.destroy', { id, managerId: manager.id }),
        action: ctx.i18n.t('managers.remove', { name: manager.name }),
      })),
      managerChoices: await managerChoices(id),
      managerStoreUrl: adminUrl.urlFor('admin/managers.store', { id }),
      managerLabels: Object.fromEntries(
        ['title', 'empty', 'no_choices', 'add', 'remove_help', 'admin_capabilities'].map((key) => [
          key,
          ctx.i18n.t(`managers.${key}`),
        ])
      ),
      ...adminPage(ctx, person.name),
      groups: groups.map((group) => ({
        name: group.name,
        href: adminUrl.urlFor('admin/groups.show', { id: group.id }),
      })),
      kind,
      pending: pending
        ? new Intl.DateTimeFormat('fr-FR', {
            dateStyle: 'medium',
            timeStyle: 'short',
            timeZone: env.get('APP_TIMEZONE'),
          }).format(pending.expires_at)
        : null,
      isAdmin: Boolean(person.is_admin),
      updateUrl: adminUrl.urlFor('admin/people.update', { id }),
      deleteUrl: self ? null : adminUrl.urlFor('admin/people.destroy', { id }),
      rightsUrl: !self && person.account_id ? adminUrl.urlFor('admin/admins.update', { id }) : null,
      linkUrl: adminUrl.urlFor('admin/links.store', { id }),
    })
  }

  async store(ctx: HttpContext) {
    const { name, groupIds, confirmed } = await createPersonValidator.validate(ctx.request.body(), {
      messagesProvider: ctx.i18n.createMessagesProvider('admin_validation'),
    })
    return adminTransaction(ctx, async (trx) => {
      if (groupIds.length) {
        const existing = await trx.from('groups').whereIn('id', groupIds).select('id')
        if (existing.length !== groupIds.length)
          return ctx.response.notFound({ message: ctx.i18n.t('interface.not_found') })
      }
      if (!confirmed) {
        const key = personNameKey(name)
        const people = await trx.from('people').select('id', 'name').orderBy(['name', 'id'])
        const similar = people.filter((person) => personNameKey(person.name) === key)
        if (similar.length) {
          const memberships = await trx
            .from('group_people')
            .join('groups', 'groups.id', 'group_people.group_id')
            .whereIn(
              'person_id',
              similar.map((person) => person.id)
            )
            .select('person_id', 'groups.name')
            .orderBy('groups.name')
          const matches = similar.map((person) => {
            const groups = memberships
              .filter((entry) => entry.person_id === person.id)
              .map((entry) => entry.name)
              .join(', ')
            return {
              id: person.id,
              href: adminUrl.urlFor('admin/people.show', { id: person.id }),
              message: ctx.i18n.t(groups ? 'admin.similar_in_groups' : 'admin.similar', {
                name: person.name,
                groups,
              }),
            }
          })
          return ctx.response.conflict({ matches })
        }
      }
      const id = randomUUIDv7()
      await trx.table('people').insert({ id, name, ...(await assignAvatar(trx, groupIds)) })
      if (groupIds.length)
        await trx
          .table('group_people')
          .multiInsert(groupIds.map((group_id) => ({ group_id, person_id: id })))
      return ctx.response.created({ href: adminUrl.urlFor('admin/people.show', { id }) })
    })
  }

  async update(ctx: HttpContext) {
    const appearance = await appearanceValidator.validate(ctx.request.body(), {
      messagesProvider: ctx.i18n.createMessagesProvider('admin_validation'),
    })
    return adminTransaction(ctx, async (trx) => {
      const updated = await trx
        .from('people')
        .where('id', ctx.params.id)
        .update({ ...appearance, updated_at: new Date().toISOString() })
      if (!updated) return ctx.response.notFound({ message: ctx.i18n.t('interface.not_found') })
      return { message: ctx.i18n.t('admin.done') }
    })
  }

  async destroy(ctx: HttpContext) {
    const { id } = ctx.params
    if (id === ctx.auth.user!.personId)
      return ctx.response.forbidden({ message: ctx.i18n.t('admin.forbidden') })
    const { name } = await deletePersonValidator.validate(ctx.request.body(), {
      messagesProvider: ctx.i18n.createMessagesProvider('admin_validation'),
    })
    return adminTransaction(ctx, async (trx) => {
      const person = await trx.from('people').where({ id }).select('name').firstOrFail()
      if (person.name !== name)
        return ctx.response.conflict({ message: ctx.i18n.t('admin.name_mismatch') })
      const account = await trx.from('accounts').where('person_id', id).select('id').first()
      if (account)
        await revokeOtherSessions(trx, { id: account.id, personId: id }, ctx.session.sessionId)
      await SecrecyService.withdrawPerson(trx, id, ctx.auth.user!.personId)
      await trx.from('people').where({ id }).delete()
      return { href: adminUrl.urlFor('admin/people.index'), message: ctx.i18n.t('admin.done') }
    })
  }
}
