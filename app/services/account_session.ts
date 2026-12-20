import type { HttpContext } from '@adonisjs/core/http'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import type Account from '#models/account'
import { openingPasskey } from '#services/session_store'
import { returnPath } from '#services/return_path'

export async function openAccountSession(ctx: HttpContext, account: Account, credential?: string) {
  const destination = returnPath(ctx.session.get('auth.return'))
  ctx.session.clear()
  await ctx.auth.use('web').login(account)
  await ctx.session.tag(account.id)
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
