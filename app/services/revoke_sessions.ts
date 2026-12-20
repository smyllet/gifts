import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

export function revokeOtherSessions(
  trx: TransactionClientContract,
  accountId: string,
  sessionId: string
) {
  return trx.from('sessions').where('user_id', accountId).whereNot('id', sessionId).delete()
}
