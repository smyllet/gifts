import type { HttpContext } from '@adonisjs/core/http'
import { accountTransaction } from '#services/account_session'
import { adminTransaction } from '#services/admin_transaction'
import { appointManager, removeManager } from '#services/managers'
import { membershipValidator } from '#validators/administration'

function managerResult(ctx: HttpContext, result: Awaited<ReturnType<typeof appointManager>>) {
  if (result === 'not_found')
    return ctx.response.notFound({ message: ctx.i18n.t('interface.not_found') })
  if (result !== 'added')
    return ctx.response.conflict({ message: ctx.i18n.t(`managers.${result}`) })
  return { message: ctx.i18n.t('managers.added') }
}

function removalResult(ctx: HttpContext, removed: boolean) {
  if (!removed) return ctx.response.notFound({ message: ctx.i18n.t('interface.not_found') })
  return { message: ctx.i18n.t('managers.removed') }
}

function candidate(ctx: HttpContext) {
  return membershipValidator.validate(ctx.request.body(), {
    messagesProvider: ctx.i18n.createMessagesProvider('admin_validation'),
  })
}

export default class ManagersController {
  async adminStore(ctx: HttpContext) {
    const { personId } = await candidate(ctx)
    const result = await adminTransaction(ctx, (trx) =>
      appointManager(trx, ctx.params.id, personId, false)
    )
    return managerResult(ctx, result)
  }

  async adminDestroy(ctx: HttpContext) {
    const removed = await adminTransaction(ctx, (trx) =>
      removeManager(trx, ctx.params.id, ctx.params.managerId)
    )
    return removalResult(ctx, removed)
  }

  async store(ctx: HttpContext) {
    const { personId } = await candidate(ctx)
    const result = await accountTransaction(ctx, (trx, account) =>
      appointManager(trx, account.person_id, personId, true)
    )
    return managerResult(ctx, result)
  }

  async destroy(ctx: HttpContext) {
    const removed = await accountTransaction(ctx, (trx, account) =>
      removeManager(trx, account.person_id, ctx.params.managerId)
    )
    return removalResult(ctx, removed)
  }

  async resign(ctx: HttpContext) {
    const removed = await accountTransaction(ctx, (trx, account) =>
      removeManager(trx, ctx.params.personId, account.person_id)
    )
    return removalResult(ctx, removed)
  }
}
