import { Exception } from '@adonisjs/core/exceptions'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { accountSessionIsActive } from '#services/account_session'

export function adminTransaction<T>(
  { auth, session, i18n }: HttpContext,
  run: (trx: TransactionClientContract) => Promise<T>
) {
  const accountId = auth.user!.id
  return db.transaction(async (trx) => {
    if (!(await accountSessionIsActive(trx, { accountId, sessionId: session.sessionId }))) {
      throw new Exception(i18n.t('auth.sign_in_failed'), { status: 401 })
    }
    const admin = await trx.from('accounts').where({ id: accountId, is_admin: true }).first()
    if (!admin) throw new Exception(i18n.t('admin.forbidden'), { status: 403 })
    return run(trx)
  })
}
