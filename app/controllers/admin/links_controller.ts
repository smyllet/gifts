import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import env from '#start/env'
import { adminTransaction } from '#services/admin_transaction'
import { createLink } from '#services/one_time_link_service'
import { issueLinkValidator } from '#validators/administration'

export default class LinksController {
  async store(ctx: HttpContext) {
    const { id } = ctx.params
    const { kind } = await issueLinkValidator.validate(ctx.request.body(), {
      messagesProvider: ctx.i18n.createMessagesProvider('admin_validation'),
    })
    const token = await adminTransaction(ctx, async (trx) => {
      await trx.from('people').where({ id }).select('id').firstOrFail()
      const account = await trx.from('accounts').where('person_id', id).select('id').first()
      if ((kind === 'recovery') !== Boolean(account)) return null
      return createLink(trx, kind, id, false, ctx.auth.user!.personId)
    })
    if (!token) return ctx.response.conflict({ message: ctx.i18n.t('admin.wrong_link_kind') })
    const path = router.urlBuilder.urlFor(
      kind === 'invitation' ? 'invitations.show' : 'recoveries.show',
      { token }
    )
    return ctx.response.created({ link: new URL(path, env.get('APP_URL')).href })
  }

  destroy(ctx: HttpContext) {
    const { id } = ctx.params
    return adminTransaction(ctx, async (trx) => {
      await trx.from('people').where({ id }).select('id').firstOrFail()
      await trx
        .from('one_time_links')
        .where('person_id', id)
        .whereIn('kind', ['invitation', 'recovery'])
        .delete()
      return { message: ctx.i18n.t('admin.done') }
    })
  }
}
