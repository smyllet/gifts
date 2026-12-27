import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import { accountMarkerCookie } from '#services/account_marker'
import { createDemoLogin, demoPeople } from '#services/demo_account'
import { createLink, tokenDigest } from '#services/one_time_link_service'
import {
  demoSession,
  makeInvitation,
  postWithSession,
  registration,
  requestOptions,
  sessionCookies,
  withSessionCookies,
} from '../helpers/auth.js'
import { makeReservation } from '../helpers/reservations.js'
import { makeSurprise } from '../helpers/surprises.js'
import { makeImage, makeVariants, makeWish } from '../helpers/wishes.js'
import { observer, observeTwoWorlds } from './two_worlds.js'

test('SEC-9 protects the signed-in home for an Admin and another Account')
  .with([demoPeople[0], demoPeople[1]])
  .run(async ({ assert, client }, person) => {
    const groupId = '019b3f42-8500-7010-8000-000000000022'
    const listId = '019b3f42-8500-7010-8000-000000000030'
    const wishId = '019b3f42-8500-7010-8000-000000000050'
    const boughtId = '019b3f42-8500-7010-8000-000000000051'
    const imageIds = [
      '019b3f42-8500-7010-8000-000000000060',
      '019b3f42-8500-7010-8000-000000000061',
    ] as const
    // Creates the Account, which both worlds then share.
    await demoSession(client, person)
    const worlds = await observeTwoWorlds(
      async (world) => {
        await db.table('groups').insert({ id: groupId, name: 'Rives', name_key: 'rives' })
        await db.table('people').insert(person).onConflict('id').ignore()
        await db.table('lists').insert({ id: listId, person_id: person.id, name: 'Brumefête' })
        for (const id of imageIds) await makeImage(person.id, id)
        await makeWish(listId, 'Théière', {
          id: wishId,
          image_id: imageIds[0],
          price_cents: 1200,
          url: 'https://exemple.test/theiere',
          note: 'Une note',
        })
        await makeVariants(wishId, ['Bleue', 'Verte'], {}, [
          '019b3f42-8500-7010-8000-000000000070',
          '019b3f42-8500-7010-8000-000000000071',
        ])
        await db
          .from('wish_variants')
          .where({ wish_id: wishId, position: 0 })
          .update({ image_id: imageIds[1] })
        await makeWish(listId, 'Bouilloire', { id: boughtId })
        const giver = demoPeople[2]
        await db.table('people').insert(giver).onConflict('id').ignore()
        if (world === 'B') {
          const witnesses = { title: 'CANARY-TITLE', variant: { name: 'CANARY-VARIANT' } }
          await makeReservation(giver.id, wishId, {}, witnesses)
          await makeReservation(giver.id, boughtId, { status: 'bought' }, witnesses)
          await makeSurprise(listId, giver.id, 'CANARY-SURPRISE')
          const given = await makeSurprise(listId, null, 'CANARY-SURPRISE')
          await makeReservation(giver.id, given, {}, witnesses)
        }
        return async () => {
          await db.from('reservations').delete()
          await db.from('lists').where('id', listId).delete()
          await db
            .from('images')
            .whereIn('id', [...imageIds])
            .delete()
          await db.from('groups').where('id', groupId).delete()
        }
      },
      async () => {
        const session = await demoSession(client, person)
        session.assertStatus(302)
        const paths = [
          '/',
          '/my-lists',
          `/lists/${listId}`,
          `/wishes/${wishId}`,
          `/wishes/${boughtId}`,
          '/me',
        ]
        if (person === demoPeople[0])
          paths.push(
            '/admin/people',
            '/admin/groups',
            `/admin/people/${person.id}`,
            `/admin/groups/${groupId}`
          )
        const { observations, inspect } = observer(assert)
        // Without its marker, a session receives the same one again before any page.
        const unmarked = { ...sessionCookies(session), [accountMarkerCookie]: '' }
        const marked = await client.get('/').cookies(unmarked).redirects(0)
        inspect(marked, 302)
        assert.equal(
          marked.cookie(accountMarkerCookie)?.value,
          sessionCookies(session)[accountMarkerCookie]
        )
        for (const path of paths) {
          const response = await client.get(path).cookies(sessionCookies(session)).accept('html')
          inspect(response, 200)
          if (path === '/') response.assertTextIncludes(`Bonjour ${person.name}`)
        }
        for (const path of imageIds.flatMap((id) => [`/images/${id}/400`, `/images/${id}/1200`]))
          inspect(await client.get(path).cookies(sessionCookies(session)), 200)
        return observations
      },
      { fixedDraws: true }
    )
    assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
  })

test('Login routes reveal no Person or Account to a guest and require a verified passkey', async ({
  assert,
  client,
}) => {
  const page = await client.get('/login').accept('html')
  page.assertStatus(200)
  page.assertTextIncludes('Se connecter')
  assert.notInclude(page.text(), demoPeople[0].name)
  assert.notInclude(page.text(), demoPeople[1].name)
  const cookies = sessionCookies(page)
  const options = await requestOptions(client, '/login', cookies)
  options.assertStatus(200)
  assert.equal(options.body().userVerification, 'required')
  assert.deepEqual(options.body().allowCredentials ?? [], [])
  const denied = await postWithSession(client, '/login', cookies, { id: 'unknown' })
  denied.assertStatus(401)
  const home = await client.get('/').cookies(cookies).redirects(0)
  home.assertStatus(302)
  home.assertHeader('location', '/login')
})

test('Invitation routes show only the named Person and accept only a verified registration', async ({
  assert,
  client,
}) => {
  const { token, id } = await makeInvitation('Prunelle-Saule')
  const page = await client.get(`/invitation/${token}`).accept('html')
  page.assertStatus(200)
  page.assertHeader('referrer-policy', 'no-referrer')
  page.assertTextIncludes('Bonjour Prunelle-Saule')
  assert.notInclude(page.text(), demoPeople[0].name)
  assert.notInclude(page.text(), 'CANARY-')
  const cookies = sessionCookies(page)
  const acceptPath = `/link/invitation/${token}`
  const noCsrf = await client.post(`${acceptPath}/options`).accept('json').redirects(0)
  noCsrf.assertStatus(403)
  assert.notInclude(noCsrf.text(), token)
  const options = await requestOptions(client, acceptPath, cookies)
  options.assertStatus(200)
  const accepted = await postWithSession(
    client,
    acceptPath,
    cookies,
    registration(options.body().challenge)
  )
  accepted.assertStatus(200)
  assert.isObject(await db.from('accounts').where('person_id', id).first())
  const home = await client.get('/').cookies(sessionCookies(accepted))
  home.assertTextIncludes('Bonjour Prunelle-Saule')
})

test('A demo link signs in the chosen Account once and logout clears its session and history', async ({
  assert,
  client,
}) => {
  await demoSession(client, demoPeople[1])
  const token = await createDemoLogin(demoPeople[1].name)
  assert.isString(token)
  const path = `/dev-login/${token}`
  const signedIn = await client.get(path).redirects(0)
  signedIn.assertStatus(302)
  const reused = await client.get(path).accept('json')
  reused.assertStatus(404)
  const cookies = sessionCookies(signedIn)
  const home = await client.get('/').cookies(cookies)
  home.assertTextIncludes(demoPeople[1].name)
  const logout = await postWithSession(client, '/logout', sessionCookies(home))
  logout.assertStatus(303)
  const login = await client
    .get('/login')
    .cookies(sessionCookies(logout))
    .header('X-Inertia', 'true')
    .header('X-Inertia-Version', '1')
  login.assertBodyContains({ component: 'auth/login', clearHistory: true })
  const previous = await client.get('/').cookies(cookies).redirects(0)
  previous.assertStatus(302)
})

async function signedInCookies(client: Parameters<typeof demoSession>[0], person = demoPeople[0]) {
  const signedIn = sessionCookies(await demoSession(client, person))
  return { ...signedIn, ...sessionCookies(await client.get('/').cookies(signedIn)) }
}

test('Moi only exposes and changes the active Account’s devices and sessions', async ({
  assert,
  client,
}) => {
  const admin = await signedInCookies(client)
  const member = await signedInCookies(client, demoPeople[1])
  const otherSession = await signedInCookies(client, demoPeople[1])
  const guest = sessionCookies(await client.get('/login'))
  const account = await db.from('accounts').where('person_id', demoPeople[1].id).firstOrFail()
  await db.table('passkeys').insert(
    ['Premier', 'Deuxième'].map((label, index) => ({
      id: `device-fixture-${index}`,
      account_id: account.id,
      credential_id: `CANARY-credential-${index}`,
      public_key: Buffer.from([1]),
      counter: 0,
      transports: '[]',
      label,
    }))
  )
  const request = (verb: 'put' | 'delete', path: string, cookies: Record<string, string>) =>
    withSessionCookies(client[verb](path), cookies)
      .header('X-CSRF-TOKEN', cookies['XSRF-TOKEN'])
      .accept('json')
      .redirects(0)
  const target = '/me/devices/device-fixture-0'
  const guestPage = await client.get('/me').redirects(0)
  guestPage.assertHeader('location', '/login')
  for (const denied of [
    await postWithSession(client, '/me/devices', guest),
    await request('put', target, guest).json({ name: 'Faux' }),
    await request('delete', target, guest),
    await request('delete', '/me/sessions', guest),
  ]) {
    denied.assertHeader('location', '/login')
  }
  const adminPage = await client.get('/me').cookies(admin).accept('html')
  adminPage.assertStatus(200)
  assert.notInclude(adminPage.text(), 'Deuxième')
  const page = await client.get('/me').cookies(member).accept('html')
  page.assertTextIncludes('Deuxième')
  assert.notInclude(page.text(), 'CANARY-credential')
  const renamedByAdmin = await request('put', target, admin).json({ name: 'Faux' })
  renamedByAdmin.assertStatus(404)
  const removedByAdmin = await request('delete', target, admin)
  removedByAdmin.assertStatus(404)
  const invalid = await request('put', target, member).json({ name: ' ' })
  invalid.assertStatus(422)
  invalid.assertTextIncludes('Indique un nom pour cet appareil.')
  const renamedPerson = await request('put', '/me', member).json({
    name: 'Orcelin Sureau',
    color: 'lilac',
    shape: 'shield',
  })
  renamedPerson.assertStatus(200)
  const renamedPersonPage = await client.get('/me').cookies(member).accept('html')
  renamedPersonPage.assertTextIncludes('Orcelin Sureau')
  const adminPerson = await db.from('people').where('id', demoPeople[0].id).firstOrFail()
  assert.equal(adminPerson.name, demoPeople[0].name)
  await db.from('people').where('id', demoPeople[1].id).update({ name: demoPeople[1].name })
  const renamed = await request('put', target, member).json({ name: 'Tablette de démo' })
  renamed.assertStatus(200)
  const renamedPage = await client.get('/me').cookies(member).accept('html')
  renamedPage.assertTextIncludes('Tablette de démo')
  const link = await postWithSession(client, '/me/devices', member, { person: demoPeople[0].id })
  link.assertStatus(200)
  const stored = await db
    .from('one_time_links')
    .where({ token_hash: tokenDigest(link.body().code), kind: 'device' })
    .firstOrFail()
  assert.equal(stored.person_id, account.person_id)
  assert.notInclude(JSON.stringify(stored), link.body().code)
  const disconnected = await request('delete', '/me/sessions', member)
  disconnected.assertStatus(200)
  const previous = await client.get('/me').cookies(otherSession).redirects(0)
  previous.assertHeader('location', '/login')
  assert.lengthOf(await db.from('passkeys').where('account_id', account.id), 2)
  const removed = await request('delete', target, member)
  removed.assertStatus(200)
  assert.lengthOf(await db.from('passkeys').where('account_id', account.id), 1)
})

test('Device and recovery links refuse a different Account and conceal invalid links', async ({
  assert,
  client,
}) => {
  const owner = await signedInCookies(client)
  const other = await signedInCookies(client, demoPeople[1])
  const codePage = await client.get('/device').accept('html')
  codePage.assertStatus(200)
  codePage.assertHeader('referrer-policy', 'no-referrer')
  assert.notInclude(codePage.text(), demoPeople[0].name)
  assert.notInclude(codePage.text(), demoPeople[1].name)
  const issued = await postWithSession(client, '/me/devices', owner)
  issued.assertStatus(200)
  const code = issued.body().code
  const recovery = await db.transaction((trx) => createLink(trx, 'recovery', demoPeople[0].id))
  for (const [kind, token] of [
    ['device', code],
    ['recovery', recovery],
  ]) {
    const endpoint = `/link/${kind}/${token}`
    const wrongPage = await client.get(`/${kind}/${token}`).cookies(other).accept('html')
    wrongPage.assertStatus(403)
    wrongPage.assertTextIncludes(demoPeople[1].name)
    assert.notInclude(wrongPage.text(), demoPeople[0].name)
    const wrongVisit = await client
      .get(`/${kind}/${token}`)
      .cookies(other)
      .header('X-Inertia', 'true')
      .header('X-Inertia-Version', '1')
    wrongVisit.assertStatus(403)
    wrongVisit.assertBodyContains({
      component: 'auth/link_refused',
      props: { title: `Session ouverte au nom de ${demoPeople[1].name}`, signsOut: true },
    })
    assert.notInclude(wrongVisit.text(), demoPeople[0].name)
    const wrongOptions = await requestOptions(client, endpoint, other)
    wrongOptions.assertStatus(403)
    const wrongAccept = await postWithSession(client, endpoint, other)
    wrongAccept.assertStatus(403)
    wrongAccept.assertHeader('referrer-policy', 'no-referrer')
    const invalid = await client.get(`/${kind}/invalid`).accept('html')
    invalid.assertStatus(404)
    invalid.assertTextIncludes('Ce lien n’est plus valable')
    const page = await client.get(`/${kind}/${token}`).accept('html')
    page.assertStatus(200)
    page.assertHeader('referrer-policy', 'no-referrer')
    page.assertTextIncludes(demoPeople[0].name)
    const cookies = sessionCookies(page)
    const options = await requestOptions(client, endpoint, cookies)
    options.assertStatus(200)
    const accepted = await postWithSession(
      client,
      endpoint,
      cookies,
      registration(options.body().challenge)
    )
    accepted.assertStatus(200)
    const reused = await client.get(`/${kind}/${token}`).accept('html')
    reused.assertStatus(404)
    assert.equal(
      reused.text().replace(/nonce="[^"]+"/g, 'nonce=""'),
      invalid.text().replace(/nonce="[^"]+"/g, 'nonce=""')
    )
  }
})

test('Administration actions return only their public result and reload protected pages', async ({
  assert,
  client,
}) => {
  const admin = await signedInCookies(client)
  await signedInCookies(client, demoPeople[1])
  const write = async (
    method: 'post' | 'put' | 'delete',
    path: string,
    status: number,
    body = {}
  ) => {
    const response = await withSessionCookies(client[method](path), admin)
      .header('X-CSRF-TOKEN', admin['XSRF-TOKEN'])
      .accept('json')
      .redirects(0)
      .json(body)
    response.assertStatus(status)
    response.assertHeader('cache-control', 'private, no-store')
    assert.notInclude(response.text(), 'CANARY-')
    return response.body()
  }
  const createdGroup = await write('post', '/admin/groups', 201, { name: 'Pervenche' })
  const created = await write('post', '/admin/people', 201, { name: 'Nébuline', groupIds: [] })
  const person = created.href as string
  const group = createdGroup.href as string
  await write('put', person, 200, { name: 'Nébuline Sureau', color: 'lime', shape: 'circle' })
  await write('put', group, 200, { name: 'Pervenche du soir' })
  await write('post', person + '/groups', 200, { groupIds: [group.split('/').at(-1)] })
  await write('post', group + '/people', 200, { personIds: [person.split('/').at(-1)] })
  const result = await write('post', person + '/link', 201, { kind: 'invitation' })
  const token = new URL(result.link).pathname.split('/').at(-1)!
  for (const path of [person, group, '/admin/people', '/admin/groups', '/', '/me']) {
    const page = await client.get(path).cookies(admin).accept('html')
    page.assertStatus(200)
    page.assertHeader('cache-control', 'private, no-store')
    assert.notInclude(page.text(), token)
    assert.notInclude(page.text(), 'CANARY-')
  }
  await write('delete', person + '/link', 200)
  const target = '/admin/people/' + demoPeople[1].id + '/admin'
  await write('put', target, 200, { isAdmin: true })
  await write('put', target, 200, { isAdmin: false })
  await write('delete', group + '/people/' + person.split('/').at(-1), 200)
  await write('delete', person, 200, { name: 'Nébuline Sureau', color: 'lime', shape: 'circle' })
  await write('delete', group, 200)
  for (const path of ['/admin/people', '/admin/groups']) {
    const page = await client.get(path).cookies(admin).accept('html')
    page.assertStatus(200)
    assert.notInclude(page.text(), 'CANARY-')
    assert.notInclude(page.text(), 'Nébuline Sureau')
    assert.notInclude(page.text(), 'Pervenche du soir')
  }
})

test('The files of the installed app are the same for everyone, without a session', async ({
  assert,
  client,
}) => {
  const cookies = sessionCookies(await demoSession(client, demoPeople[1]))
  for (const path of ['/manifest.webmanifest', '/sw.js', '/offline']) {
    const guest = await client.get(path)
    const member = await client.get(path).cookies(cookies)
    for (const response of [guest, member]) {
      response.assertStatus(200)
      assert.isUndefined(response.header('set-cookie'))
      assert.equal(response.text(), guest.text())
      assert.notInclude(response.text(), demoPeople[1].name)
    }
    assert.equal(
      member.header('content-security-policy')!.replaceAll(/nonce-[^']+/g, ''),
      guest.header('content-security-policy')!.replaceAll(/nonce-[^']+/g, '')
    )
  }
})
