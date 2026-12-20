import type { HttpContext } from '@adonisjs/core/http'
import { adminTransaction } from '#services/admin_transaction'
import { membershipValidator } from '#validators/administration'

export default class GroupPeopleController {
  async store(ctx: HttpContext) {
    const { personId } = await membershipValidator.validate(ctx.request.body(), {
      messagesProvider: ctx.i18n.createMessagesProvider('admin_validation'),
    })
    const { id } = ctx.params
    return adminTransaction(ctx, async (trx) => {
      await trx.from('groups').where({ id }).select('id').firstOrFail()
      await trx.from('people').where('id', personId).select('id').firstOrFail()
      await trx
        .table('group_people')
        .insert({ group_id: id, person_id: personId })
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
      return { message: ctx.i18n.t('admin.done') }
    })
  }
}
