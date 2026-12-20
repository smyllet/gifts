import { randomBytes } from 'node:crypto'
import db from '@adonisjs/lucid/services/db'
import env from '#start/env'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server'

const origin = env.get('APP_URL')
const rpID = new URL(origin).hostname
const lifetime = 5 * 60 * 1000

async function saveChallenge(
  sessionId: string,
  purpose: string,
  value: string,
  userHandle?: string
) {
  const challenge = {
    session_id: sessionId,
    purpose,
    value,
    user_handle: userHandle ?? null,
    expires_at: Date.now() + lifetime,
  }
  // Limit outstanding options independently of the attempt counters.
  const stored = await db.transaction(async (trx) => {
    await trx.from('login_challenges').where('expires_at', '<=', Date.now()).delete()
    return trx.rawQuery<{ value: string }[]>(
      `INSERT INTO login_challenges (session_id, purpose, value, user_handle, expires_at)
       SELECT ?, ?, ?, NULLIF(?, ''), ?
       WHERE EXISTS (
         SELECT 1 FROM login_challenges WHERE session_id = ? AND purpose = ?
       ) OR (SELECT COUNT(*) FROM login_challenges) < 10000
       ON CONFLICT (session_id, purpose) DO UPDATE SET
         value = excluded.value, user_handle = excluded.user_handle, expires_at = excluded.expires_at
       RETURNING value`,
      [
        sessionId,
        purpose,
        value,
        challenge.user_handle ?? '',
        challenge.expires_at,
        sessionId,
        purpose,
      ]
    )
  })
  return stored.length > 0
}

async function consumeChallenge(sessionId: string, purpose: string) {
  const [challenge] = await db.rawQuery<
    { value: string; user_handle: string | null; expires_at: number }[]
  >(
    'DELETE FROM login_challenges WHERE session_id = ? AND purpose = ? RETURNING value, user_handle, expires_at',
    [sessionId, purpose]
  )
  return challenge && challenge.expires_at > Date.now() ? challenge : null
}

export async function registrationOptions(
  sessionId: string,
  invitationId: string,
  personName: string
) {
  const userID = randomBytes(32)
  const options = await generateRegistrationOptions({
    rpID,
    rpName: env.get('APP_NAME', 'Gifts'),
    userID,
    userName: personName,
    attestationType: 'none',
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    timeout: lifetime,
  })
  const saved = await saveChallenge(
    sessionId,
    invitationId,
    options.challenge,
    userID.toString('base64url')
  )
  return saved ? options : null
}

export async function verifyRegistration(sessionId: string, invitationId: string, input: unknown) {
  const challenge = await consumeChallenge(sessionId, invitationId)
  if (!challenge?.user_handle) return null
  const response = input as RegistrationResponseJSON
  try {
    const { verified, registrationInfo } = await verifyRegistrationResponse({
      response,
      expectedChallenge: challenge.value,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    })
    if (!verified || !registrationInfo) return null
    return { credential: registrationInfo.credential, userHandle: challenge.user_handle }
  } catch {
    return null
  }
}

export async function authenticationOptions(sessionId: string) {
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: 'required',
    timeout: lifetime,
  })
  const saved = await saveChallenge(sessionId, 'login', options.challenge)
  return saved ? options : null
}

export async function verifyAuthentication(sessionId: string, input: unknown) {
  const challenge = await consumeChallenge(sessionId, 'login')
  const response = input as AuthenticationResponseJSON
  if (!challenge || typeof response?.id !== 'string') return null

  const passkey = await db
    .query<{
      id: string
      account_id: string
      public_key: Buffer
      counter: number
      transports: string
      webauthn_user_id: string
    }>()
    .from('passkeys')
    .join('accounts', 'accounts.id', 'passkeys.account_id')
    .where('passkeys.credential_id', response.id)
    .select('passkeys.*', 'accounts.webauthn_user_id')
    .first()
  if (!passkey || response.response?.userHandle !== passkey.webauthn_user_id) return null

  let verification
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge.value,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: response.id,
        publicKey: new Uint8Array(passkey.public_key),
        counter: passkey.counter,
        transports: JSON.parse(passkey.transports),
      },
    })
  } catch {
    return null
  }
  if (!verification.verified) return null

  const now = new Date().toISOString()
  const updated = await db
    .from('passkeys')
    .where({ id: passkey.id, counter: passkey.counter })
    .update({
      counter: verification.authenticationInfo.newCounter,
      last_used_at: now,
      updated_at: now,
    })
  return updated ? passkey.account_id : null
}
