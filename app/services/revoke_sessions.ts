import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

import type Account from '#models/account'
import { revokeDeviceLink } from '#services/one_time_link_service'

export async function revokeOtherSessions(
  trx: TransactionClientContract,
  account: Pick<Account, 'id' | 'personId'>,
  sessionId: string
) {
  await trx.from('sessions').where('user_id', account.id).whereNot('id', sessionId).delete()
  await revokeDeviceLink(trx, account.personId)
}
