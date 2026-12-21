import type { HttpContext } from '@adonisjs/core/http'
import { adminTransaction } from '#services/admin_transaction'
import { groupMembershipValidator, peopleMembershipValidator } from '#validators/administration'

export default class GroupPeopleController {
  async store(ctx: HttpContext) {
    const { personIds } = await peopleMembershipValidator.validate(ctx.request.body(), {
      messagesProvider: ctx.i18n.createMessagesProvider('admin_validation'),
    })
    const { id } = ctx.params
    return adminTransaction(ctx, async (trx) => {
      await trx.from('groups').where({ id }).select('id').firstOrFail()
      const people = await trx.from('people').whereIn('id', personIds).select('id')
      if (people.length !== personIds.length)
        return ctx.response.notFound({ message: ctx.i18n.t('interface.not_found') })
      await trx
        .table('group_people')
        .insert(personIds.map((person_id) => ({ group_id: id, person_id })))
        .onConflict(['group_id', 'person_id'])
        .ignore()
      return { message: ctx.i18n.t('admin.done') }
    })
  }

  async storeForPerson(ctx: HttpContext) {
    const { groupIds } = await groupMembershipValidator.validate(ctx.request.body(), {
      messagesProvider: ctx.i18n.createMessagesProvider('admin_validation'),
    })
    const personId = ctx.params.id
    return adminTransaction(ctx, async (trx) => {
      await trx.from('people').where('id', personId).select('id').firstOrFail()
      const groups = await trx.from('groups').whereIn('id', groupIds).select('id')
      if (groups.length !== groupIds.length)
        return ctx.response.notFound({ message: ctx.i18n.t('interface.not_found') })
      await trx
        .table('group_people')
        .insert(groupIds.map((group_id) => ({ group_id, person_id: personId })))
        .onConflict(['group_id', 'person_id'])
        .ignore()
      return { message: ctx.i18n.t('admin.done') }
    })
  }

  destroy(ctx: HttpContext) {
    const { id, personId } = ctx.params
    return adminTransaction(ctx, async (trx) => {
      const removed = await trx
        .from('group_people')
        .where({ group_id: id, person_id: personId })
        .delete()
      if (!removed) return ctx.response.notFound({ message: ctx.i18n.t('interface.not_found') })
      // Coming back later must not share these Lists again.
      await trx
        .from('list_groups')
        .where('group_id', id)
        .whereIn('list_id', trx.from('lists').where('person_id', personId).select('id'))
        .delete()
      return { message: ctx.i18n.t('admin.done') }
    })
  }
}
