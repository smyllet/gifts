import { Exception } from '@adonisjs/core/exceptions'
import db from '@adonisjs/lucid/services/db'
import type { HttpContext } from '@adonisjs/core/http'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import type Account from '#models/account'
import { openingPasskey } from '#services/session_store'
import { sendAccountMarker } from '#services/account_marker'
import { leaveNeutralView } from '#services/neutral_view'
import { returnPath } from '#services/return_path'

export async function openAccountSession(ctx: HttpContext, account: Account, credential?: string) {
  const destination = returnPath(ctx.session.get('auth.return'))
  ctx.session.clear()
  await ctx.auth.use('web').login(account)
  await ctx.session.tag(account.id)
  sendAccountMarker(ctx)
  // Whatever ended the former session, this one starts in the ordinary view.
  leaveNeutralView(ctx)
  if (credential) Reflect.set(ctx, openingPasskey, credential)
  return destination
}

export type AccountSession = { accountId: string; sessionId: string }

export async function accountSessionIsActive(
  trx: TransactionClientContract,
  { accountId, sessionId }: AccountSession
) {
  // Acquire the SQLite write lock before a read can establish a stale snapshot.
  await trx.rawQuery('UPDATE accounts SET id = id WHERE 0')
  return Boolean(
    await trx
      .from('sessions')
      .where({ id: sessionId, user_id: accountId })
      .where('expires_at', '>', new Date())
      .select('id')
      .first()
  )
}

export function accountTransaction<T>(
  { auth, session, i18n }: HttpContext,
  run: (
    trx: TransactionClientContract,
    account: { person_id: string; is_admin: number }
  ) => Promise<T>
) {
  const accountId = auth.user!.id
  return db.transaction(async (trx) => {
    if (!(await accountSessionIsActive(trx, { accountId, sessionId: session.sessionId }))) {
      throw new Exception(i18n.t('auth.sign_in_failed'), { status: 401 })
    }
    const account = await trx
      .query<{ person_id: string; is_admin: number }>()
      .from('accounts')
      .where({ id: accountId })
      .select('person_id', 'is_admin')
      .first()
    if (!account) throw new Exception(i18n.t('auth.sign_in_failed'), { status: 401 })
    return run(trx, account)
  })
}
