import { randomBytes } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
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

type Session = HttpContext['session']
type Challenge = { purpose: string; value: string; userHandle?: string; expiresAt: number }

const sessionKey = 'auth.challenge'

// Anonymous sessions live in an encrypted cookie: asking for options stores nothing in SQLite.
function saveChallenge(session: Session, purpose: string, value: string, userHandle?: string) {
  const challenge: Challenge = { purpose, value, userHandle, expiresAt: Date.now() + lifetime }
  session.put(sessionKey, challenge)
}

async function consumeChallenge(session: Session, purpose: string) {
  const challenge: Challenge | undefined = session.get(sessionKey)
  if (challenge?.purpose !== purpose) return null
  session.forget(sessionKey)

  // A browser can send an old cookie again, so SQLite remembers used challenges until they expire.
  await db.from('used_challenges').where('expires_at', '<=', Date.now()).delete()
  const claimed = await db.rawQuery<{ value: string }[]>(
    'INSERT INTO used_challenges (value, expires_at) VALUES (?, ?) ON CONFLICT DO NOTHING RETURNING value',
    [challenge.value, challenge.expiresAt]
  )
  // Check the deadline last: a cleanup may have just forgotten this challenge.
  return claimed.length > 0 && challenge.expiresAt > Date.now() ? challenge : null
}

export async function registrationOptions(
  session: Session,
  linkId: string,
  personName: string,
  userHandle?: string | null,
  excludeCredentials: { id: string }[] = []
) {
  const userID = userHandle ? Buffer.from(userHandle, 'base64url') : randomBytes(32)
  const options = await generateRegistrationOptions({
    rpID,
    rpName: env.get('APP_NAME', 'Gifts'),
    userID,
    userName: personName,
    excludeCredentials,
    attestationType: 'none',
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    timeout: lifetime,
  })
  saveChallenge(session, linkId, options.challenge, userID.toString('base64url'))
  return options
}

export async function verifyRegistration(session: Session, linkId: string, input: unknown) {
  const challenge = await consumeChallenge(session, linkId)
  if (!challenge?.userHandle) return null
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
    return { credential: registrationInfo.credential, userHandle: challenge.userHandle }
  } catch {
    return null
  }
}

export async function authenticationOptions(session: Session) {
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: 'required',
    timeout: lifetime,
  })
  saveChallenge(session, 'login', options.challenge)
  return options
}

export async function verifyAuthentication(session: Session, input: unknown) {
  const challenge = await consumeChallenge(session, 'login')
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
  return updated ? { accountId: passkey.account_id, credential: response.id } : null
}
