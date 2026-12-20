import type { Avatar } from '../../inertia/avatar_palette.js'
import { createHash, randomBytes, randomInt, randomUUIDv7 } from 'node:crypto'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import type { WebAuthnCredential } from '@simplewebauthn/server'
import Account from '#models/account'
import { accountSessionIsActive, type AccountSession } from '#services/account_session'

const lifetimes = {
  invitation: 30 * 24 * 60 * 60 * 1000,
  recovery: 24 * 60 * 60 * 1000,
  device: 10 * 60 * 1000,
}

export type LinkKind = keyof typeof lifetimes
const deviceAlphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export function normalizeDeviceCode(value: string) {
  return value.replace(/\s/g, '').toUpperCase()
}

export function linkConflicts(link: { account_id: string | null }, activeAccount?: Account) {
  return activeAccount !== undefined && activeAccount.id !== link.account_id
}

export function tokenDigest(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export function createInvitation(
  trx: TransactionClientContract,
  personId: string,
  grantsAdmin: boolean
) {
  return createLink(trx, 'invitation', personId, grantsAdmin)
}

export async function createLink(
  trx: TransactionClientContract,
  kind: LinkKind,
  personId: string,
  grantsAdmin = false,
  createdById: string | null = null
) {
  const token =
    kind === 'device'
      ? Array.from({ length: 10 }, () => deviceAlphabet[randomInt(deviceAlphabet.length)]).join('')
      : randomBytes(32).toString('base64url')
  await trx
    .table('one_time_links')
    .insert({
      id: randomUUIDv7(),
      kind,
      person_id: personId,
      token_hash: tokenDigest(token),
      grants_admin: grantsAdmin,
      created_by_id: createdById,
      expires_at: Date.now() + lifetimes[kind],
    })
    .onConflict(['kind', 'person_id'])
    .merge(['id', 'token_hash', 'grants_admin', 'created_by_id', 'expires_at'])
  return token
}

export function findLink(kind: LinkKind, token: string) {
  return db
    .query<
      Avatar & {
        id: string
        name: string
        account_id: string | null
        webauthn_user_id: string | null
      }
    >()
    .from('one_time_links as link')
    .join('people as person', 'person.id', 'link.person_id')
    .leftJoin('accounts as account', 'account.person_id', 'person.id')
    .where('link.kind', kind)
    .where('link.token_hash', tokenDigest(kind === 'device' ? normalizeDeviceCode(token) : token))
    .where('link.expires_at', '>', Date.now())
    .whereRaw(kind === 'invitation' ? 'account.id IS NULL' : 'account.id IS NOT NULL')
    .select(
      'link.id',
      'person.name',
      'person.color',
      'person.shape',
      'account.id as account_id',
      'account.webauthn_user_id'
    )
    .first()
}

export function revokeDeviceLink(trx: TransactionClientContract, personId: string) {
  return trx.from('one_time_links').where({ person_id: personId, kind: 'device' }).delete()
}

class DuplicateCredential extends Error {}

export function acceptLink(
  kind: LinkKind,
  id: string,
  accountId: string | null,
  credential: WebAuthnCredential,
  userHandle: string,
  label: string,
  activeSession?: AccountSession
) {
  return db
    .transaction(async (trx) => {
      if (activeSession && !(await accountSessionIsActive(trx, activeSession)))
        return 'revoked' as const
      // Claim the link before reading or creating the account.
      const [link] = await trx.rawQuery<{ person_id: string; grants_admin: number }[]>(
        `DELETE FROM one_time_links
        WHERE id = ? AND kind = ? AND expires_at > ?
          AND COALESCE((SELECT id FROM accounts WHERE accounts.person_id = one_time_links.person_id), '') = ?
        RETURNING person_id, grants_admin`,
        [id, kind, Date.now(), accountId ?? '']
      )
      if (!link) return null

      const account = accountId
        ? await Account.findOrFail(accountId, { client: trx })
        : await Account.create(
            {
              id: randomUUIDv7(),
              personId: link.person_id,
              isAdmin: Boolean(link.grants_admin),
              webauthnUserId: userHandle,
            },
            { client: trx }
          )

      const keys = await trx.rawQuery<{ id: string }[]>(
        `INSERT INTO passkeys
           (id, account_id, credential_id, public_key, counter, transports, label, last_used_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (credential_id) DO NOTHING
         RETURNING id`,
        [
          randomUUIDv7(),
          account.id,
          credential.id,
          Buffer.from(credential.publicKey),
          credential.counter,
          JSON.stringify(credential.transports ?? []),
          label,
          new Date().toISOString(),
        ]
      )
      if (!keys.length) throw new DuplicateCredential()
      if (kind === 'recovery') {
        await trx
          .from('passkeys')
          .where('account_id', account.id)
          .whereNot('id', keys[0].id)
          .delete()
        await trx.from('sessions').where('user_id', account.id).delete()
        await revokeDeviceLink(trx, account.personId)
      }
      return account
    })
    .catch((error: unknown) => {
      if (error instanceof DuplicateCredential) return false as const
      throw error
    })
}
