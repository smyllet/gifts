import type { ApiResponse } from '@japa/api-client'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { accountMarkerCookie } from '#services/account_marker'
import { demoPeople } from '#services/demo_account'
import { createLink } from '#services/one_time_link_service'
import {
  demoSession,
  makeInvitation,
  postWithSession,
  registration,
  requestOptions,
  sessionCookies,
} from '../../helpers/auth.js'
import { visit } from '../../helpers/lists.js'

const markerOf = (response: ApiResponse) => response.cookie(accountMarkerCookie)
const lifetime = 180 * 24 * 60 * 60

test.group('Account marker', (group) => {
  group.each.setup(() => limiter.clear(['memory']))

  test('Every way to open a session sends its own marker, which scripts can read', async ({
    assert,
    client,
  }) => {
    await demoSession(client)
    const { id, token } = await makeInvitation('Solmarine')
    const links = [
      ['invitation', token],
      ['recovery', () => db.transaction((trx) => createLink(trx, 'recovery', id))],
      ['device', () => db.transaction((trx) => createLink(trx, 'device', id))],
    ] as const
    const markers = [markerOf(await demoSession(client)), markerOf(await demoSession(client))]
    for (const [kind, link] of links) {
      const path = `/link/${kind}/${typeof link === 'string' ? link : await link()}`
      const guest = sessionCookies(await client.get('/login'))
      assert.notProperty(guest, accountMarkerCookie)
      const options = await requestOptions(client, path, guest)
      const key = registration(options.body().challenge)
      const opened = await postWithSession(client, path, guest, key)
      opened.assertStatus(200)
      markers.push(markerOf(opened))
      const cookies = sessionCookies(opened)
      assert.notInclude(cookies[accountMarkerCookie], cookies['gifts-session'])
      const page = await visit(client, cookies, '/')
      page.assertStatus(200)
      assert.equal(page.body().props.accountMarker, cookies[accountMarkerCookie])
      // Never with a page: a late answer would bring back both.
      assert.isUndefined(markerOf(page))
    }
    assert.lengthOf(markers, 5)
    assert.lengthOf(new Set(markers.map((marker) => marker?.value)), 5)
    for (const marker of markers) {
      assert.match(marker!.value, /^[\w-]{43}$/)
      assert.containSubset(marker, { path: '/', sameSite: 'Lax', maxAge: lifetime })
      assert.notProperty(marker, 'httpOnly')
    }
  })

  test('A session without the right marker receives it before any page', async ({
    assert,
    client,
  }) => {
    const signedIn = sessionCookies(await demoSession(client))
    const marker = signedIn[accountMarkerCookie]
    for (const received of ['', 'another']) {
      const cookies = { ...signedIn, [accountMarkerCookie]: received }
      const answer = await client.get('/me?from=list').cookies(cookies).redirects(0)
      answer.assertStatus(302)
      answer.assertHeader('location', '/me?from=list')
      assert.equal(markerOf(answer)?.value, marker)
      assert.notInclude(answer.text(), demoPeople[0].name)
    }
    const page = await client.get('/me').cookies(signedIn).redirects(0)
    page.assertStatus(200)
  })

  test('A session opened before markers existed receives one and keeps it', async ({
    assert,
    client,
  }) => {
    const cookies = sessionCookies(await demoSession(client))
    const former = cookies[accountMarkerCookie]
    const account = await db.from('accounts').where('person_id', demoPeople[0].id).firstOrFail()
    for (const { id, data } of await db.from('sessions').where('user_id', account.id)) {
      const stored = JSON.parse(data)
      delete stored.message.auth.marker
      await db
        .from('sessions')
        .where({ id })
        .update({ data: JSON.stringify(stored) })
    }
    delete cookies[accountMarkerCookie]
    const first = await client.get('/').cookies(cookies).redirects(0)
    first.assertStatus(302)
    Object.assign(cookies, sessionCookies(first))
    assert.match(cookies[accountMarkerCookie], /^[\w-]{43}$/)
    assert.notEqual(cookies[accountMarkerCookie], former)
    const page = await visit(client, cookies, '/')
    page.assertStatus(200)
    assert.equal(page.body().props.accountMarker, cookies[accountMarkerCookie])
  })

  test('The answer that signs out erases the marker, and so does the next one after {end}')
    .with([
      { end: 'an expiry', change: { expires_at: Date.now() - 1 } },
      { end: 'a remote sign-out', change: null },
    ])
    .run(async ({ assert, client }, { change }) => {
      const cookies = sessionCookies(await demoSession(client))
      Object.assign(cookies, sessionCookies(await client.get('/').cookies(cookies)))
      const erased = (answer: ApiResponse) => {
        assert.equal(markerOf(answer)?.value, '')
        assert.equal(markerOf(answer)?.path, '/')
        assert.isAtMost(new Date(markerOf(answer)!.expires!).getTime(), Date.now())
      }
      const account = await db
        .from('accounts')
        .where('person_id', demoPeople[0].id)
        .firstOrFail()
      const sessions = db.from('sessions').where('user_id', account.id)
      await (change ? sessions.update(change) : sessions.delete())
      const refused = await client.get('/').cookies(cookies).redirects(0)
      refused.assertStatus(302)
      refused.assertHeader('location', '/login')
      erased(refused)

      const again = sessionCookies(await demoSession(client))
      Object.assign(again, sessionCookies(await client.get('/').cookies(again)))
      const signedOut = await postWithSession(client, '/logout', again)
      signedOut.assertStatus(303)
      erased(signedOut)
    })

  test('A page without an Account says so, the error page whoever asks', async ({
    assert,
    client,
  }) => {
    const signedIn = sessionCookies(await demoSession(client))
    const pages = [
      await visit(client, {}, '/login'),
      await visit(client, signedIn, '/lists/unknown'),
    ]
    for (const page of pages) assert.isNull(page.body().props.accountMarker)
  })
})
