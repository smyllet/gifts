import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import { createDemoLogin, demoPeople } from '#services/demo_account'
import {
  demoSession,
  makeInvitation,
  postWithSession,
  registration,
  sessionCookies,
} from '../helpers/auth.js'
import { observeTwoWorlds } from './two_worlds.js'

test('SEC-9 protects the signed-in home for an Admin and another Account')
  .with([demoPeople[0], demoPeople[1]])
  .run(async ({ assert, client }, person) => {
    const worlds = await observeTwoWorlds(
      async () => async () => {},
      async () => {
        const session = await demoSession(client, person)
        session.assertStatus(302)
        const response = await client.get('/').cookies(sessionCookies(session)).accept('html')
        response.assertStatus(200)
        response.assertHeader('cache-control', 'private, no-store')
        response.assertTextIncludes(`Bonjour ${person.name}`)
        assert.notInclude(response.text(), 'CANARY-')
        return [{ status: response.status(), headers: response.headers(), body: response.text() }]
      }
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
  const options = await postWithSession(client, '/login/options', cookies)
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
  const options = await postWithSession(client, `${acceptPath}/options`, cookies)
  options.assertStatus(200)
  const accepted = await postWithSession(
    client,
    acceptPath,
    cookies,
    registration(options.body().challenge)
  )
  accepted.assertStatus(200)
  assert.isDefined(await db.from('accounts').where('person_id', id).first())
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
