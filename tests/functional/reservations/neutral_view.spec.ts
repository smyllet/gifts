import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { neutralViewCookie } from '#services/neutral_view'
import { createDemoLogin, demoPeople } from '#services/demo_account'
import { enterNeutralView } from '#tests/helpers/browser'
import { managerApi, managerSession } from '#tests/helpers/managers'
import { appoint, makeGroup, makeList, makePerson, pageProps, visit } from '#tests/helpers/lists'
import { makeVariants, makeWish } from '#tests/helpers/wishes'
import { clearPeople, makeReservation, reservationOf } from '#tests/helpers/reservations'

const [admin, lea, paul, zoe] = demoPeople
const unknown = '019b3f42-8500-7010-8000-00000000dead'
const refusal = 'La vue neutre est activée dans ce navigateur : rien n’a changé.'
const copy = new RegExp(`^${neutralViewCookie}-[\\da-f-]{36}=`)

/** Léa owns the List, where Papy gives. Paul manages both; Zoé is a member. */
async function scene(client: ApiClient) {
  const sessions = {
    lea: await managerSession(client, lea),
    paul: await managerSession(client, paul),
    zoe: await managerSession(client, zoe),
  }
  await managerSession(client, admin)
  const group = await makeGroup('Rives', lea.id, paul.id, zoe.id)
  const papy = await makePerson('Papy', [group])
  await appoint(paul.id, papy)
  await appoint(paul.id, lea.id)
  const list = await makeList(lea.id, [group])
  const wish = await makeWish(list, 'Théière')
  const gift = await makeReservation(papy, wish)
  return { ...sessions, group, papy, list, wish, gift }
}

const copiesOf = (cookies: Record<string, string>) =>
  Object.fromEntries(Object.entries(cookies).filter(([name]) => name.startsWith(neutralViewCookie)))

/** What an answer does to the neutral view of the browser. */
function sent(response: { header(name: string): string | string[] | undefined }) {
  const cookies = [response.header('set-cookie') ?? []].flat()
  return cookies.filter((cookie) => cookie.startsWith(neutralViewCookie))
}

test.group('The neutral view of a browser', (group) => {
  group.each.setup(async () => {
    await clearPeople()
    await limiter.clear()
    return clearPeople
  })

  test('LST-9 the neutral view is known to the server, which sends no gift at any address: {who}')
    .with([{ who: 'zoe' }, { who: 'paul' }])
    .run(async ({ assert, client }, { who }) => {
      const { list, wish, ...rest } = await scene(client)
      const session = who === 'zoe' ? rest.zoe : rest.paul
      const [listPage, wishPage] = [`/lists/${list}`, `/wishes/${wish}`]
      for (const path of [listPage, wishPage]) {
        const ordinary = await client.get(path).cookies(session)
        ordinary.assertStatus(200)
        assert.include(ordinary.text(), 'Papy')
        assert.isEmpty(sent(ordinary))
        const entry = await client.get(`${path}?view=neutral`).cookies(session)
        entry.assertStatus(200)
        const [cookie, ...others] = sent(entry)
        assert.isEmpty(others)
        assert.match(cookie, new RegExp(`${copy.source}1; `))
        assert.include(cookie, 'SameSite=Lax')
        assert.include(cookie, 'Path=/;')
        // It outlives the browser, like the session it goes with.
        assert.match(cookie, /Max-Age=\d+/)
        const left = await managerApi(client, session)('delete', '/neutral-view')
        left.assertStatus(303)
      }

      const browser = await enterNeutralView(client, session, listPage)
      const component = { [listPage]: 'lists/show', [wishPage]: 'wishes/show' }
      for (const path of [listPage, wishPage]) {
        const requests: Record<string, string>[] = [
          { Accept: 'text/html' },
          { 'Accept': 'text/html', 'Sec-Purpose': 'prefetch;prerender' },
          { 'X-Inertia': 'true', 'X-Inertia-Version': '1' },
          { 'X-Inertia': 'true', 'X-Inertia-Version': '1', 'Purpose': 'prefetch' },
          {
            'X-Inertia': 'true',
            'X-Inertia-Version': '1',
            'X-Inertia-Partial-Component': component[path],
            'X-Inertia-Partial-Data': 'secrets',
          },
        ]
        for (const address of [path, `${path}?page=2`, `${path}#`, path.replace('/l', '/%6C')])
          for (const headers of requests) {
            const answer = await client.get(address).cookies(browser).headers(headers).redirects(0)
            answer.assertStatus(302)
            assert.equal(answer.header('location'), `${path}?view=neutral`)
            assert.notInclude(answer.text(), 'Papy')
            assert.notInclude(answer.text(), 'secrets')
            assert.isEmpty(sent(answer))
          }
        for (const headers of requests) {
          const answer = await client.get(`${path}?view=neutral`).cookies(browser).headers(headers)
          answer.assertStatus(200)
          assert.notInclude(answer.text(), 'Papy')
          // Prolonged at each page, like the session: the neutral view never ends by itself.
          assert.match(sent(answer)[0], /=1; Max-Age=15552000;/)
        }
      }
      // What this reader may not see stays unknown there too.
      const hidden = await visit(client, browser, `/lists/${unknown}`)
      hidden.assertStatus(404)
    })

  test('LST-9 the Recipient never enters it, and reads their own pages as ever', async ({
    assert,
    client,
  }) => {
    const { lea: owner, list, wish, papy, group: rives } = await scene(client)
    const addresses = [`/lists/${list}`, `/wishes/${wish}`].flatMap((path) => [
      path,
      `${path}?view=neutral`,
    ])
    const ordinary = []
    for (const address of addresses) {
      const page = await client.get(address).cookies(owner)
      page.assertStatus(200)
      assert.isEmpty(sent(page))
      ordinary.push(await pageProps(client, owner, address))
    }
    // The browser is in the neutral view, from the List of someone else.
    const elsewhere = `/lists/${await makeList(papy, [rives])}`
    const browser = await enterNeutralView(client, owner, elsewhere)
    const strayed = await visit(client, browser, elsewhere)
    assert.equal(strayed.header('location'), `${elsewhere}?view=neutral`)
    for (const [index, address] of addresses.entries()) {
      const page = await visit(client, browser, address)
      page.assertStatus(200)
      assert.isEmpty(sent(page))
      const { props } = page.body()
      assert.deepEqual(props, ordinary[index])
      assert.isNull(props.neutral)
      assert.isNotNull(props.edit)
    }
  })

  test('LST-9 no gift is made, changed or named from a browser in the neutral view', async ({
    assert,
    client,
  }) => {
    const {
      zoe: session,
      paul: manager,
      group: rives,
      papy,
      list,
      wish,
      gift,
    } = await scene(client)
    const [free, mine, received, varied] = [
      await makeWish(list, 'Canne'),
      await makeWish(list, 'Pipe'),
      await makeWish(list, 'Plaid', { received_at: new Date().toISOString() }),
      await makeWish(list, 'Bottes'),
    ]
    const [variant] = await makeVariants(varied, ['Brunes', 'Noires'])
    const own = await makeReservation(zoe.id, mine)
    const before = await db.from('reservations').orderBy('id')
    const send = managerApi(
      client,
      await enterNeutralView(client, session, `/lists/${list}`)
    )
    const answers = []
    for (const id of [free, wish, mine, received, varied])
      for (const body of [{}, { variantId: variant }, { variantId: 12 }, { giverId: papy }])
        answers.push(await send('post', `/wishes/${id}/reservation`, body))
    for (const id of [own, gift])
      for (const body of [{ status: 'bought' }, { variantId: variant }, { status: 'x' }, {}])
        answers.push(await send('put', `/reservations/${id}`, body))
    for (const id of [own, gift]) answers.push(await send('delete', `/reservations/${id}`))
    for (const answer of answers) {
      answer.assertStatus(409)
      answer.assertBody({ message: refusal })
      assert.isEmpty(sent(answer))
    }
    assert.deepEqual(await db.from('reservations').orderBy('id'), before)

    // Who gets a 404 gets the same one.
    const asManager = managerApi(
      client,
      await enterNeutralView(client, manager, `/lists/${list}`)
    )
    const papyWish = await makeWish(await makeList(papy, [rives]), 'Loupe')
    const missing = await send('post', `/wishes/${unknown}/reservation`)
    missing.assertStatus(404)
    for (const answer of [
      await asManager('post', `/wishes/${papyWish}/reservation`, { giverId: papy }),
      await send('put', `/reservations/${unknown}`, { status: 'bought' }),
      await send('delete', `/reservations/${unknown}`),
    ]) {
      answer.assertStatus(404)
      assert.equal(answer.text(), missing.text())
    }
    assert.isNull(await reservationOf(free))
  })

  test('LST-9 only « Quitter » leaves the neutral view, never an address', async ({
    assert,
    client,
  }) => {
    const { zoe: session, list } = await scene(client)
    const browser = await enterNeutralView(client, session, `/lists/${list}`)
    for (const path of ['/', '/me', '/my-lists', '/neutral-view', `/lists/${list}?view=`]) {
      const page = await client.get(path).cookies(browser).redirects(0)
      assert.isEmpty(sent(page).filter((cookie) => !cookie.includes('=1; Max-Age=15552000;')))
    }
    const send = managerApi(client, browser)
    for (const [page, location] of [
      [`/lists/${list}`, `/lists/${list}`],
      ['https://example.test/', '/'],
      ['//example.test', '/'],
      [undefined, '/'],
      [{ to: '/me' }, '/'],
    ]) {
      const left = await send('delete', '/neutral-view', { page })
      left.assertStatus(303)
      assert.equal(left.header('location'), location)
      const [cookie, ...others] = sent(left)
      assert.isEmpty(others)
      assert.match(cookie, /=; Max-Age=0; Path=\/;/)
    }
    const { secrets } = await pageProps(client, session, `/lists/${list}`)
    assert.isNotNull(secrets)
    const stranger = await client.delete('/neutral-view').cookies(copiesOf(browser)).redirects(0)
    assert.isEmpty(sent(stranger))
  })

  test('LST-9 the neutral view ends with the session, and not with a late answer', async ({
    assert,
    client,
  }) => {
    const { zoe: session, list } = await scene(client)
    const browser = await enterNeutralView(client, session, `/lists/${list}`)
    const send = managerApi(client, browser)
    const left = await send('post', '/logout')
    left.assertStatus(303)
    assert.match(sent(left)[0], /=; Max-Age=0;/)
    // The answer to a request of the closed session can arrive after a new one has entered.
    const late = await client
      .get('/')
      .cookies(browser)
      .redirects(0)
    assert.isEmpty(sent(late))
    // The next session starts in the ordinary view, however the former one ended.
    const token = await createDemoLogin(zoe.name)
    const signedIn = await client.get(`/dev-login/${token}`).cookies(copiesOf(browser)).redirects(0)
    signedIn.assertStatus(302)
    assert.match(sent(signedIn)[0], /=; Max-Age=0;/)
  })
})
