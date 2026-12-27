import type { RequestListener } from 'node:http'
import { setTimeout as pause } from 'node:timers/promises'
import app from '@adonisjs/core/services/app'
import limiter from '@adonisjs/limiter/services/main'
import db from '@adonisjs/lucid/services/db'
import type { ApiClient, ApiResponse } from '@japa/api-client'
import { test } from '@japa/runner'
import { demoPeople } from '#services/demo_account'
import { LinkReader } from '#services/link_reader'
import { deliverPushes, pushAfterCommit, stopPushes } from '#services/push'
import { enterNeutralView } from '#tests/helpers/browser'
import { giftScene } from '#tests/helpers/gifts'
import { appoint, makePerson, openAccount, pageProps, visit } from '#tests/helpers/lists'
import { clearPreviews, current, holdDeadlines, logged, open } from '#tests/helpers/link_previews'
import { siteAddress } from '#tests/helpers/link_site'
import {
  accountOf,
  answers,
  bodyOf,
  center,
  endpoints,
  giveKeys,
  makeBrowser,
  rows,
  subscribe,
} from '#tests/helpers/notifications'
import { managerApi, managerSession } from '#tests/helpers/managers'
import { makeReservation } from '#tests/helpers/reservations'
import { comparable } from '#tests/helpers/surprises'
import { makeWish, wishForm } from '#tests/helpers/wishes'

const [admin, lea, paul, zoe] = demoPeople

/** The push service: keeps what it is given, and answers `status`. */
function pushService(status = 201) {
  const received: { path: string; body: Buffer; headers: Record<string, unknown> }[] = []
  const answer: RequestListener = async (request, response) => {
    received.push({ path: request.url!, headers: request.headers, body: await bodyOf(request) })
    response.writeHead(status).end()
  }
  return { received, answer }
}

/** One more session of this Person. */
async function deviceOf(client: ApiClient, person: (typeof demoPeople)[number]) {
  const cookies = await managerSession(client, person)
  return { cookies, send: managerApi(client, cookies) }
}

/** Waits for the first request to reach the site. */
async function reached(site: { requests: unknown[] }) {
  const deadline = Date.now() + 1500
  while (!site.requests.length) {
    if (Date.now() > deadline) throw new Error('No push was sent')
    await pause(5)
  }
}

test.group('Push', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await stopPushes()
      await db.from('reservations').delete()
      await clearPreviews()
    }
    await clear()
    const takeKeys = giveKeys()
    return async () => {
      takeKeys()
      await clear()
    }
  })

  test('NTF-5 for each type, what is encrypted for the push is exactly the generic text and the address of the center', async ({
    assert,
    client,
  }) => {
    const { received, answer } = pushService()
    await open(answer)
    const { boss, owner, giver, group: rives, list } = await giftScene(client)
    await db.table('group_people').insert({ group_id: rives, person_id: admin.id })
    const browser = await subscribe(giver)
    const reserved = async (title: string) => {
      const id = await makeWish(list, title)
      return { id, reservation: await makeReservation(paul.id, id) }
    }
    const [changed, taken, had, freed] = [
      await reserved('CANARY changed'),
      await reserved('CANARY withdrawn'),
      await reserved('CANARY received'),
      await reserved('CANARY released'),
    ]
    const actions: Record<string, () => PromiseLike<ApiResponse>> = {
      wish_changed: () => owner.send('put', `/wishes/${changed.id}`, wishForm({ title: 'CANARY' })),
      wish_withdrawn: () => owner.send('delete', `/wishes/${taken.id}`),
      wish_received: () => owner.send('put', `/wishes/${had.id}/received`, { isReceived: true }),
      reservation_released: () => boss.send('delete', `/reservations/${freed.reservation}`),
      manager_added: () => owner.send('post', '/me/managers', { personIds: [paul.id] }),
    }
    for (const [type, act] of Object.entries(actions)) {
      await limiter.clear()
      received.length = 0
      await answers(200, act())
      await deliverPushes()
      assert.lengthOf(received, 1, type)
      const [{ path, body, headers }] = received as [(typeof received)[number]]
      assert.equal(path, browser.path)
      assert.deepEqual(JSON.parse(browser.read(body)), {
        text: 'Gifts : tu as du nouveau',
        url: '/notifications',
      })
      assert.notInclude(JSON.stringify(headers), 'CANARY')
      assert.equal(headers['content-encoding'], 'aes128gcm')
      const kept = await rows()
      assert.equal(kept.at(-1)!.type, type)
    }
  })

  test('NTF-6 a push that fails changes neither the action nor its answer, and an ended subscription is removed', async ({
    assert,
    client,
  }) => {
    const { owner, giver, list } = await giftScene(client)
    const act = async () => {
      const wish = await makeWish(list, 'Écharpe')
      await makeReservation(paul.id, wish)
      const response = await owner.send('put', `/wishes/${wish}`, wishForm({ title: 'Rouge' }))
      const { title } = await db.from('wishes').where('id', wish).firstOrFail()
      return { ...comparable(response), title }
    }
    const without = await act()
    const failures: Record<string, { answer: RequestListener; kept: boolean }> = {
      'refused': { answer: pushService(500).answer, kept: true },
      'redirected': {
        answer: (_, response) =>
          response.writeHead(307, { location: 'https://images.test/elsewhere' }).end(),
        kept: true,
      },
      'cut': { answer: (request) => request.socket.destroy(), kept: true },
      'unknown (404)': { answer: pushService(404).answer, kept: false },
      'gone (410)': { answer: pushService(410).answer, kept: false },
    }
    for (const [failure, { answer, kept }] of Object.entries(failures)) {
      const { connections } = await open(answer)
      await limiter.clear()
      const { endpoint } = await subscribe(giver)
      assert.deepEqual(await act(), without, failure)
      await deliverPushes()
      assert.deepEqual(connections, [siteAddress], failure)
      assert.deepEqual(await endpoints(), kept ? [endpoint] : [], failure)
    }
    assert.lengthOf(await rows(), 6)
  })

  test('A push service that never answers is given up, and the action does not wait for it', async ({
    assert,
    client,
  }) => {
    const { owner, giver, list } = await giftScene(client)
    const site = await open(() => {})
    await subscribe(giver)
    const wish = await makeWish(list, 'Écharpe')
    await makeReservation(paul.id, wish)
    const deadlines = holdDeadlines()
    const response = await owner.send('put', `/wishes/${wish}`, wishForm({ title: 'Rouge' }))
    response.assertStatus(200)
    assert.isEmpty(site.connections)

    const lines = await logged(async () => {
      const delivery = deliverPushes()
      await reached(site)
      assert.deepEqual(deadlines.durations, [10_000])
      deadlines.expire()
      await delivery
    })
    assert.lengthOf(await endpoints(), 1)
    assert.isTrue(lines.some((line) => line.includes('Unable to send a push')))
    // The address of a subscription is a key to the device.
    assert.isFalse(lines.some((line) => line.includes('/push/')))
  })

  test('Only a few pushes are sent at once', async ({ assert, client }) => {
    const { owner, papy, group: rives, list } = await giftScene(client)
    const waiting: (() => void)[] = []
    let most = 0
    await open((_, response) => {
      waiting.push(() => response.writeHead(201).end())
      most = Math.max(most, waiting.length)
    })
    for (let rank = 0; rank < 6; rank++) {
      const managerId = await makePerson(`Proche ${rank}`, [rives])
      await openAccount(managerId)
      await appoint(managerId, papy)
      // Only the demo People sign in here: each of these gets the session of one of them.
      const { endpoint } = await subscribe(await deviceOf(client, paul))
      const accountId = await accountOf(managerId)
      const device = db.from('push_subscriptions').where({ endpoint })
      const { session_id: id } = await device.clone().select('session_id').firstOrFail()
      await db.from('sessions').where({ id }).update({ user_id: accountId })
      await device.update({ account_id: accountId })
    }
    const wish = await makeWish(list, 'Loupe')
    await makeReservation(papy, wish)
    await owner.send('put', `/wishes/${wish}`, wishForm({ title: 'Grande loupe' }))
    let done = false
    const delivery = deliverPushes().then(() => (done = true))
    let sent = 0
    const deadline = Date.now() + 10_000
    while (!done) {
      // Without an end, this loop would outlive the test and keep the whole run alive.
      if (Date.now() > deadline) throw new Error('The pushes never end')
      await pause(50)
      sent += waiting.length
      waiting.splice(0).forEach((answer) => answer())
    }
    await delivery
    assert.equal(sent, 6)
    assert.equal(most, 4)
  })

  test('An Account whose devices never answer delays no one else', async ({ assert, client }) => {
    const { owner, giver, member, list } = await giftScene(client)
    const arrived: string[] = []
    await open((request, response) => {
      arrived.push(request.url!)
      if (request.url === quick.path) response.writeHead(201).end()
    })
    const quick = await subscribe(member)
    const slow = [await subscribe(giver)]
    for (let device = 0; device < 5; device++)
      slow.push(await subscribe(await deviceOf(client, paul)))
    for (const giverId of [paul.id, zoe.id]) {
      const wish = await makeWish(list, 'Écharpe')
      await makeReservation(giverId, wish)
      await owner.send('put', `/wishes/${wish}`, wishForm({ title: 'Rouge' }))
    }
    const delivery = deliverPushes()
    // Far less than the ten seconds after which a device is given up.
    const deadline = Date.now() + 3000
    while (!arrived.includes(quick.path) && Date.now() < deadline) await pause(5)
    await pause(100)
    assert.include(arrived, quick.path)
    assert.lengthOf(
      arrived.filter((path) => slow.some((browser) => browser.path === path)),
      1
    )
    await stopPushes()
    await delivery
  })

  test('NTF-7 a push that waited for its turn is not sent to a device {what} in the meantime')
    .with([
      { what: 'in the neutral view' },
      { what: 'signed out' },
      { what: 'that said no' },
      { what: 'that changed Account' },
    ])
    .run(async ({ assert, client }, { what }) => {
      const { owner, giver, member, list } = await giftScene(client)
      const arrived: string[] = []
      const waiting: (() => void)[] = []
      const site = await open((request, response) => {
        arrived.push(request.url!)
        waiting.push(() => response.writeHead(201).end())
      })
      const devices = [giver, await deviceOf(client, paul)]
      const browsers = [await subscribe(devices[0]!), await subscribe(devices[1]!)]
      const wish = await makeWish(list, 'Écharpe')
      await makeReservation(paul.id, wish)
      await owner.send('put', `/wishes/${wish}`, wishForm({ title: 'Rouge' }))
      const delivery = deliverPushes()
      await reached(site)
      await pause(50)
      assert.lengthOf(arrived, 1)

      // The first one is slow to answer: the other one waits.
      const rank = browsers.findIndex(({ path }) => path !== arrived[0])
      const [device, browser] = [devices[rank]!, browsers[rank]!]
      if (what === 'in the neutral view')
        await enterNeutralView(client, device.cookies, `/lists/${list}`)
      else if (what === 'signed out') await answers(303, device.send('post', '/logout'))
      else if (what === 'that said no')
        await answers(200, device.send('delete', '/push-subscriptions'))
      else await subscribe(member, browser)
      waiting[0]!()
      await delivery
      assert.lengthOf(arrived, 1)
    })

  test('NTF-7 a push is not sent to a device {what} while the name of its service is resolved')
    .with([{ what: 'in the neutral view' }, { what: 'signed out' }])
    .run(async ({ assert, client }, { what }) => {
      const { owner, giver, list } = await giftScene(client)
      const resolution = Promise.withResolvers<string[]>()
      let held = false
      const { received, answer } = pushService()
      const site = await open(answer, {
        hosts: { 'boutique.test': () => (held ? resolution.promise : [siteAddress]) },
      })
      await subscribe(giver)
      const wish = await makeWish(list, 'Écharpe')
      await makeReservation(paul.id, wish)
      await owner.send('put', `/wishes/${wish}`, wishForm({ title: 'Rouge' }))
      held = true
      site.lookups.length = 0
      const delivery = deliverPushes()
      const deadline = Date.now() + 1500
      while (!site.lookups.length && Date.now() < deadline) await pause(5)
      assert.deepEqual(site.lookups, ['boutique.test'])

      if (what === 'signed out') await answers(303, giver.send('post', '/logout'))
      else await enterNeutralView(client, giver.cookies, `/lists/${list}`)
      resolution.resolve([siteAddress])
      const lines = await logged(() => delivery)
      assert.isEmpty(received)
      assert.isEmpty(site.requests)
      // It went as far as the connection, to the checked address: only the request is given up.
      assert.deepEqual(site.connections, [siteAddress])
      assert.notInclude(lines.join('\n'), 'Unable to send a push')
    })

  test('A device in the neutral view when it happens never gets that push, even once out of it', async ({
    assert,
    client,
  }) => {
    const { received, answer } = pushService()
    await open(answer)
    const { owner, giver, list } = await giftScene(client)
    const [neutral, other] = [await subscribe(giver), await deviceOf(client, paul)]
    const ordinary = await subscribe(other)
    const change = async () => {
      const wish = await makeWish(list, 'Écharpe')
      await makeReservation(paul.id, wish)
      await owner.send('put', `/wishes/${wish}`, wishForm({ title: 'Rouge' }))
    }
    const paths = () => received.map(({ path }) => path)
    const cookies = await enterNeutralView(client, giver.cookies, `/lists/${list}`)
    await change()
    await answers(303, managerApi(client, cookies)('delete', '/neutral-view', { page: '/' }))
    await deliverPushes()
    assert.deepEqual(paths(), [ordinary.path])

    // The next one is for both.
    await limiter.clear()
    await change()
    await deliverPushes()
    assert.sameMembers(paths(), [ordinary.path, ordinary.path, neutral.path])
  })

  test('An Account gets one push every ten minutes at most', async ({ assert, client }) => {
    const { received, answer } = pushService()
    await open(answer)
    const { owner, giver, member, list } = await giftScene(client)
    const [browser, other] = [await subscribe(giver), await subscribe(member)]
    const change = async (giverId: string) => {
      const wish = await makeWish(list, 'Écharpe')
      await makeReservation(giverId, wish)
      await owner.send('put', `/wishes/${wish}`, wishForm({ title: 'Rouge' }))
      await deliverPushes()
    }
    await change(paul.id)
    await change(paul.id)
    await change(zoe.id)
    assert.deepEqual(
      received.map(({ path }) => path),
      [browser.path, other.path]
    )
    assert.lengthOf(await rows(), 3)
  })

  test('An action that is undone sends no push, even with the next one', async ({
    assert,
    client,
  }) => {
    const { received, answer } = pushService()
    await open(answer)
    const { giver, owner } = await giftScene(client)
    const [undone, done] = [await subscribe(giver), await subscribe(owner)]
    const [givers, owners] = [await accountOf(paul.id), await accountOf(lea.id)]
    const trx = await db.transaction()
    await pushAfterCommit(trx, [givers])
    await trx.rollback()
    await db.transaction(async (next) => pushAfterCommit(next, [owners]))
    await deliverPushes()
    const paths = received.map(({ path }) => path)
    assert.notInclude(paths, undone.path)
    assert.deepEqual(paths, [done.path])
  })

  test('The Recipient who manages the giver gets no push, and the others do', async ({
    assert,
    client,
  }) => {
    const { received, answer } = pushService()
    await open(answer)
    const { owner, giver, papy, list } = await giftScene(client)
    await subscribe(owner)
    const browser = await subscribe(giver)
    const wish = await makeWish(list, 'Loupe')
    await makeReservation(papy, wish)
    await owner.send('put', `/wishes/${wish}`, wishForm({ title: 'Grande loupe' }))
    await deliverPushes()
    assert.deepEqual(
      received.map(({ path }) => path),
      [browser.path]
    )
  })

  test('NTF-7 signing out, closing the other sessions, removing a device or an Account ends their subscriptions', async ({
    assert,
    client,
  }) => {
    await open(pushService().answer)
    const { boss, giver } = await giftScene(client)
    const device = () => deviceOf(client, paul)
    const kept = await subscribe(giver)
    const second = await device()
    const left = await subscribe(second)
    assert.sameMembers(await endpoints(), [kept.endpoint, left.endpoint])

    await answers(303, second.send('post', '/logout'))
    assert.deepEqual(await endpoints(), [kept.endpoint])

    await subscribe(await device())
    await answers(200, giver.send('delete', '/me/sessions'))
    assert.deepEqual(await endpoints(), [kept.endpoint])

    await subscribe(await device())
    const accountId = await accountOf(paul.id)
    const passkeys = ['first', 'second'].map((id) => ({
      id: `019b3f42-8500-7010-8000-0000000000${id === 'first' ? 'a1' : 'a2'}`,
      account_id: accountId,
      credential_id: id,
      public_key: 'none',
      counter: 0,
      transports: '[]',
      label: id,
    }))
    await db.table('passkeys').multiInsert(passkeys)
    await answers(200, giver.send('delete', `/me/devices/${passkeys[0]!.id}`))
    assert.deepEqual(await endpoints(), [kept.endpoint])

    const removed = await boss.send('delete', `/admin/people/${paul.id}`, { name: paul.name })
    removed.assertStatus(200)
    assert.isEmpty(await endpoints())
  })

  test('A device that changes Account gets nothing more for the former one', async ({
    assert,
    client,
  }) => {
    const { received, answer } = pushService()
    await open(answer)
    const { owner, giver, member, list } = await giftScene(client)
    const browser = await subscribe(giver)
    await subscribe(member, browser)
    assert.deepEqual(await endpoints(), [browser.endpoint])
    const [row] = await db.from('push_subscriptions')
    assert.equal(row.account_id, await accountOf(zoe.id))

    const wish = await makeWish(list, 'Écharpe')
    await makeReservation(paul.id, wish)
    await owner.send('put', `/wishes/${wish}`, wishForm({ title: 'Rouge' }))
    await deliverPushes()
    assert.isEmpty(received)

    // A session that ran out, or that is next to the Recipient, gets nothing either.
    const changeFor = async () => {
      const other = await makeWish(list, 'Théière')
      await makeReservation(zoe.id, other)
      await owner.send('put', `/wishes/${other}`, wishForm({ title: 'Rouge' }))
      await deliverPushes()
    }
    const session = db.from('sessions').where('id', row.session_id)
    await session.clone().update({ neutral_entry: 'entry' })
    await changeFor()
    assert.isEmpty(received)
    const { expires_at: expiry } = await session.clone().firstOrFail()
    await session.clone().update({ neutral_entry: null, expires_at: new Date(Date.now() - 1000) })
    await changeFor()
    assert.isEmpty(received)
    await session.clone().update({ expires_at: expiry })
    await changeFor()
    assert.lengthOf(received, 1)
  })

  test('A session keeps its last subscription only, until it is taken back', async ({
    assert,
    client,
  }) => {
    await open(pushService().answer)
    const { giver, member } = await giftScene(client)
    const offer = async () => {
      const { push } = await center(client, giver)
      return push!
    }
    const other = await subscribe(member)
    await subscribe(giver)
    const last = await subscribe(giver)
    await subscribe(giver, last)
    assert.sameMembers(await endpoints(), [last.endpoint, other.endpoint])
    assert.propertyVal(await offer(), 'subscribed', true)
    await answers(200, giver.send('delete', '/push-subscriptions'))
    assert.deepEqual(await endpoints(), [other.endpoint])
    assert.propertyVal(await offer(), 'subscribed', false)
  })

  test('NTF-10 without VAPID keys, no push is offered and nothing fails', async ({
    assert,
    client,
  }) => {
    const { connections, lookups } = await open(pushService().answer)
    const { owner, giver, list } = await giftScene(client)
    const browser = await subscribe(giver)
    const offers = async () => {
      const pages = ['/notifications', '/me'].map((path) => pageProps(client, giver.cookies, path))
      const found = await Promise.all(pages)
      return found.map(({ push }) => push)
    }
    for (const offer of await offers()) assert.isObject(offer)
    const takeKeys = giveKeys()
    takeKeys()
    lookups.length = 0

    assert.deepEqual(await offers(), [null, null])
    const refused = await giver.send('post', '/push-subscriptions', browser.subscription)
    refused.assertStatus(404)
    const wish = await makeWish(list, 'Écharpe')
    await makeReservation(paul.id, wish)
    const lines = await logged(async () => {
      const done = await owner.send('put', `/wishes/${wish}`, wishForm({ title: 'Rouge' }))
      done.assertStatus(200)
      await deliverPushes()
    })
    assert.lengthOf(await rows(), 1)
    assert.isEmpty([...connections, ...lookups])
    assert.isFalse(lines.some((line) => line.includes('Unable')))
  })

  test('NTF-12 a subscription in http or to a private address is refused; a name that became private is not contacted', async ({
    assert,
    client,
  }) => {
    const addresses = { 'boutique.test': [siteAddress] }
    const { received, answer } = pushService()
    const site = await open(answer, {
      hosts: {
        'boutique.test': () => addresses['boutique.test'],
        'prive.test': () => ['10.0.0.8'],
        'mixte.test': () => [siteAddress, '127.0.0.1'],
        'inconnu.test': () => Promise.reject(new Error('ENOTFOUND')),
      },
    })
    const { owner, giver, list } = await giftScene(client)
    const refused = [
      'http://boutique.test/push',
      'https://boutique.test:8443/push',
      'https://me:pass@boutique.test/push',
      'https://prive.test/push',
      'https://mixte.test/push',
      'https://inconnu.test/push',
      'https://localhost/push',
      'https://192.168.1.10/push',
      'https://[::1]/push',
      'ftp://boutique.test/push',
      'not a link',
    ]
    const responses = []
    for (const endpoint of refused) {
      const { subscription } = makeBrowser('https://boutique.test/push')
      responses.push(await giver.send('post', '/push-subscriptions', { ...subscription, endpoint }))
    }
    for (const response of responses) {
      response.assertStatus(422)
      assert.deepEqual(response.body(), responses[0]!.body())
    }
    assert.isEmpty(await endpoints())

    const browser = await subscribe(giver)
    const wish = await makeWish(list, 'Écharpe')
    await makeReservation(paul.id, wish)
    const change = async (title: string) => {
      await limiter.clear()
      await owner.send('put', `/wishes/${wish}`, wishForm({ title }))
      await deliverPushes()
    }
    addresses['boutique.test'] = ['192.168.1.10']
    await change('Rouge')
    assert.isEmpty(site.connections)
    assert.deepEqual(await endpoints(), [browser.endpoint])
    addresses['boutique.test'] = [siteAddress]
    await change('Bleue')
    assert.lengthOf(received, 1)
  })

  test('A subscription with unusable keys is refused, and a neutral browser gets one refusal', async ({
    assert,
    client,
  }) => {
    const { lookups } = await open(pushService().answer)
    const { giver, list } = await giftScene(client)
    const { subscription } = makeBrowser()
    for (const keys of [
      undefined,
      {},
      { ...subscription.keys, auth: 'court' },
      { ...subscription.keys, p256dh: 'A'.repeat(87) },
      { ...subscription.keys, p256dh: subscription.keys.p256dh.slice(1) },
    ])
      await answers(422, giver.send('post', '/push-subscriptions', { ...subscription, keys }))

    await subscribe(giver)
    lookups.length = 0
    await visit(client, giver.cookies, `/lists/${list}?view=neutral`)
    const refusals = [
      await giver.send('post', '/push-subscriptions', subscription),
      await giver.send('post', '/push-subscriptions', {}),
      await giver.send('delete', '/push-subscriptions'),
      await giver.send('post', '/notifications/read'),
    ]
    for (const response of refusals) {
      response.assertStatus(409)
      assert.deepEqual(response.body(), refusals[0]!.body())
    }
    assert.isEmpty(lookups)
    assert.lengthOf(await endpoints(), 1)
  })

  test('A late failure of a push stops nothing, and the end of the server gives the pushes up', async ({
    assert,
    client,
  }) => {
    const { owner, giver, list } = await giftScene(client)
    const site = await open(() => {})
    await subscribe(giver)
    const act = async () => {
      const wish = await makeWish(list, 'Écharpe')
      await makeReservation(paul.id, wish)
      await limiter.clear()
      return owner.send('put', `/wishes/${wish}`, wishForm({ title: 'Rouge' }))
    }
    const failures: unknown[] = []
    const note = (error: unknown) => failures.push(error)
    process.on('unhandledRejection', note)
    try {
      await answers(200, act())
      const delivery = deliverPushes()
      await reached(site)
      // Not `once` of Node: a connection cut short is an error there, and is what is expected here.
      const { socket } = site.requests[0]!
      const closed = new Promise((resolve) => socket.once('close', resolve))
      await stopPushes()
      await Promise.all([delivery, closed])

      app.container.swap(LinkReader, () => {
        throw new Error('No reader')
      })
      await answers(200, act())
      await deliverPushes()
      await pause(20)
      assert.isEmpty(failures)
      assert.equal(current.site, site)
    } finally {
      process.off('unhandledRejection', note)
    }
  })

  test(
    'A push that waits for the database gives its place back at the time limit, and never leaves: {when}'
  )
    .with([{ when: 'before it is sent' as const }, { when: 'once refused' as const }])
    .run(async ({ assert, client }, { when }) => {
      const { owner, giver, list } = await giftScene(client)
      // The only connection of the application to its database, busy until the test ends it.
      let busy: Awaited<ReturnType<typeof db.transaction>> | undefined
      let held = false
      const hold = async () => {
        if (held && !busy) busy = await db.transaction()
      }
      const site = await open(
        async (_, response) => {
          if (when === 'once refused') await hold()
          response.writeHead(410).end()
        },
        {
          hosts: {
            'boutique.test': async () => {
              if (when === 'before it is sent') await hold()
              return [siteAddress]
            },
          },
        }
      )
      await subscribe(giver)
      await subscribe(await deviceOf(client, paul))
      const wish = await makeWish(list, 'Écharpe')
      await makeReservation(paul.id, wish)
      await answers(200, owner.send('put', `/wishes/${wish}`, wishForm({ title: 'Rouge' })))
      site.lookups.length = 0
      held = true
      const failures: unknown[] = []
      const note = (error: unknown) => failures.push(error)
      process.on('unhandledRejection', note)
      const deadlines = holdDeadlines()
      const sent = when === 'once refused' ? 1 : 0
      try {
        const delivery = deliverPushes()
        const deadline = Date.now() + 1500
        while (site.connections.length <= sent - 1 || !busy) {
          if (Date.now() > deadline) throw new Error('The push never got there')
          await pause(5)
        }
        await pause(100)
        assert.lengthOf(site.lookups, 1)
        deadlines.expire(0)
        // The other device of the same Account has its turn, though the database still answers nothing.
        while (site.lookups.length < 2 && Date.now() < deadline + 1500) await pause(5)
        assert.lengthOf(site.lookups, 2)
        await pause(100)
        deadlines.expire(1)
        await busy.rollback()
        await delivery
        await pause(50)
        assert.lengthOf(site.requests, sent)
        assert.isEmpty(failures)
      } finally {
        if (busy && !busy.isCompleted) await busy.rollback()
        process.off('unhandledRejection', note)
      }
    })
})
