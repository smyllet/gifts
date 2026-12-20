import { randomUUIDv7 } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { adminTransaction } from '#services/admin_transaction'
import { renameValidator } from '#validators/administration'
import type { Avatar } from '../../../inertia/avatar_palette.js'
import { adminPage, adminUrl } from '#services/admin_page'

export default class GroupsController {
  async index(ctx: HttpContext) {
    const groups = await db
      .query<{ id: string; name: string }>()
      .from('groups')
      .select('id', 'name')
      .orderBy(['name', 'id'])
    const memberships = await db
      .query<Avatar & { id: string; name: string; group_id: string }>()
      .from('group_people')
      .join('people', 'people.id', 'group_people.person_id')
      .select('people.id', 'people.name', 'people.color', 'people.shape', 'group_people.group_id')
      .orderBy(['people.name', 'people.id'])
    const byGroup = Map.groupBy(memberships, (membership) => membership.group_id)
    return ctx.inertia.render('admin/groups/index', {
      ...adminPage(ctx, ctx.i18n.t('admin.groups')),
      createUrl: adminUrl.urlFor('admin/groups.store'),
      groups: groups.map(({ id, name }) => ({
        name,
        members: (byGroup.get(id) ?? []).map(
          ({ id: personId, name: personName, color, shape }) => ({
            id: personId,
            name: personName,
            color,
            shape,
          })
        ),
        href: adminUrl.urlFor('admin/groups.show', { id }),
      })),
    })
  }

  async show(ctx: HttpContext) {
    const { id } = ctx.params
    const group = await db
      .query<{ name: string }>()
      .from('groups')
      .where({ id })
      .select('name')
      .firstOrFail()
    const people = await db
      .query<Avatar & { id: string; name: string; group_id: string | null }>()
      .from('people')
      .leftJoin('group_people', (join) => {
        join.on('group_people.person_id', 'people.id').andOnVal('group_people.group_id', id)
      })
      .select('people.id', 'people.name', 'people.color', 'people.shape', 'group_people.group_id')
      .orderBy(['people.name', 'people.id'])
    return ctx.inertia.render('admin/groups/show', {
      ...adminPage(ctx, group.name),
      members: people
        .filter((person) => person.group_id !== null)
        .map((person) => ({
          name: person.name,
          color: person.color,
          shape: person.shape,
          removeLabel: ctx.i18n.t('admin.remove_person', { name: person.name }),
          removeHelp: ctx.i18n.t('admin.remove_person_help', { name: person.name }),
          href: adminUrl.urlFor('admin/people.show', { id: person.id }),
          removeUrl: adminUrl.urlFor('admin/group_people.destroy', { id, personId: person.id }),
        })),
      candidates: people
        .filter((person) => person.group_id === null)
        .map(({ id: personId, name, color, shape }) => ({ id: personId, name, color, shape })),
      addUrl: adminUrl.urlFor('admin/group_people.store', { id }),
      updateUrl: adminUrl.urlFor('admin/groups.update', { id }),
      deleteUrl: adminUrl.urlFor('admin/groups.destroy', { id }),
    })
  }

  async store(ctx: HttpContext) {
    const { name } = await renameValidator.validate(ctx.request.body(), {
      messagesProvider: ctx.i18n.createMessagesProvider('admin_validation'),
    })
    return adminTransaction(ctx, async (trx) => {
      const id = randomUUIDv7()
      const nameKey = name.toLowerCase().normalize('NFC')
      const exists = await trx.from('groups').where('name_key', nameKey).select('id').first()
      if (exists) return ctx.response.conflict({ message: ctx.i18n.t('admin.group_exists') })
      await trx.table('groups').insert({ id, name, name_key: nameKey })
      return ctx.response.created({ href: adminUrl.urlFor('admin/groups.show', { id }) })
    })
  }

  async update(ctx: HttpContext) {
    const { name } = await renameValidator.validate(ctx.request.body(), {
      messagesProvider: ctx.i18n.createMessagesProvider('admin_validation'),
    })
    const { id } = ctx.params
    return adminTransaction(ctx, async (trx) => {
      await trx.from('groups').where({ id }).select('id').firstOrFail()
      const nameKey = name.toLowerCase().normalize('NFC')
      const exists = await trx.from('groups').where('name_key', nameKey).whereNot('id', id).first()
      if (exists) return ctx.response.conflict({ message: ctx.i18n.t('admin.group_exists') })
      await trx
        .from('groups')
        .where({ id })
        .update({ name, name_key: nameKey, updated_at: new Date().toISOString() })
      return { message: ctx.i18n.t('admin.done') }
    })
  }

  destroy(ctx: HttpContext) {
    return adminTransaction(ctx, async (trx) => {
      const removed = await trx.from('groups').where('id', ctx.params.id).delete()
      if (!removed) return ctx.response.notFound({ message: ctx.i18n.t('interface.not_found') })
      return { href: adminUrl.urlFor('admin/groups.index'), message: ctx.i18n.t('admin.done') }
    })
  }
}
