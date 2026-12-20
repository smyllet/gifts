import { createHash, randomBytes, randomUUIDv7 } from 'node:crypto'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import type { WebAuthnCredential } from '@simplewebauthn/server'
import Account from '#models/account'

const invitationLifetime = 30 * 24 * 60 * 60 * 1000

export function tokenDigest(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export async function createInvitation(
  trx: TransactionClientContract,
  personId: string,
  grantsAdmin: boolean
) {
  const token = randomBytes(32).toString('base64url')
  await trx
    .table('one_time_links')
    .insert({
      id: randomUUIDv7(),
      kind: 'invitation',
      person_id: personId,
      token_hash: tokenDigest(token),
      grants_admin: grantsAdmin,
      expires_at: Date.now() + invitationLifetime,
    })
    .onConflict(['kind', 'person_id'])
    .merge(['id', 'token_hash', 'grants_admin', 'expires_at'])
  return token
}

export function findInvitation(token: string) {
  return db
    .query<{ id: string; person_id: string; name: string }>()
    .from('one_time_links as link')
    .join('people as person', 'person.id', 'link.person_id')
    .where('link.kind', 'invitation')
    .where('link.token_hash', tokenDigest(token))
    .where('link.expires_at', '>', Date.now())
    .whereNotExists(db.from('accounts').whereColumn('accounts.person_id', 'person.id'))
    .select('link.id', 'link.person_id', 'person.name')
    .first()
}

export function acceptInvitation(
  id: string,
  credential: WebAuthnCredential,
  userHandle: string,
  label: string
) {
  return db.transaction(async (trx) => {
    // Deleting first acquires SQLite's write lock before reading or creating the account.
    const [link] = await trx.rawQuery<{ person_id: string; grants_admin: number }[]>(
      `DELETE FROM one_time_links
        WHERE id = ? AND kind = 'invitation' AND expires_at > ?
          AND NOT EXISTS (SELECT 1 FROM accounts WHERE accounts.person_id = one_time_links.person_id)
        RETURNING person_id, grants_admin`,
      [id, Date.now()]
    )
    if (!link) return null

    const account = await Account.create(
      {
        id: randomUUIDv7(),
        personId: link.person_id,
        isAdmin: Boolean(link.grants_admin),
        webauthnUserId: userHandle,
      },
      { client: trx }
    )

    await trx.table('passkeys').insert({
      id: randomUUIDv7(),
      account_id: account.id,
      credential_id: credential.id,
      public_key: Buffer.from(credential.publicKey),
      counter: credential.counter,
      transports: JSON.stringify(credential.transports ?? []),
      label,
      last_used_at: new Date().toISOString(),
    })
    return account
  })
}
