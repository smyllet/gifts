import type { HttpContext } from '@adonisjs/core/http'
import { adminTransaction } from '#services/admin_transaction'
import { adminRightsValidator } from '#validators/administration'

export default class AdminsController {
  async update(ctx: HttpContext) {
    const { id } = ctx.params
    if (id === ctx.auth.user!.personId)
      return ctx.response.forbidden({ message: ctx.i18n.t('admin.forbidden') })
    const { isAdmin } = await adminRightsValidator.validate(ctx.request.body(), {
      messagesProvider: ctx.i18n.createMessagesProvider('admin_validation'),
    })
    return adminTransaction(ctx, async (trx) => {
      const updated = await trx
        .from('accounts')
        .where('person_id', id)
        .update({ is_admin: isAdmin, updated_at: new Date().toISOString() })
      if (!updated) return ctx.response.notFound({ message: ctx.i18n.t('interface.not_found') })
      return { message: ctx.i18n.t('admin.done') }
    })
  }
}
