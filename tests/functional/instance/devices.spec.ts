import { execFileSync } from 'node:child_process'
import { test } from '@japa/runner'
import ace from '@adonisjs/core/services/ace'
import db from '@adonisjs/lucid/services/db'
import { demoPeople } from '#services/demo_account'
import {
  demoSession,
  makeInvitation,
  postWithSession,
  registration,
  requestOptions,
  sessionCookies,
  withSessionCookies,
} from '../../helpers/auth.js'

function recoveryPath(personId: string) {
  const output = execFileSync(process.execPath, ['ace', 'admin:recover', `--person=${personId}`], {
    encoding: 'utf8',
  })
  return new URL(output.trim()).pathname
}

async function deviceSession(client: Parameters<typeof demoSession>[0], person = demoPeople[0]) {
  const session = sessionCookies(await demoSession(client, person))
  const page = await client.get('/').cookies(session)
  return { ...session, ...sessionCookies(page) }
}

test.group('Account devices', (group) => {
  group.each.setup(async () => {
    await db.from('people').delete()
    await db.from('sessions').delete()
  })

  test('INS-3 issues a usable recovery link only for an Admin', async ({ assert, client }) => {
    await demoSession(client)
    await demoSession(client, demoPeople[1])
    const unclaimed = await makeInvitation()
    const path = recoveryPath(demoPeople[0].id)
    const page = await client.get(path).accept('html')
    page.assertTextIncludes(demoPeople[0].name)
    const link = await db
      .from('one_time_links')
      .where({ kind: 'recovery', person_id: demoPeople[0].id })
      .first()
    assert.isDefined(link)
    for (const id of [demoPeople[1].id, unclaimed.id]) {
      const rejected = await ace.exec('admin:recover', [`--person=${id}`])
      assert.equal(rejected.exitCode, 1)
    }
  })

  test('AUTH-7 enforces each link lifetime on both sides of the deadline', async ({
    assert,
    client,
  }) => {
    const cookies = await deviceSession(client)
    const now = Date.now()
    const device = await postWithSession(client, '/me/devices', cookies)
    device.assertStatus(200)
    const recovery = recoveryPath(demoPeople[0].id)
    const invitation = await makeInvitation()
    for (const [kind, path, seconds] of [
      ['device', `/device/${device.body().code}`, 600],
      ['recovery', recovery, 86400],
      ['invitation', `/invitation/${invitation.token}`, 2592000],
    ] as const) {
      const link = await db.from('one_time_links').where('kind', kind).firstOrFail()
      assert.closeTo(link.expires_at, now + seconds * 1000, 1000)
      for (const offset of [-1000, 1000]) {
        const original = Date.now
        Date.now = () => link.expires_at + offset
        try {
          const response = await client.get(path).accept('html')
          response.assertStatus(offset < 0 ? 200 : 404)
        } finally {
          Date.now = original
        }
      }
    }
  })

  test('AUTH-8 replaces passkeys and sends the old session to login', async ({
    assert,
    client,
  }) => {
    const invited = await makeInvitation('Prunelle-Lune', true)
    const invitationPath = `/link/invitation/${invited.token}`
    const old = sessionCookies(await client.get(`/invitation/${invited.token}`))
    const options = await requestOptions(client, invitationPath, old)
    const previousKey = registration(options.body().challenge)
    const signedIn = await postWithSession(client, invitationPath, old, previousKey)
    signedIn.assertStatus(200)
    const path = recoveryPath(invited.id)
    const cookies = sessionCookies(await client.get(path))
    const endpoint = path.replace('/recovery/', '/link/recovery/')
    const recovery = await requestOptions(client, endpoint, cookies)
    recovery.assertStatus(200)
    assert.equal(recovery.body().user.id, options.body().user.id)
    const nextKey = registration(recovery.body().challenge)
    const accepted = await postWithSession(client, endpoint, cookies, nextKey)
    accepted.assertStatus(200)
    const keys = await db.from('passkeys').select('credential_id')
    assert.deepEqual(keys, [{ credential_id: nextKey.id }])
    const previous = await client.get('/').cookies(sessionCookies(signedIn)).redirects(0)
    previous.assertHeader('location', '/login')
    const home = await client.get('/').cookies(sessionCookies(accepted))
    home.assertTextIncludes('Prunelle-Lune')
  })

  test('AUTH-11 protects passkey ownership, revokes sessions and keeps one key under concurrent removals', async ({
    assert,
    client,
  }) => {
    const cookies = await deviceSession(client)
    const otherSession = await deviceSession(client)
    const member = await deviceSession(client, demoPeople[1])
    const account = await db.from('accounts').where('person_id', demoPeople[0].id).firstOrFail()
    const other = await db.from('accounts').where('person_id', demoPeople[1].id).firstOrFail()
    await db.table('passkeys').insert(
      [
        { id: 'key-a', account_id: account.id, credential_id: 'a', label: 'Alpha' },
        { id: 'key-b', account_id: account.id, credential_id: 'b', label: 'Bêta' },
        { id: 'key-c', account_id: other.id, credential_id: 'c', label: 'Privé-Canari' },
      ].map((key) => ({ ...key, public_key: Buffer.from([1]), counter: 0, transports: '[]' }))
    )
    const page = await client.get('/me').cookies(cookies)
    page.assertStatus(200)
    page.assertTextIncludes('Alpha')
    assert.notInclude(page.text(), 'Privé-Canari')
    const remove = (session: typeof cookies, id: string) =>
      withSessionCookies(client.delete(`/me/devices/${id}`), session)
        .header('X-CSRF-TOKEN', session['XSRF-TOKEN'])
        .accept('json')
        .redirects(0)
    const renameOther = await withSessionCookies(client.put('/me/devices/key-c'), cookies)
      .header('X-CSRF-TOKEN', cookies['XSRF-TOKEN'])
      .accept('json')
      .json({ name: 'Faux' })
    renameOther.assertStatus(404)
    const adminRemoval = await remove(cookies, 'key-c')
    adminRemoval.assertStatus(404)
    const memberRemoval = await remove(member, 'key-a')
    memberRemoval.assertStatus(404)
    const outcomes = await Promise.all([remove(cookies, 'key-a'), remove(cookies, 'key-b')])
    assert.deepEqual(outcomes.map((item) => item.status()).sort(), [200, 409])
    assert.lengthOf(await db.from('passkeys').where('account_id', account.id), 1)
    const previous = await client.get('/me').cookies(otherSession).redirects(0)
    previous.assertHeader('location', '/login')
  })
})

test('Device code validity checks share an IP quota for pages and registration options', async ({
  client,
}) => {
  const { default: limiter } = await import('@adonisjs/limiter/services/main')
  await limiter.clear(['memory'])
  const cookies = sessionCookies(await client.get('/device'))
  for (let attempt = 0; attempt < 10; attempt++) {
    const page = await client.get('/device/ABCDEFGHJK').accept('json')
    page.assertStatus(404)
    const options = await requestOptions(client, '/link/device/ABCDEFGHJK', cookies)
    options.assertStatus(404)
  }
  const rejected = await client.get('/device/ABCDEFGHJX').accept('html')
  rejected.assertStatus(429)
  rejected.assertTextIncludes('Trop de tentatives')
  const options = await requestOptions(client, '/link/device/ABCDEFGHJX', cookies)
  options.assertStatus(429)
  await limiter.clear(['memory'])
})
