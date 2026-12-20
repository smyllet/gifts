import { execFileSync } from 'node:child_process'
import { createHash, generateKeyPairSync } from 'node:crypto'
import { test } from '@japa/runner'
import env from '#start/env'
import Account from '#models/account'
import db from '@adonisjs/lucid/services/db'
import ace from '@adonisjs/core/services/ace'
import limiter from '@adonisjs/limiter/services/main'
import { demoPeople } from '#services/demo_account'
import { createInvitation } from '#services/one_time_link_service'
import {
  authentication,
  demoSession,
  expireChallenge,
  makeInvitation,
  postWithSession,
  registration,
  requestOptions,
  sessionCookies,
  withSessionCookies,
} from '../../helpers/auth.js'

function adminInvite(...args: string[]) {
  return execFileSync(process.execPath, ['ace', 'admin:invite', ...args], {
    encoding: 'utf8',
  }).trim()
}

async function storedRows() {
  const tables = await db.from('sqlite_master').where('type', 'table').orderBy('name')
  return Promise.all(
    tables.map(async ({ name }) => {
      const count = await db.from(name).count('* as total').first()
      return [name, count?.total]
    })
  )
}

test.group('Authentication', (group) => {
  group.each.setup(() => limiter.clear(['memory']))

  test('INS-1 bootstraps the Admin through an Invitation created by the CLI', async ({
    assert,
    client,
  }) => {
    assert.lengthOf(await db.from('accounts'), 0)
    const { pathname, origin } = new URL(adminInvite('Nivéline'))
    assert.equal(origin, env.get('APP_URL'))
    const token = pathname.split('/').at(-1)!
    const person = await db.from('people').where('name', 'Nivéline').firstOrFail()
    assert.isNull(await db.from('accounts').where('person_id', person.id).first())
    const page = await client.get(pathname)
    page.assertTextIncludes('Bonjour Nivéline')
    const cookies = sessionCookies(page)
    const options = await requestOptions(client, `/link/invitation/${token}`, cookies)
    options.assertStatus(200)
    assert.equal(options.body().authenticatorSelection.residentKey, 'required')
    assert.equal(options.body().authenticatorSelection.userVerification, 'required')
    assert.equal(options.body().attestation, 'none')

    const accepted = await postWithSession(
      client,
      `/link/invitation/${token}`,
      cookies,
      registration(options.body().challenge)
    )
    accepted.assertStatus(200)
    const account = await db.from('accounts').where('person_id', person.id).firstOrFail()
    assert.equal(account.is_admin, 1)
    const model = await Account.findOrFail(account.id)
    assert.isTrue(model.isAdmin)
    const passkeys = await db.from('passkeys').where('account_id', account.id)
    assert.lengthOf(passkeys, 1)
    const home = await client.get('/').cookies(sessionCookies(accepted))
    home.assertTextIncludes('Bonjour Nivéline')
    const old = await client.get('/').redirects(0).cookies(cookies)
    old.assertStatus(302)
  })

  test('INS-2 rejects a missing, blank or oversized name without writing an Invitation', async ({
    assert,
  }) => {
    const people = await db.from('people').count('* as total').first()
    const links = await db.from('one_time_links').count('* as total').first()
    for (const args of [[], ['   '], ['é'.repeat(61)]]) {
      const result = await ace.exec('admin:invite', args)
      assert.equal(result.exitCode, 1)
    }
    assert.deepEqual(await db.from('people').count('* as total').first(), people)
    assert.deepEqual(await db.from('one_time_links').count('* as total').first(), links)
  })

  test('R8 validates an otherwise nonempty CLI name with a forbidden control', async ({
    assert,
  }) => {
    const people = await db.from('people').count('* as total').first()
    const result = await ace.exec('admin:invite', ['Azé\u202elune'])
    assert.equal(result.exitCode, 1)
    assert.deepEqual(await db.from('people').count('* as total').first(), people)
  })

  test('INS-4 sends a guest to login and refuses registration without a link', async ({
    client,
  }) => {
    const home = await client.get('/').redirects(0)
    home.assertStatus(302)
    home.assertHeader('location', '/login')
    const login = await client.get('/login').accept('html')
    login.assertStatus(200)
    login.assertTextIncludes('Se connecter')
    const registrationPage = await client.get('/register').accept('json')
    registrationPage.assertStatus(404)
    const denied = await postWithSession(
      client,
      '/link/invitation/unknown/options',
      sessionCookies(login)
    )
    denied.assertStatus(404)
  })

  test('AUTH-3 refuses invalid ceremonies and consumes the challenge on failure', async ({
    client,
    assert,
  }) => {
    const { token, id } = await makeInvitation()
    const path = `/link/invitation/${token}`
    const cookies = sessionCookies(await client.get('/login'))
    const other = sessionCookies(await client.get('/login'))

    for (const problem of ['wrong-session', 'expired', 'origin', 'rp-id', 'wrong-challenge']) {
      const options = await requestOptions(client, path, cookies)
      options.assertStatus(200)
      const challenge = options.body().challenge
      if (problem === 'expired') expireChallenge(cookies)
      const response = registration(problem === 'wrong-challenge' ? 'wrong-challenge' : challenge, {
        origin: problem === 'origin' ? 'https://other.example' : undefined,
        rpID: problem === 'rp-id' ? 'other.example' : undefined,
      })
      const rejected = await postWithSession(
        client,
        path,
        problem === 'wrong-session' ? other : cookies,
        response
      )
      rejected.assertStatus(400)
      assert.isNull(await db.from('accounts').where('person_id', id).first())

      if (problem !== 'wrong-session') {
        const retry = await postWithSession(client, path, cookies, registration(challenge))
        retry.assertStatus(400)
      }
    }

    const options = await requestOptions(client, path, cookies)
    const accepted = await postWithSession(
      client,
      path,
      cookies,
      registration(options.body().challenge)
    )
    accepted.assertStatus(200)
  })

  test('AUTH-3 AUTH-4 enforce ceremony validation during login')
    .with(['origin', 'rp-id', 'wrong-challenge', 'expired', 'wrong-session', 'unverified', 'used'])
    .run(async ({ client, assert }, problem) => {
      const { token } = await makeInvitation()
      const path = `/link/invitation/${token}`
      const enrollment = sessionCookies(await client.get('/login'))
      const registrationOptions = await requestOptions(client, path, enrollment)
      registrationOptions.assertStatus(200)
      const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
      const key = registration(registrationOptions.body().challenge, { publicKey })
      const registered = await postWithSession(client, path, enrollment, key)
      registered.assertStatus(200)

      const guest = sessionCookies(await client.get('/login'))
      const options = await requestOptions(client, '/login', guest)
      options.assertStatus(200)
      const challenge = options.body().challenge
      const credential = { id: key.id, privateKey, userHandle: registrationOptions.body().user.id }
      const valid = authentication(challenge, credential)
      if (problem === 'expired') expireChallenge(guest)
      if (problem === 'used') {
        const failed = await postWithSession(client, '/login', guest, { id: 'unknown' })
        failed.assertStatus(401)
      }
      const other = sessionCookies(await client.get('/login'))
      const rejected = await postWithSession(
        client,
        '/login',
        problem === 'wrong-session' ? other : guest,
        authentication(
          problem === 'wrong-challenge' ? registrationOptions.body().challenge : challenge,
          credential,
          {
            origin: problem === 'origin' ? 'https://other.example' : undefined,
            rpID: problem === 'rp-id' ? 'other.example' : undefined,
            userVerified: problem !== 'unverified',
          }
        )
      )
      rejected.assertStatus(401)
      assert.isUndefined(rejected.body().redirect)

      if (problem === 'wrong-session') {
        const accepted = await postWithSession(client, '/login', guest, valid)
        accepted.assertStatus(200)
      } else {
        const replay = await postWithSession(client, '/login', guest, valid)
        replay.assertStatus(401)
        const fresh = await requestOptions(client, '/login', guest)
        fresh.assertStatus(200)
        const accepted = await postWithSession(
          client,
          '/login',
          guest,
          authentication(fresh.body().challenge, credential)
        )
        accepted.assertStatus(200)
      }
    })

  test('AUTH-5 previews preserve the Invitation and concurrent acceptance creates one Account', async ({
    client,
    assert,
  }) => {
    const { token, id } = await makeInvitation()
    const url = `/invitation/${token}`
    const path = `/link/invitation/${token}`
    const pages = await Promise.all([client.get(url), client.get(url)])
    for (const page of pages) page.assertStatus(200)
    assert.isDefined(await db.from('one_time_links').where('person_id', id).first())

    const attempts = await Promise.all(
      pages.map(async (page) => {
        const cookies = sessionCookies(page)
        const options = await requestOptions(client, path, cookies)
        options.assertStatus(200)
        return { cookies, result: registration(options.body().challenge) }
      })
    )
    const responses = await Promise.all(
      attempts.map(({ cookies, result }) => postWithSession(client, path, cookies, result))
    )
    assert.deepEqual(responses.map((response) => response.status()).sort(), [200, 404])
    assert.lengthOf(await db.from('accounts').where('person_id', id), 1)
    assert.isNull(await db.from('one_time_links').where('person_id', id).first())
    const winner = responses.find((response) => response.status() === 200)!
    const fresh = await client.get('/').cookies(sessionCookies(winner))
    const retried = await postWithSession(client, path, sessionCookies(fresh), attempts[0].result)
    retried.assertStatus(404)
  })

  test('AUTH-6 serves identical expired, replaced, consumed and unknown links', async ({
    assert,
    client,
  }) => {
    const expired = await makeInvitation()
    await db
      .from('one_time_links')
      .where('person_id', expired.id)
      .update({ expires_at: Date.now() - 1 })
    const replaced = await makeInvitation()
    await db.transaction((trx) => createInvitation(trx, replaced.id, false))
    const used = await makeInvitation()
    const cookies = sessionCookies(await client.get('/login'))
    const path = `/link/invitation/${used.token}`
    const options = await requestOptions(client, path, cookies)
    const accepted = await postWithSession(
      client,
      path,
      cookies,
      registration(options.body().challenge)
    )
    accepted.assertStatus(200)

    const tokens = [expired.token, replaced.token, used.token, 'unknown']
    const pages = []
    for (const token of tokens) {
      const response = await client.get(`/invitation/${token}`).accept('html')
      response.assertStatus(404)
      response.assertHeader('referrer-policy', 'no-referrer')
      response.assertTextIncludes('Ce lien n’est plus valable')
      assert.notInclude(response.text(), token)
      pages.push(response.text().replace(/nonce="[^"]+"/g, 'nonce=""'))
    }
    assert.lengthOf(new Set(pages), 1)
  })

  test('AUTH-4 requires user verification on a valid registration challenge', async ({
    assert,
    client,
  }) => {
    const { token, id } = await makeInvitation()
    const cookies = sessionCookies(await client.get('/login'))
    const path = `/link/invitation/${token}`
    const options = await requestOptions(client, path, cookies)
    options.assertStatus(200)
    const result = registration(options.body().challenge, { userVerified: false })
    const rejected = await postWithSession(client, path, cookies, result)
    rejected.assertStatus(400)
    assert.isNull(await db.from('accounts').where('person_id', id).first())
    assert.isDefined(await db.from('one_time_links').where('person_id', id).first())
  })

  test('AUTH-15 stores only a token hash and keeps the token out of link error responses', async ({
    assert,
    client,
  }) => {
    const { token, id } = await makeInvitation()
    const stored = await db.from('one_time_links').where('person_id', id).firstOrFail()
    assert.equal(stored.token_hash, createHash('sha256').update(token).digest('hex'))
    assert.notInclude(JSON.stringify(await db.from('one_time_links')), token)
    const revoked = await client
      .post(`/link/invitation/${token}/options`)
      .accept('json')
      .redirects(0)
    revoked.assertStatus(403)
    revoked.assertHeader('referrer-policy', 'no-referrer')
    assert.notInclude(revoked.text(), token)
    assert.notInclude(JSON.stringify(revoked.headers()), token)
  })

  test('AUTH-10 blocks accepting someone else’s Invitation while connected as an Admin', async ({
    client,
    assert,
  }) => {
    const { token, id } = await makeInvitation()
    const admin = demoPeople[0]
    const login = await demoSession(client, admin)
    login.assertStatus(302)
    const cookies = sessionCookies(login)
    const page = await client.get(`/invitation/${token}`).cookies(cookies)
    page.assertStatus(403)
    page.assertTextIncludes(`Session ouverte au nom de ${admin.name}`)
    page.assertTextIncludes('Déconnecte-toi')
    const path = `/link/invitation/${token}`
    const csrf = sessionCookies(page)
    const options = await requestOptions(client, path, csrf)
    options.assertStatus(403)
    const accepted = await postWithSession(client, path, csrf)
    accepted.assertStatus(403)
    assert.isDefined(await db.from('one_time_links').where('person_id', id).first())
    assert.isNull(await db.from('accounts').where('person_id', id).first())
  })

  test('AUTH-12 renews a tagged session on use and rejects it after 180 days', async ({
    assert,
    client,
  }) => {
    const admin = demoPeople[0]
    const login = await demoSession(client, admin)
    login.assertStatus(302)
    const account = await db.from('accounts').where('person_id', admin.id).firstOrFail()
    const tagged = await db
      .from('sessions')
      .where('user_id', account.id)
      .orderBy('expires_at', 'desc')
      .firstOrFail()
    const duration = 180 * 24 * 60 * 60 * 1000
    assert.closeTo(Number(tagged.expires_at), Date.now() + duration, 1000)
    await db
      .from('sessions')
      .where('id', tagged.id)
      .update({ expires_at: Date.now() + 60_000 })
    const home = await client.get('/').cookies(sessionCookies(login))
    home.assertStatus(200)
    home.assertTextIncludes(admin.name)
    const renewed = await db.from('sessions').where('id', tagged.id).firstOrFail()
    assert.closeTo(Number(renewed.expires_at), Date.now() + duration, 1000)
    await db
      .from('sessions')
      .where('id', tagged.id)
      .update({ expires_at: Date.now() - 1 })
    const expired = await client.get('/').redirects(0).cookies(sessionCookies(home))
    expired.assertStatus(302)
    expired.assertHeader('location', '/login')
  })

  test('AUTH-13 limits login and invitations independently by client IP', async ({ client }) => {
    const guest = sessionCookies(await client.get('/login'))
    for (let attempt = 0; attempt < 20; attempt++) {
      const forwarded = await client
        .get('/invitation/unknown')
        .header('X-Forwarded-For', `192.0.2.${attempt + 1}`)
      forwarded.assertStatus(404)
      const options = await requestOptions(client, '/login', guest)
      options.assertStatus(200)
      const login = await postWithSession(client, '/login', guest)
      login.assertStatus(401)
      const invitation = await postWithSession(client, '/link/invitation/unknown', guest)
      invitation.assertStatus(404)
    }
    const limited = await postWithSession(client, '/link/invitation/unknown', guest)
    limited.assertStatus(429)
    limited.assertTextIncludes('Trop de tentatives. Réessaie dans un instant.')
    const loginLimit = await postWithSession(client, '/login', guest)
    loginLimit.assertStatus(429)
    loginLimit.assertTextIncludes('Trop de tentatives. Réessaie dans un instant.')
    const preview = await client.get('/invitation/unknown')
    preview.assertStatus(404)
    const html = await withSessionCookies(client.post('/link/invitation/unknown'), guest)
      .header('X-CSRF-TOKEN', guest['XSRF-TOKEN'])
      .accept('html')
      .json({})
    html.assertStatus(429)
    html.assertTextIncludes('<h1')
    html.assertTextIncludes('Trop de tentatives. Réessaie dans un instant.')
  })

  test('Anonymous pages create no persistent sessions', async ({ assert, client }) => {
    await client.get('/login')
    await client.get('/invitation/unknown')
    await client.get('/?anchor=home').redirects(0)
    assert.lengthOf(await db.from('sessions').whereNull('user_id'), 0)
  })

  test('Options keep outstanding challenges bounded and reclaim expired space', async ({
    assert,
    client,
  }) => {
    const before = await storedRows()
    const guest = sessionCookies(await client.get('/login'))
    const initial = await requestOptions(client, '/login', guest)
    initial.assertStatus(200)
    const renewed = await requestOptions(client, '/login', guest)
    renewed.assertStatus(200)
    assert.notEqual(renewed.body().challenge, initial.body().challenge)
    assert.deepEqual(await storedRows(), before)

    const refused = await postWithSession(client, '/login', guest, { id: 'unknown' })
    refused.assertStatus(401)
    const used = () => db.from('used_challenges').where('value', renewed.body().challenge).first()
    const row = await used()
    assert.closeTo(Number(row.expires_at), Date.now() + 5 * 60 * 1000, 5000)
    await db.from('used_challenges').update({ expires_at: Date.now() - 1 })

    const other = sessionCookies(await client.get('/login'))
    await requestOptions(client, '/login', other)
    await postWithSession(client, '/login', other, { id: 'unknown' })
    assert.isNull(await used())
    assert.lengthOf(await db.from('used_challenges'), 1)
  })

  test('Outstanding and used challenges of some visitors never block another one', async ({
    assert,
    client,
  }) => {
    const { token } = await makeInvitation()
    const path = `/link/invitation/${token}`
    const before = await storedRows()
    const visitor = sessionCookies(await client.get('/login'))
    for (let batch = 0; batch < 3; batch++) {
      const responses = await Promise.all(
        Array.from({ length: 50 }, async () => {
          const cookies = sessionCookies(await client.get('/login'))
          return [
            await requestOptions(client, '/login', cookies),
            await requestOptions(client, path, cookies),
          ]
        })
      )
      for (const response of responses.flat()) response.assertStatus(200)
    }
    const options = await requestOptions(client, path, visitor)
    options.assertStatus(200)
    assert.deepEqual(await storedRows(), before)

    await db.rawQuery(
      `WITH RECURSIVE numbers(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM numbers WHERE i<20000)
       INSERT INTO used_challenges (value, expires_at) SELECT 'fixture-' || i, ? FROM numbers`,
      [Date.now() + 60_000]
    )
    try {
      const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
      const key = registration(options.body().challenge, { publicKey })
      const accepted = await postWithSession(client, path, visitor, key)
      accepted.assertStatus(200)

      const guest = sessionCookies(await client.get('/login'))
      const login = await requestOptions(client, '/login', guest)
      login.assertStatus(200)
      const credential = { id: key.id, privateKey, userHandle: options.body().user.id }
      const signedIn = await postWithSession(
        client,
        '/login',
        guest,
        authentication(login.body().challenge, credential)
      )
      signedIn.assertStatus(200)
    } finally {
      await db.from('used_challenges').whereLike('value', 'fixture-%').delete()
    }
  })

  test('AUTH-3 ties a challenge to its Invitation', async ({ client }) => {
    const [first, second] = [await makeInvitation(), await makeInvitation()].map(
      ({ token }) => `/link/invitation/${token}`
    )
    const guest = sessionCookies(await client.get('/login'))
    const options = await requestOptions(client, first, guest)
    const key = registration(options.body().challenge)
    const elsewhere = await postWithSession(client, second, guest, key)
    elsewhere.assertStatus(400)
    const accepted = await postWithSession(client, first, guest, key)
    accepted.assertStatus(200)
  })

  test('The longest return path and a challenge fit in the session cookie', async ({
    assert,
    client,
  }) => {
    const target = `/?q=${'é'.repeat(340)}`
    const url = new URL(target, env.get('APP_URL'))
    const path = `${url.pathname}${url.search}`.padEnd(2048, 'a')
    const guest = sessionCookies(await client.get(path).redirects(0))
    const { token } = await makeInvitation()
    const options = await requestOptions(client, `/link/invitation/${token}`, guest)
    options.assertStatus(200)
    const written = [options.headers()['set-cookie']].flat()
    const data = written.find((cookie) => cookie?.startsWith(guest['gifts-session']))
    assert.isDefined(data)
    // Browsers drop a cookie whose name and value exceed 4096 bytes.
    assert.isAtMost(data!.split(';')[0].length, 4096)
    const accepted = await postWithSession(
      client,
      `/link/invitation/${token}`,
      guest,
      registration(options.body().challenge)
    )
    accepted.assertStatus(200)
    assert.equal(accepted.body().redirect, path)
  })

  test('AUTH-3 consumes a challenge once under concurrency and not when throttled', async ({
    assert,
    client,
  }) => {
    const { token } = await makeInvitation()
    const path = `/link/invitation/${token}`
    const enrollment = sessionCookies(await client.get('/login'))
    const options = await requestOptions(client, path, enrollment)
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
    const key = registration(options.body().challenge, { publicKey })
    const enrolled = await postWithSession(client, path, enrollment, key)
    enrolled.assertStatus(200)
    const credential = { id: key.id, privateKey, userHandle: options.body().user.id }

    const guest = sessionCookies(await client.get('/login'))
    const login = await requestOptions(client, '/login', guest)
    const valid = authentication(login.body().challenge, credential)
    const other = sessionCookies(await client.get('/login'))
    for (let attempt = 0; attempt < 20; attempt++) {
      const failed = await postWithSession(client, '/login', other)
      failed.assertStatus(401)
    }
    const before = await storedRows()
    const throttled = await postWithSession(client, '/login', guest, valid)
    throttled.assertStatus(429)
    assert.deepEqual(await storedRows(), before)

    await limiter.clear(['memory'])
    const responses = await Promise.all([
      postWithSession(client, '/login', guest, valid),
      postWithSession(client, '/login', guest, valid),
    ])
    assert.deepEqual(responses.map((response) => response.status()).sort(), [200, 401])
    const replay = await postWithSession(client, '/login', guest, valid)
    replay.assertStatus(401)
  })

  test('Duplicate credentials leave the Invitation usable', async ({ assert, client }) => {
    const guest = sessionCookies(await client.get('/login'))
    const { id, token } = await makeInvitation()
    const path = `/link/invitation/${token}`
    const options = await requestOptions(client, path, guest)
    const result = registration(options.body().challenge)
    const login = await demoSession(client)
    login.assertStatus(302)
    const account = await db.from('accounts').where('person_id', demoPeople[0].id).firstOrFail()
    await db.table('passkeys').insert({
      id: account.id,
      account_id: account.id,
      credential_id: result.id,
      public_key: Buffer.from([1]),
      counter: 0,
      transports: '[]',
      label: 'Fixture',
    })
    const rejected = await postWithSession(client, path, guest, result)
    rejected.assertStatus(400)
    assert.isNull(await db.from('accounts').where('person_id', id).first())
    assert.isDefined(await db.from('one_time_links').where('person_id', id).first())
    const retry = await requestOptions(client, path, guest)
    const accepted = await postWithSession(
      client,
      path,
      guest,
      registration(retry.body().challenge)
    )
    accepted.assertStatus(200)
  })

  test('AUTH-14 returns the validated target after establishing a session', async ({
    client,
    assert,
  }) => {
    const guest = await client.get('/?anchor=home').redirects(0)
    guest.assertStatus(302)
    guest.assertHeader('location', '/login')
    const cookies = sessionCookies(guest)
    const { token } = await makeInvitation()
    const path = `/link/invitation/${token}`
    const options = await requestOptions(client, path, cookies)
    options.assertStatus(200)
    const enrolled = await postWithSession(
      client,
      path,
      cookies,
      registration(options.body().challenge)
    )
    enrolled.assertStatus(200)
    assert.equal(enrolled.body().redirect, '/?anchor=home')
  })
})
