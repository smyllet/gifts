import { execFileSync } from 'node:child_process'
import type { HttpContext } from '@adonisjs/core/http'
import AdminRecover from '../../../commands/admin_recover.js'
import MeController from '#controllers/me_controller'
import MeDevicesController from '#controllers/me_devices_controller'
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
    assert.isObject(link)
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
    const signedInCookies = sessionCookies(signedIn)
    const homePage = await client.get('/').cookies(signedInCookies)
    const device = await postWithSession(client, '/me/devices', {
      ...signedInCookies,
      ...sessionCookies(homePage),
    })
    device.assertStatus(200)
    const devicePath = `/device/${device.body().code}`
    const usable = await client.get(devicePath)
    usable.assertStatus(200)
    const path = recoveryPath(invited.id)
    const cookies = sessionCookies(await client.get(path))
    const endpoint = path.replace('/recovery/', '/link/recovery/')
    const recovery = await requestOptions(client, endpoint, cookies)
    recovery.assertStatus(200)
    assert.equal(recovery.body().user.id, options.body().user.id)
    const nextKey = registration(recovery.body().challenge)
    const accepted = await postWithSession(client, endpoint, cookies, nextKey)
    accepted.assertStatus(200)
    const revoked = await client.get(devicePath)
    revoked.assertStatus(404)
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
    const issued = await postWithSession(client, '/me/devices', otherSession)
    issued.assertStatus(200)
    const outcomes = await Promise.all([remove(cookies, 'key-a'), remove(cookies, 'key-b')])
    assert.deepEqual(outcomes.map((item) => item.status()).sort(), [200, 409])
    assert.lengthOf(await db.from('passkeys').where('account_id', account.id), 1)
    const revoked = await client.get(`/device/${issued.body().code}`)
    revoked.assertStatus(404)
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

test('AUTH-13 a code typed in the form counts once and keeps its message once refused', async ({
  assert,
  client,
}) => {
  const { default: limiter } = await import('@adonisjs/limiter/services/main')
  await limiter.clear(['memory'])
  const visit = () =>
    client
      .get('/device')
      .qs({ code: 'abcde fghjk' })
      .header('Accept', 'text/html, application/xhtml+xml')
      .header('X-Inertia', 'true')
      .header('X-Inertia-Version', '1')
  for (let attempt = 0; attempt < 20; attempt++) {
    const refused = await visit()
    refused.assertStatus(404)
    refused.assertHeader('x-inertia', 'true')
    refused.assertHeader('referrer-policy', 'no-referrer')
    refused.assertBodyContains({
      component: 'auth/link_refused',
      url: '/device/ABCDEFGHJK',
      props: { title: 'Ce lien n’est plus valable' },
    })
  }
  const limited = await visit()
  limited.assertStatus(429)
  assert.deepEqual(limited.body(), { message: 'Trop de tentatives. Réessaie dans un instant.' })
  await limiter.clear(['memory'])
})

test('A code typed before an update leads to its own page, never to the address of the form', async ({
  assert,
  client,
}) => {
  const { default: limiter } = await import('@adonisjs/limiter/services/main')
  await limiter.clear(['memory'])
  const visit = (path: string, code?: string) =>
    client
      .get(path)
      .qs(code === undefined ? {} : { code })
      .redirects(0)
      .header('Accept', 'text/html, application/xhtml+xml')
      .header('X-Inertia', 'true')
      .header('X-Inertia-Version', 'before')
  // More than the limit: this answer looks no code up.
  for (let attempt = 0; attempt < 21; attempt++) {
    const outdated = await visit('/device', 'abcde fghjk')
    outdated.assertStatus(409)
    outdated.assertHeader('x-inertia-location', '/device/ABCDEFGHJK')
    assert.isUndefined(outdated.header('location'))
  }
  const page = await visit('/device')
  page.assertStatus(409)
  page.assertHeader('x-inertia-location', '/device')
})

test('Device links record the connected Person as creator on every issuance', async ({
  assert,
  client,
}) => {
  const cookies = await deviceSession(client, demoPeople[1])
  for (const creator of [null, demoPeople[0].id]) {
    const response = await postWithSession(client, '/me/devices', cookies, {
      person: demoPeople[0].id,
    })
    response.assertStatus(200)
    const link = await db
      .from('one_time_links')
      .where({ kind: 'device', person_id: demoPeople[1].id })
      .firstOrFail()
    assert.equal(link.created_by_id, demoPeople[1].id)
    await db.from('one_time_links').where('id', link.id).update({ created_by_id: creator })
  }
})

test('Closing other sessions revokes the outstanding device link', async ({ client }) => {
  const cookies = await deviceSession(client)
  const issued = await postWithSession(client, '/me/devices', cookies)
  issued.assertStatus(200)
  const closed = await withSessionCookies(client.delete('/me/sessions'), cookies).header(
    'X-CSRF-TOKEN',
    cookies['XSRF-TOKEN']
  )
  closed.assertStatus(200)
  const link = await client.get(`/device/${issued.body().code}`)
  link.assertStatus(404)
})

test('Already-revoked session snapshots cannot write device or session state', async ({
  assert,
  client,
}) => {
  await deviceSession(client)
  const account = await db.from('accounts').where('person_id', demoPeople[0].id).firstOrFail()
  await db.from('sessions').where('user_id', account.id).delete()
  const cookies = await deviceSession(client)
  const expired = await db.from('sessions').where('user_id', account.id).firstOrFail()
  await db.from('sessions').where('id', expired.id).delete()
  await deviceSession(client)
  await db.from('passkeys').where('account_id', account.id).delete()
  await db.table('passkeys').insert(
    ['a', 'b'].map((id) => ({
      id: `snapshot-${id}`,
      account_id: account.id,
      credential_id: `snapshot-${id}`,
      label: 'Original',
      public_key: Buffer.from([1]),
      counter: 0,
      transports: '[]',
    }))
  )
  const ctx = {
    auth: { user: { id: account.id, personId: demoPeople[0].id } },
    session: { sessionId: expired.id },
    params: { id: 'snapshot-a' },
    request: { body: () => ({ name: 'Renamed' }) },
    i18n: { t: (key: string) => key, createMessagesProvider: () => undefined },
    response: { unauthorized: () => 401 },
  } as unknown as HttpContext
  const devices = new MeDevicesController()
  assert.equal(await devices.store(ctx), 401)
  assert.equal(await devices.update(ctx), 401)
  assert.equal(await devices.destroy(ctx), 401)
  assert.equal(await new MeController().destroyOtherSessions(ctx), 401)
  assert.lengthOf(await db.from('sessions').where('user_id', account.id), 1)
  assert.deepEqual(await db.from('passkeys').where('account_id', account.id).select('label'), [
    { label: 'Original' },
    { label: 'Original' },
  ])
  const me = await client.get('/me').cookies(cookies).redirects(0)
  me.assertHeader('location', '/login')
})

test('Device names reject invisible and control text and preserve visible Unicode names', async ({
  assert,
  client,
}) => {
  const cookies = await deviceSession(client)
  const account = await db.from('accounts').where('person_id', demoPeople[0].id).firstOrFail()
  await db.table('passkeys').insert({
    id: 'unicode-name',
    credential_id: 'unicode-name',
    account_id: account.id,
    label: 'Original',
    public_key: Buffer.from([1]),
    counter: 0,
    transports: '[]',
  })
  const rename = (name: string) =>
    withSessionCookies(client.put('/me/devices/unicode-name'), cookies)
      .header('X-CSRF-TOKEN', cookies['XSRF-TOKEN'])
      .accept('json')
      .json({ name })
  for (const name of ['\u2800', '\u200b', '\u0000', 'A\u202eB', 'A\nB', '\u200d\ufe0f']) {
    const invalid = await rename(name)
    invalid.assertStatus(422)
  }
  for (const name of ['E\u0301cran 👩🏽‍💻', 'גַּל', 'فارسی‌زبان']) {
    const renamed = await rename(name)
    renamed.assertStatus(200)
    const key = await db.from('passkeys').where('id', 'unicode-name').firstOrFail()
    assert.equal(key.label, name.normalize('NFC'))
  }
})

test('Existing Account links give an enrollment error for invalid and duplicate registrations', async ({
  client,
}) => {
  const owner = await deviceSession(client)
  const issued = await postWithSession(client, '/me/devices', owner)
  issued.assertStatus(200)
  for (const page of [`/device/${issued.body().code}`, recoveryPath(demoPeople[0].id)]) {
    const cookies = sessionCookies(await client.get(page))
    const endpoint = `/link${page}`
    const invalid = await postWithSession(client, endpoint, cookies)
    invalid.assertStatus(400)
    invalid.assertTextIncludes('Impossible d’enregistrer cet appareil.')
    const options = await requestOptions(client, endpoint, cookies)
    options.assertStatus(200)
    const duplicate = registration(options.body().challenge)
    const account = await db.from('accounts').where('person_id', demoPeople[0].id).firstOrFail()
    await db.table('passkeys').insert({
      id: duplicate.id,
      credential_id: duplicate.id,
      account_id: account.id,
      public_key: Buffer.from([1]),
      label: 'Existing',
      counter: 0,
      transports: '[]',
    })
    const rejected = await postWithSession(client, endpoint, cookies, duplicate)
    rejected.assertStatus(400)
    rejected.assertTextIncludes('Impossible d’enregistrer cet appareil.')
    const stillOpen = await client.get(page)
    stillOpen.assertStatus(200)
  }
})

test('Admin recovery escapes terminal controls in legacy names without rewriting them', async ({
  assert,
  client,
}) => {
  await demoSession(client)
  const name = 'Églantelle\u001b[31m\n\u202e'
  await db.from('people').where('id', demoPeople[0].id).update({ name })
  const command = await ace.create(AdminRecover, [])
  let label = ''
  command.prompt = Object.create(command.prompt, {
    choice: {
      value: async (_message: string, choices: { name: string; message: string }[]) => {
        label = choices.find((entry) => entry.name === demoPeople[0].id)!.message
        return 'missing'
      },
    },
  })
  await command.exec()
  assert.equal(label, `Églantelle�[31m�� (${demoPeople[0].id})`)
  const person = await db.from('people').where('id', demoPeople[0].id).firstOrFail()
  assert.equal(person.name, name)
})

test('A93 sends a revoked device session back to sign-in on a write', async ({ client }) => {
  const cookies = await deviceSession(client)
  await db.from('sessions').where('id', cookies['gifts-session']).delete()
  const expired = await postWithSession(client, '/me/devices', cookies)
  expired.assertStatus(302)
  expired.assertHeader('location', '/login')
})
