import { Exception } from '@adonisjs/core/exceptions'
import type { HttpContext } from '@adonisjs/core/http'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { accountTransaction } from '#services/account_session'

export function adminTransaction<T>(
  ctx: HttpContext,
  run: (trx: TransactionClientContract) => Promise<T>
) {
  return accountTransaction(ctx, (trx, account) => {
    if (!account.is_admin) throw new Exception(ctx.i18n.t('admin.forbidden'), { status: 403 })
    return run(trx)
  })
}
