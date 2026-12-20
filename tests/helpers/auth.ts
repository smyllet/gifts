import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  randomUUIDv7,
  sign,
  type KeyObject,
} from 'node:crypto'
import type { ApiClient, ApiRequest, ApiResponse } from '@japa/api-client'
import { isoCBOR } from '@simplewebauthn/server/helpers'
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server'
import db from '@adonisjs/lucid/services/db'
import env from '#start/env'
import { createDemoLogin, demoPeople } from '#services/demo_account'
import { createInvitation } from '#services/one_time_link_service'

export async function makeInvitation(name = 'Azélune', grantsAdmin = false) {
  return db.transaction(async (trx) => {
    const id = randomUUIDv7()
    await trx.table('people').insert({ id, name, color: 'mint' })
    const token = await createInvitation(trx, id, grantsAdmin)
    return { id, token }
  })
}

export function sessionCookies(response: ApiResponse) {
  return Object.fromEntries(
    Object.entries(response.cookies()).map(([name, cookie]) => [name, cookie.value])
  )
}

export function withSessionCookies(request: ApiRequest, cookies: Record<string, string>) {
  for (const [name, value] of Object.entries(cookies)) {
    if (name === 'gifts-session') request.cookie(name, value)
    else request.encryptedCookie(name, value)
  }
  return request
}

export function postWithSession(
  client: ApiClient,
  path: string,
  cookies: Record<string, string>,
  body: object = {}
) {
  return withSessionCookies(client.post(path), cookies)
    .header('X-CSRF-TOKEN', cookies['XSRF-TOKEN'] ?? '')
    .accept('json')
    .redirects(0)
    .json(body)
}

/** Requests ceremony options and keeps the session cookies they return, like a browser. */
export async function requestOptions(
  client: ApiClient,
  path: string,
  cookies: Record<string, string>
) {
  const response = await postWithSession(client, `${path}/options`, cookies)
  Object.assign(cookies, sessionCookies(response))
  return response
}

/** Ages the challenge held in the session cookie past its server-side deadline. */
export function expireChallenge(cookies: Record<string, string>) {
  const session = cookies[cookies['gifts-session']] as unknown as {
    auth: { challenge: { expiresAt: number } }
  }
  session.auth.challenge.expiresAt = Date.now() - 1
}

export function registration(
  challenge: string,
  {
    origin = env.get('APP_URL'),
    rpID = new URL(env.get('APP_URL')).hostname,
    userVerified = true,
    publicKey = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).publicKey,
  } = {}
): RegistrationResponseJSON {
  const { x, y } = publicKey.export({ format: 'jwk' })
  const cose = isoCBOR.encode(
    new Map<number, number | Uint8Array>([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, Buffer.from(x!, 'base64url')],
      [-3, Buffer.from(y!, 'base64url')],
    ])
  )
  const id = randomBytes(32)
  const authData = Buffer.concat([
    createHash('sha256').update(rpID).digest(),
    Buffer.from([userVerified ? 0x45 : 0x41]),
    Buffer.alloc(20),
    Buffer.from([0, id.length]),
    id,
    cose,
  ])
  const attestation = isoCBOR.encode(
    new Map<string, string | Map<never, never> | Buffer>([
      ['fmt', 'none'],
      ['attStmt', new Map<never, never>()],
      ['authData', authData],
    ])
  )
  const clientData = JSON.stringify({ type: 'webauthn.create', challenge, origin })
  return {
    id: id.toString('base64url'),
    rawId: id.toString('base64url'),
    response: {
      attestationObject: Buffer.from(attestation).toString('base64url'),
      clientDataJSON: Buffer.from(clientData).toString('base64url'),
    },
    type: 'public-key',
    clientExtensionResults: {},
  }
}

export async function demoSession(client: ApiClient, person = demoPeople[0]) {
  await db.table('people').insert(person).onConflict('id').ignore()
  await db
    .table('accounts')
    .insert({
      id: randomUUIDv7(),
      person_id: person.id,
      webauthn_user_id: randomBytes(32).toString('base64url'),
      is_admin: person === demoPeople[0],
    })
    .onConflict('person_id')
    .ignore()
  const token = await createDemoLogin(person.name)
  return client.get(`/dev-login/${token}`).redirects(0)
}

export function authentication(
  challenge: string,
  credential: { id: string; userHandle: string; privateKey: KeyObject },
  {
    origin = env.get('APP_URL'),
    rpID = new URL(env.get('APP_URL')).hostname,
    userVerified = true,
  } = {}
): AuthenticationResponseJSON {
  const clientData = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin }))
  const authenticatorData = Buffer.concat([
    createHash('sha256').update(rpID).digest(),
    Buffer.from([userVerified ? 0x05 : 0x01]),
    Buffer.alloc(4),
  ])
  const signedData = Buffer.concat([
    authenticatorData,
    createHash('sha256').update(clientData).digest(),
  ])
  return {
    id: credential.id,
    rawId: credential.id,
    type: 'public-key',
    clientExtensionResults: {},
    response: {
      clientDataJSON: clientData.toString('base64url'),
      authenticatorData: authenticatorData.toString('base64url'),
      signature: sign('sha256', signedData, credential.privateKey).toString('base64url'),
      userHandle: credential.userHandle,
    },
  }
}
