import { mock } from 'node:test'
import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import AccountMiddleware from '#middleware/account_middleware'
import { createDemoLogin, demoPeople } from '#services/demo_account'
import { accountMarkerCookie } from '#services/account_marker'
import { neutralViewCookie } from '#services/neutral_view'
import { cookieJar } from '#tests/helpers/browser'
import { managerSession } from '#tests/helpers/managers'
import { makeGroup, makeList, makePerson } from '#tests/helpers/lists'
import { makeWish } from '#tests/helpers/wishes'
import { clearPeople, makeReservation } from '#tests/helpers/reservations'

const [admin, lea, paul, zoe] = demoPeople
const day = 24 * 60 * 60 * 1000
const refusal = 'La vue neutre est activée dans ce navigateur : rien n’a changé.'

type Handle = AccountMiddleware['handle']

/** Zoé reads the List of Léa, where Papy gives one of the two Wishes. */
async function scene(client: ApiClient) {
  await managerSession(client, admin)
  await managerSession(client, lea)
  await managerSession(client, paul)
  const browser = cookieJar(client, await managerSession(client, zoe))
  const group = await makeGroup('Rives', lea.id, paul.id, zoe.id)
  const papy = await makePerson('Papy', [group])
  const list = await makeList(lea.id, [group])
  const wish = await makeWish(list, 'Théière')
  await makeReservation(papy, wish)
  const free = await makeWish(list, 'Canne')
  return { browser, list: `/lists/${list}`, wish: `/wishes/${wish}`, free: `/wishes/${free}` }
}

/**
 * The neutral view alone can refuse the gift of the free Wish. The taken one would be refused anyway:
 * only the message tells that the answer does not name its giver.
 */
async function assertNoGift(browser: ReturnType<typeof cookieJar>, wishes: string[]) {
  for (const wish of wishes) {
    const refused = await browser.send('post', `${wish}/reservation`)
    refused.assertStatus(409)
    refused.assertBody({ message: refusal })
  }
}

const copies = (cookies: Record<string, string>) =>
  Object.keys(cookies).filter((name) => name.startsWith(neutralViewCookie))

/** Runs `around` in place of what follows the check of the session, in every request. */
function aroundRequests(around: (next: () => unknown, path: string) => Promise<unknown>) {
  const handle = AccountMiddleware.prototype.handle
  mock.method(
    AccountMiddleware.prototype,
    'handle',
    function (this: AccountMiddleware, ...[ctx, next]: Parameters<Handle>) {
      return handle.call(this, ctx, async () => around(next, ctx.request.url()))
    }
  )
}

test.group('The neutral view of a session', (group) => {
  group.each.setup(async () => {
    await clearPeople()
    await limiter.clear()
    return async () => {
      mock.timers.reset()
      mock.restoreAll()
      await clearPeople()
    }
  })

  test('LST-9 the neutral view lasts as long as the session, however long no List is read', async ({
    assert,
    client,
  }) => {
    mock.timers.enable({ apis: ['Date'], now: new Date() })
    const { browser, list, wish } = await scene(client)
    const ordinary = await browser.open(list)
    assert.include(ordinary.page.text(), 'Papy')
    await browser.open(`${list}?view=neutral`)
    for (let month = 0; month < 14; month++) {
      mock.timers.tick(30 * day)
      const { path, page } = await browser.open('/me')
      page.assertStatus(200)
      assert.equal(path, '/me')
    }
    for (const address of [list, wish]) {
      const { path, page } = await browser.open(address)
      page.assertStatus(200)
      assert.equal(path, `${address}?view=neutral`)
      assert.notInclude(page.text(), 'Papy')
    }
  })

  test('LST-9 a neutral answer received after « Quitter » does not bring the neutral view back', async ({
    assert,
    client,
  }) => {
    const { browser, list } = await scene(client)
    await browser.open(`${list}?view=neutral`)
    const late = await browser.ask('get', `${list}?view=neutral`)
    late.assertStatus(200)
    const left = await browser.send('delete', '/neutral-view', { page: list })
    left.assertStatus(303)
    browser.receive(late)
    const { path, page } = await browser.open(list)
    assert.equal(path, list)
    assert.include(page.text(), 'Papy')
    assert.isEmpty(copies(browser.cookies()))
  })

  test('LST-9 the answer to a former « Quitter » does not end the neutral view entered since', async ({
    assert,
    client,
  }) => {
    const { browser, list } = await scene(client)
    const ordinary = await browser.ask('get', list)
    await browser.open(`${list}?view=neutral`)
    const left = await browser.ask('delete', '/neutral-view', { page: list })
    left.assertStatus(303)
    await browser.open(`${list}?view=neutral`)
    const held = copies(browser.cookies())
    assert.lengthOf(held, 1)
    browser.receive(left)
    browser.receive(ordinary)
    // The guard of the <head> still sees the neutral view, before the server is asked again.
    assert.deepEqual(copies(browser.cookies()), held)
    const { path, page } = await browser.open(list)
    assert.equal(path, `${list}?view=neutral`)
    assert.notInclude(page.text(), 'Papy')
  })

  test('LST-9 a browser that lost its copy gets it back, and no gift in the meantime', async ({
    assert,
    client,
  }) => {
    const { browser, list, wish, free } = await scene(client)
    await browser.open(`${list}?view=neutral`)
    const held = copies(browser.cookies())
    for (const address of [list, wish, '/me?tab=1', `${list}?view=neutral`]) {
      browser.forget(copies(browser.cookies()))
      const answer = await browser.ask('get', address)
      answer.assertStatus(302)
      assert.equal(answer.header('location'), address)
      assert.notInclude(answer.text(), 'Papy')
      const { path, page } = await browser.open(address)
      page.assertStatus(200)
      assert.equal(path, [list, wish].includes(address) ? `${address}?view=neutral` : address)
      assert.notInclude(page.text(), 'Papy')
      assert.deepEqual(copies(browser.cookies()), held)
    }
    browser.forget(held)
    await assertNoGift(browser, [free, wish])
    assert.lengthOf(await db.from('reservations'), 1)
  })

  test('LST-9 a slow request undoes neither the entry nor the exit made meanwhile: {change}')
    .with([{ change: 'entry' }, { change: 'exit' }])
    .run(async ({ assert, client }, { change }) => {
      const { browser, list } = await scene(client)
      if (change === 'exit') await browser.open(`${list}?view=neutral`)
      const [reached, released] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()]
      aroundRequests(async (next, path) => {
        const output = await next()
        if (path !== '/me') return output
        // The page is made; its session is still to be written back.
        reached.resolve()
        await released.promise
        return output
      })
      const slow = Promise.resolve(browser.ask('get', '/me'))
      await Promise.race([reached.promise, slow])
      if (change === 'entry') await browser.open(`${list}?view=neutral`)
      else await browser.send('delete', '/neutral-view', { page: list })
      released.resolve()
      const late = await slow
      late.assertStatus(200)
      browser.receive(late)
      const { path, page } = await browser.open(list)
      assert.equal(path, change === 'entry' ? `${list}?view=neutral` : list)
      assert.equal(page.text().includes('Papy'), change === 'exit')
    })

  test('LST-9 two tabs that enter at once share the same neutral view', async ({
    assert,
    client,
  }) => {
    const { browser, list, wish } = await scene(client)
    const both = Promise.withResolvers<void>()
    let arrived = 0
    aroundRequests(async (next) => {
      if (++arrived === 2) both.resolve()
      await both.promise
      return next()
    })
    const answers = await Promise.all(
      [list, wish].map((address) =>
        Promise.resolve(browser.ask('get', `${address}?view=neutral`)).finally(both.resolve)
      )
    )
    mock.restoreAll()
    assert.equal(arrived, 2)
    const [first, second] = answers.map((answer) => {
      answer.assertStatus(200)
      return copies(answer.cookies() as never)
    })
    assert.lengthOf(first, 1)
    assert.deepEqual(first, second)
  })

  test('LST-9 the neutral view stays in its browser, and ends with its session', async ({
    assert,
    client,
  }) => {
    const { browser, list } = await scene(client)
    const other = cookieJar(client, await managerSession(client, zoe))
    await browser.open(`${list}?view=neutral`)
    const elsewhere = await other.open(list)
    assert.equal(elsewhere.path, list)
    assert.include(elsewhere.page.text(), 'Papy')
    assert.isEmpty(copies(other.cookies()))
    // Closed from another device: this browser still holds its copy when Paul signs in.
    await db.from('sessions').where('id', browser.cookies()['gifts-session']).delete()
    assert.lengthOf(copies(browser.cookies()), 1)
    await browser.open(`/dev-login/${await createDemoLogin(paul.name)}`)
    assert.isEmpty(copies(browser.cookies()))
    const { path, page } = await browser.open(list)
    assert.equal(path, list)
    assert.include(page.text(), 'Papy')
  })

  test('LST-9 a session closed while a page is made shows no gift there: {page}')
    .with([{ page: 'list' }, { page: 'wish' }])
    .run(async ({ assert, client }, { page }) => {
      const { browser, list, wish } = await scene(client)
      const address = page === 'list' ? list : wish
      await browser.open(`${list}?view=neutral`)
      const { 'gifts-session': session } = browser.cookies()
      aroundRequests(async (next) => {
        await db.from('sessions').where('id', session).delete()
        return next()
      })
      const answer = await browser.ask('get', address)
      answer.assertStatus(302)
      assert.equal(answer.header('location'), `${address}?view=neutral`)
      assert.notInclude(answer.text(), 'Papy')
    })

  test('LST-9 the copy of a former neutral view goes, and the current one stays', async ({
    assert,
    client,
  }) => {
    const { browser: signedIn, list } = await scene(client)
    await signedIn.open(`${list}?view=neutral`)
    const [held] = copies(signedIn.cookies())
    const former = `${neutralViewCookie}-former`
    const browser = cookieJar(client, { ...signedIn.cookies(), [former]: '1' })
    const answer = await browser.ask('get', '/me')
    answer.assertStatus(302)
    const sent = [answer.header('set-cookie') ?? []].flat()
    const names = sent.map((cookie) => cookie.split('=')[0])
    assert.sameMembers(
      names.filter((name) => name.startsWith(neutralViewCookie)),
      [former, held]
    )
    browser.receive(answer)
    assert.deepEqual(copies(browser.cookies()), [held])
  })

  test('LST-9 a cookie without an entry does not bring back the neutral view one left', async ({
    assert,
    client,
  }) => {
    const { browser: signedIn, list } = await scene(client)
    await signedIn.open(`${list}?view=neutral`)
    const browser = cookieJar(client, { ...signedIn.cookies(), [neutralViewCookie]: '1' })
    // The answer that clears the copies is lost: the browser still sends them all.
    const left = await browser.ask('delete', '/neutral-view', { page: list })
    left.assertStatus(303)
    const { path, page } = await browser.open(list)
    assert.equal(path, list)
    assert.include(page.text(), 'Papy')
    // Kept, it would have the guard of the <head> ask for the page again and again.
    assert.isEmpty(copies(browser.cookies()))
  })

  test('LST-9 a cookie without an entry does not end the neutral view under way: {first}')
    .with([{ first: 'page' }, { first: 'gift' }])
    .run(async ({ assert, client }, { first }) => {
      const { browser: signedIn, list, wish, free } = await scene(client)
      await signedIn.open(`${list}?view=neutral`)
      const held = copies(signedIn.cookies())
      signedIn.forget(held)
      const browser = cookieJar(client, { ...signedIn.cookies(), [neutralViewCookie]: '1' })
      if (first === 'gift') {
        await assertNoGift(browser, [free, wish])
        assert.lengthOf(await db.from('reservations'), 1)
      }
      const { path, page } = await browser.open(list)
      assert.equal(path, `${list}?view=neutral`)
      assert.notInclude(page.text(), 'Papy')
      assert.deepEqual(copies(browser.cookies()), held)
    })

  test(
    'LST-9 a long address is asked again as it is, once the browser has its cookies back: {lost}'
  )
    .with([
      { lost: 'the copy', marker: false },
      { lost: 'the copy and the marker', marker: true },
    ])
    .run(async ({ assert, client }, { marker }) => {
      const { browser, list } = await scene(client)
      await browser.open(`${list}?view=neutral`)
      const held = copies(browser.cookies())
      const address = `/me?tab=${'a'.repeat(3000)}`
      browser.forget(marker ? [...held, accountMarkerCookie] : held)
      const { path, page } = await browser.open(address)
      page.assertStatus(200)
      assert.equal(path, address)
      assert.deepEqual(copies(browser.cookies()), held)
    })

  test('LST-9 a browser that lost its copy neither changes nor releases its own gift', async ({
    assert,
    client,
  }) => {
    const { browser, list, free } = await scene(client)
    const given = await browser.send('post', `${free}/reservation`)
    given.assertStatus(201)
    const mine = () => db.from('reservations').where('giver_person_id', zoe.id)
    const [before] = await mine()
    await browser.open(`${list}?view=neutral`)
    browser.forget(copies(browser.cookies()))
    const change = (method: 'put' | 'delete') =>
      browser.send(method, `/reservations/${before.id}`, { status: 'bought' })
    for (const method of ['put', 'delete'] as const) {
      const refused = await change(method)
      refused.assertStatus(409)
      refused.assertBody({ message: refusal })
      assert.deepEqual(await mine(), [before])
    }
    // Out of the neutral view, the same requests go through.
    await browser.send('delete', '/neutral-view', { page: list })
    const bought = await change('put')
    bought.assertStatus(200)
    assert.containSubset(await mine(), [{ id: before.id, status: 'bought' }])
    const released = await change('delete')
    released.assertStatus(200)
    assert.isEmpty(await mine())
  })
})
