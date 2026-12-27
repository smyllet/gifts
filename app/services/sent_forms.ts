import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

/** Longer than a browser keeps a form open after a lost answer. */
const lifetime = 7 * 24 * 60 * 60 * 1000

/**
 * Runs `create` once for each sending of a form, whose answer can be lost and which is then sent
 * again. `create` returns why it refuses, if it does: nothing is noted then, and the form can be
 * corrected. The rights are checked before, each time. Two sendings at once wait for each other: the
 * transaction of an Account starts with a write.
 */
export async function createOnce<Refusal>(
  trx: TransactionClientContract,
  accountId: string,
  sendId: string | undefined,
  create: () => Promise<Refusal>
) {
  if (!sendId) return create()
  const sending = { account_id: accountId, id: sendId.toLowerCase() }
  if (await trx.from('sent_forms').where(sending).first()) return
  const refusal = await create()
  if (!refusal)
    await trx.table('sent_forms').insert({ ...sending, expires_at: Date.now() + lifetime })
  return refusal
}
