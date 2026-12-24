import { randomUUID } from 'node:crypto'
import { mock } from 'node:test'
import type { ApiClient } from '@japa/api-client'
import type { Assert } from '@japa/assert'
import { test } from '@japa/runner'
import router from '@adonisjs/core/services/router'
import db from '@adonisjs/lucid/services/db'
import { demoPeople } from '#services/demo_account'
import { neutralViewCookie } from '#services/neutral_view'
import { sessionCookies } from '#tests/helpers/auth'
import { enterNeutralView } from '#tests/helpers/browser'
import { calledRoutes } from '#tests/helpers/called_routes'
import { appoint, pageProps, visit } from '#tests/helpers/lists'
import { adminPerson, memberPerson, managerApi, managerSession } from '#tests/helpers/managers'
import { makeReservation } from '#tests/helpers/reservations'
import { giftIds, prepareGifts, type GiftIds } from '#tests/helpers/two_worlds_gifts'
import { picture, sendImage, variantForm, wishForm } from '#tests/helpers/wishes'
import { observer, observeTwoWorlds } from './two_worlds.js'

// Another Account of the same Group.
const member = demoPeople[2]
const unknown = '019b3f42-8500-7010-8000-00000000dead'

// Reached without a session, by a link the Recipient does not hold, or before signing in.
const guestRoutes = [
  'health_checks.live',
  'sessions.create',
  'sessions.options',
  'sessions.store',
  'invitations.show',
  'recoveries.show',
  'devices.show',
  'dev_login.show',
  'one_time_links.options',
  'one_time_links.accept',
]

function missedRoutes(reads: boolean, admin = false) {
  const routes = Object.values(router.toJSON()).flat()
  return routes
    .filter(({ methods }) => methods.includes('GET') === reads)
    .map(({ name }) => name!)
    .filter((name) => !guestRoutes.includes(name) && !name.startsWith('fixtures.'))
    .filter((name) => (admin || !name.startsWith('admin/')) && !calledRoutes.has(name))
}

/** Every page and image the Recipient can ask for, with the status it answers. */
function pagesOf(ids: GiftIds, reader: string, admin = false) {
  const pages = new Map<string, number>()
  for (const path of ['/', '/my-lists', '/me', '/device']) pages.set(path, 200)
  for (const id of [ids.list, ids.draft, ids.archived, ids.doomed, ids.theirList])
    pages.set(`/lists/${id}`, 200)
  const wishes = [ids.free, ids.reserved, ids.bought, ids.chosen, ids.unshared, ids.old, ids.lost]
  for (const id of [...wishes, ids.theirs]) pages.set(`/wishes/${id}`, 200)
  for (const path of [`/lists/${ids.list}`, `/wishes/${ids.reserved}`])
    pages.set(`${path}?view=neutral`, 200)
  for (const [id, status] of [
    [ids.image, 200],
    [ids.variantImage, 200],
    [ids.keptImage, 404],
    [unknown, 404],
  ] as const)
    for (const size of [400, 1200]) pages.set(`/images/${id}/${size}`, status)
  if (admin) {
    for (const path of ['people', 'groups', `groups/${ids.group}`, `groups/${ids.otherGroup}`])
      pages.set(`/admin/${path}`, 200)
    for (const id of [reader, ids.giver, ids.gone, ids.ward]) pages.set(`/admin/people/${id}`, 200)
  }
  return pages
}

/** Freezes the clock of both worlds, so that no date can differ on its own. */
async function withFrozenClock<T>(run: () => Promise<T>) {
  mock.timers.enable({ apis: ['Date'], now: new Date() })
  try {
    return await run()
  } finally {
    mock.timers.reset()
  }
}

// The Recipients of docs/secrecy.md. The one with a sharing link comes with those links.
test('SEC-2 every page of {who} is the same whether gifts are reserved or not')
  .with([
    { who: 'the Recipient', person: memberPerson },
    { who: 'an Admin', person: adminPerson, admin: true },
    { who: 'the Manager of a giver', person: memberPerson, managed: true },
    {
      who: 'the Manager of a giver with an Account',
      person: memberPerson,
      managed: true,
      account: true,
    },
    {
      who: 'an Admin who manages a giver',
      person: adminPerson,
      admin: true,
      managed: true,
      account: true,
    },
  ])
  .run(async ({ assert, client }, { person, ...reader }) => {
    const ids = giftIds()
    await managerSession(client, person)
    await managerSession(client, member)
    const worlds = await withFrozenClock(() =>
      observeTwoWorlds(
        (world) => prepareGifts(world, ids, person.id, member.id, reader),
        async () => {
          const { observations, inspect } = observer(assert)
          const session = await managerSession(client, person)
          for (const [path, status] of pagesOf(ids, person.id, reader.admin)) {
            inspect(await client.get(path).cookies(session).accept('html'), status)
            if (!path.startsWith('/images')) inspect(await visit(client, session, path), status)
          }
          return observations
        },
        { fixedDraws: true }
      )
    )
    assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
    assert.deepEqual(missedRoutes(true, reader.admin), [])
  })

test(
  'SEC-3 every write of {who} answers and leaves the same pages whether gifts are reserved or not'
)
  .with([
    { who: 'the Recipient', person: memberPerson },
    { who: 'an Admin', person: adminPerson, admin: true },
    { who: 'the Manager of a giver', person: memberPerson, managed: true },
    {
      who: 'the Manager of a giver with an Account',
      person: memberPerson,
      managed: true,
      account: true,
    },
    {
      who: 'an Admin who manages a giver',
      person: adminPerson,
      admin: true,
      managed: true,
      account: true,
    },
  ])
  .run(async ({ assert, client }, { person, ...reader }) => {
    const ids = giftIds()
    await managerSession(client, person)
    await managerSession(client, member)
    const worlds = await withFrozenClock(() =>
      observeTwoWorlds(
        async (world) => {
          const clear = await prepareGifts(world, ids, person.id, member.id, reader)
          await addDevices(person.id)
          return clear
        },
        async (answered) => {
          const cookies = await managerSession(client, person)
          return writeEverything(assert, client, cookies, ids, person, reader, answered)
        },
        { fixedDraws: true }
      )
    )
    assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
    assert.deepEqual(missedRoutes(false, reader.admin), [])
  })

async function addDevices(personId: string) {
  const account = await db.from('accounts').where('person_id', personId).firstOrFail()
  await db.table('passkeys').insert(
    ['premier', 'second'].map((label) => ({
      id: `device-${label}`,
      account_id: account.id,
      credential_id: `credential-${label}`,
      public_key: Buffer.from([1]),
      counter: 0,
      transports: '[]',
      label,
    }))
  )
}

async function writeEverything(
  assert: Assert,
  client: ApiClient,
  cookies: Awaited<ReturnType<typeof managerSession>>,
  ids: GiftIds,
  person: (typeof demoPeople)[number],
  { admin = false, managed = false, account = false },
  answered: () => void
) {
  const { observations, inspect: observe } = observer(assert)
  const inspect: typeof observe = (response, expected) => {
    observe(response, expected)
    answered()
  }
  const pages = pagesOf(ids, person.id, admin)
  const reread = async () => {
    for (const [path, status] of pages) inspect(await visit(client, cookies, path), status)
  }
  const send = managerApi(client, cookies)
  const write = async (
    method: Parameters<typeof send>[0],
    path: string,
    body: object | undefined,
    status: number,
    gone: string[] = []
  ) => {
    const response = await send(method, path, body)
    inspect(response, status)
    for (const page of gone) {
      pages.set(page, 404)
      if (pages.has(`${page}?view=neutral`)) pages.set(`${page}?view=neutral`, 404)
    }
    await reread()
    return response
  }

  // What does not exist and what must stay unknown answer alike, before any look at the request.
  const mine = [ids.free, ids.reserved, ids.bought, ids.chosen, ids.unshared, ids.old, ids.lost]
  for (const id of [...mine, unknown])
    for (const body of [
      {},
      { variantId: ids.red },
      { variantId: 12 },
      { giverId: ids.giver },
      { giverId: ids.ward, variantId: ids.red },
      { giverId: 'x' },
    ])
      inspect(await send('post', `/wishes/${id}/reservation`, body), 404)
  for (const id of [
    ids.reservedGift,
    ids.boughtGift,
    ids.chosenGift,
    ids.unsharedGift,
    ids.oldGift,
    ids.lostGift,
    ids.withdrawnGift,
    unknown,
  ]) {
    for (const body of [{ status: 'bought' }, { variantId: ids.green }, { status: 'x' }, {}])
      inspect(await send('put', `/reservations/${id}`, body), 404)
    inspect(await send('delete', `/reservations/${id}`), 404)
  }
  await reread()

  // Leaving a neutral view one never enters leads back to the same page.
  await write('delete', '/neutral-view', { page: `/lists/${ids.list}` }, 303)

  // The Recipient gives to others like anyone else, also in the name of a Person they manage.
  for (const giverId of [person.id, ids.ward]) {
    await write('post', `/wishes/${ids.theirs}/reservation`, { giverId }, 201)
    const own = await db.from('reservations').where('giver_person_id', giverId).firstOrFail()
    await write('put', `/reservations/${own.id}`, { status: 'bought' }, 200)
    await write('delete', `/reservations/${own.id}`, {}, 200)
  }

  const list = `/lists/${ids.list}`
  for (const id of [ids.reserved, ids.bought, ids.chosen])
    await write('put', `/wishes/${id}/favorite`, { isFavorite: true }, 200)
  const wishIds = [ids.chosen, ids.bought, ids.reserved, ids.free]
  await write('put', `${list}/order`, { wishIds }, 200)
  await write('put', `${list}/order`, { wishIds: [ids.free] }, 409)
  const uploaded = await sendImage(client, cookies, await picture())
  const imageId = uploaded.body().id as string
  inspect(uploaded, 201)
  const images = (id: string) => [`/images/${id}/400`, `/images/${id}/1200`]
  const changed = wishForm({ title: 'Changée', imageId })
  await write('put', `/wishes/${ids.reserved}`, changed, 200, images(ids.image))
  await write('put', `/wishes/${ids.reserved}`, wishForm({ imageId: ids.image }), 422)
  await write('put', `/wishes/${ids.reserved}`, wishForm({ imageId: ids.keptImage }), 422)
  const variants = [variantForm('Verte', { id: ids.green }), variantForm('Jaune')]
  const without = wishForm({ title: 'Écharpe', variants })
  await write('put', `/wishes/${ids.chosen}`, without, 200, images(ids.variantImage))
  await write('put', `/wishes/${ids.chosen}`, wishForm({ title: 'Écharpe' }), 200)
  await write('put', `/wishes/${ids.bought}`, wishForm({ title: '' }), 422)
  await write('post', `${list}/wishes`, wishForm({ title: 'Nouveau' }), 201)
  for (const id of [ids.reserved, ids.bought, ids.chosen, ids.free])
    await write('delete', `/wishes/${id}`, {}, 200, [`/wishes/${id}`])

  const shown = { name: 'Brumefête', occasionOn: null }
  await write('put', list, { ...shown, groupIds: [ids.group, ids.otherGroup] }, 200)
  await write('put', list, { ...shown, groupIds: [] }, 200)
  await write('post', '/lists', { ...shown, groupIds: [ids.group], personId: person.id }, 201)
  const doomed = `/lists/${ids.doomed}`
  await write('delete', doomed, {}, 200, [doomed, `/wishes/${ids.lost}`])

  const look = { name: 'Orcelin Sureau', color: 'lilac', shape: 'shield' }
  await write('put', '/me', look, 200)
  await write('post', '/me/managers', { personIds: [member.id] }, 200)
  await write('delete', `/me/managers/${member.id}`, {}, 200)
  await write('delete', `/me/managed/${ids.ward}`, {}, 200)
  if (managed) await write('delete', `/me/managed/${ids.giver}`, {}, 200)
  await write('put', '/me/devices/device-premier', { name: 'Tablette' }, 200)
  await write('delete', '/me/devices/device-second', {}, 200)

  // Before an Admin deletes the givers, and their Reservations with them.
  const device = await write('post', '/me/devices', {}, 200)
  assert.match(device.body().code, /^[A-HJ-KM-NP-Z2-9]{10}$/)
  await write('delete', '/me/sessions', {}, 200)

  if (admin) {
    const group = `/admin/groups/${ids.group}`
    const giver = `/admin/people/${ids.giver}`
    const withGroup = { name: 'Nébuline', groupIds: [ids.group] }
    inspect(await send('post', '/admin/people', withGroup), 201)
    // A new Person gets an avatar drawn at random.
    await db.from('people').where('name', 'Nébuline').update({ color: 'rose', shape: 'arch' })
    await write('post', '/admin/groups', { name: 'Pervenche' }, 201)
    await write('put', giver, { name: 'Rosétoile', color: 'lime', shape: 'circle' }, 200)
    await write('post', `${giver}/managers`, { personIds: [person.id] }, 200)
    await write('delete', `${giver}/managers/${person.id}`, {}, 200)
    await write('post', `${giver}/groups`, { groupIds: [ids.otherGroup] }, 200)
    await write('post', `${giver}/link`, { kind: account ? 'recovery' : 'invitation' }, 201)
    await write('delete', `${giver}/link`, {}, 200)
    for (const isAdmin of [true, false])
      await write('put', `/admin/people/${member.id}/admin`, { isAdmin }, 200)
    const theirs = [`/lists/${ids.theirList}`, `/wishes/${ids.theirs}`]
    await write('delete', `${group}/people/${ids.giver}`, {}, 200, theirs)
    await write('post', `${group}/people`, { personIds: [ids.giver] }, 200)
    await write('put', group, { name: 'Rives du soir' }, 200)
    await write('delete', group, {}, 200, [group])
    await write('delete', giver, { name: 'Rosétoile' }, 200, [giver])
    await write('delete', `/admin/people/${ids.gone}`, { name: 'Fuselune' }, 200, [
      `/admin/people/${ids.gone}`,
    ])
  }

  const signedOut = await send('post', '/logout')
  inspect(signedOut, 303)
  signedOut.assertHeader('location', '/login')
  // The tests keep each session in a cookie named after its random id. The instance does not.
  const sessions = [cookies['gifts-session'], sessionCookies(signedOut)['gifts-session']]
  for (const { headers } of observations)
    if (Array.isArray(headers['set-cookie']))
      headers['set-cookie'] = headers['set-cookie'].map((cookie: string) => {
        const [, name, rest] = cookie.match(/^([^=]+)=[^;]*(.*)$/s)!
        return sessions.includes(name)
          ? `drawn-session-${sessions.indexOf(name)}=<value>${rest}`
          : cookie
      })
  return observations
}

// The ordinary page of the same readers holds the witnesses: see SEC-5.
test('The neutral view of {who} is the same whether gifts are reserved or not')
  .with([
    { who: 'a member', person: member },
    { who: 'an Admin', person: adminPerson, admin: true },
    { who: 'the Manager of a giver', person: member, manages: 'giver' },
    { who: 'the Manager of the Recipient', person: member, manages: 'recipient' },
  ])
  .run(async ({ assert, client }, { person, manages, ...reader }) => {
    const ids = giftIds()
    await managerSession(client, memberPerson)
    await managerSession(client, person)
    // An archived List only stays open to those who act for its Recipient.
    const archived = manages === 'recipient' ? 200 : 404
    const gifts = [ids.free, ids.reserved, ids.bought, ids.chosen]
    const pages = [
      ...['/', '/my-lists', `/lists/${ids.list}`].map((path) => [path, 200] as const),
      ...gifts.map((id) => [`/wishes/${id}`, 200] as const),
      [`/lists/${ids.archived}`, archived],
      [`/wishes/${ids.old}`, archived],
    ] as const
    const worlds = await withFrozenClock(() =>
      observeTwoWorlds(
        async (world) => {
          const clear = await prepareGifts(world, ids, memberPerson.id, person.id, reader)
          if (manages) await appoint(person.id, manages === 'giver' ? ids.giver : memberPerson.id)
          // This reader gives too: nothing says so either.
          if (world === 'B')
            await makeReservation(person.id, ids.free, {}, { title: 'CANARY-TITLE' })
          return clear
        },
        async () => {
          const { observations, inspect } = observer(assert)
          let browser = await managerSession(client, person)
          for (const view of ['view=neutral', 'view=unknown', 'view'])
            for (const [path, status] of pages) {
              const page = `${path}?${view}`
              const loaded = await client.get(page).cookies(browser).accept('html')
              inspect(loaded, status)
              // The first neutral page lets the browser know that it is in the neutral view.
              browser = { ...browser, ...sessionCookies(loaded) }
              const answer = await visit(client, browser, page)
              inspect(answer, status)
              if (status === 200 && /^\/(lists|wishes)/.test(path))
                assert.isNull(answer.body().props.secrets, page)
            }
          return observations
        },
        { fixedDraws: true }
      )
    )
    assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
  })

test('A browser in the neutral view gets no Secret at any address, nor in any answer: {who}')
  .with([
    { who: 'a member', person: member },
    { who: 'an Admin', person: adminPerson, admin: true },
    { who: 'the Manager of a giver', person: member, manages: 'giver' },
    { who: 'the Manager of the Recipient', person: member, manages: 'recipient' },
  ])
  .run(async ({ assert, client }, { person, manages, ...reader }) => {
    const ids = giftIds()
    await managerSession(client, memberPerson)
    await managerSession(client, person)
    const gifts = [ids.free, ids.reserved, ids.bought, ids.chosen]
    const pages = [`/lists/${ids.list}`, ...gifts.map((id) => `/wishes/${id}`)]
    const worlds = await withFrozenClock(() =>
      observeTwoWorlds(
        async (world) => {
          const clear = await prepareGifts(world, ids, memberPerson.id, person.id, reader)
          if (manages) await appoint(person.id, manages === 'giver' ? ids.giver : memberPerson.id)
          return clear
        },
        async (answered) => {
          const { observations, inspect: observe } = observer(assert)
          const inspect: typeof observe = (response, expected) => {
            observe(response, expected)
            answered()
          }
          const session = await managerSession(client, person)
          const browser = await enterNeutralView(client, session, pages[0])
          for (const page of pages) {
            const get = (address = page) => client.get(address).cookies(browser).redirects(0)
            inspect(await get().accept('html'), 302)
            inspect(await get().accept('html').header('Sec-Purpose', 'prefetch'), 302)
            inspect(await visit(client, browser, page), 302)
            inspect(await visit(client, browser, `${page}?page=2`), 302)
            const partial = { 'X-Inertia-Partial-Data': 'secrets' }
            for (const component of ['lists/show', 'wishes/show'])
              inspect(
                await get()
                  .header('X-Inertia', 'true')
                  .header('X-Inertia-Version', '1')
                  .header('X-Inertia-Partial-Component', component)
                  .headers(partial),
                302
              )
            const neutral = await visit(client, browser, `${page}?view=neutral`)
            inspect(neutral, 200)
            assert.isNull(neutral.body().props.secrets, page)
          }
          // A tab left on an ordinary page still knows its Wishes: no answer says more.
          const send = managerApi(client, browser)
          const refusals = []
          for (const id of gifts)
            for (const body of [{}, { giverId: ids.giver }, { variantId: ids.red }]) {
              const refused = await send('post', `/wishes/${id}/reservation`, body)
              inspect(refused, 409)
              refusals.push(refused.text())
            }
          assert.lengthOf(new Set(refusals), 1)
          for (const page of pages) inspect(await send('delete', '/neutral-view', { page }), 303)
          return observations
        },
        { fixedDraws: true }
      )
    )
    assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
    // Positive control: out of the neutral view, the same reader gets the gifts these answers lack.
    const clear = await prepareGifts('B', ids, memberPerson.id, person.id, reader)
    try {
      if (manages) await appoint(person.id, manages === 'giver' ? ids.giver : memberPerson.id)
      const session = await managerSession(client, person)
      for (const page of pages.filter((path) => !path.endsWith(ids.free))) {
        const { secrets } = await pageProps(client, session, page)
        const wishes = Object.values(secrets.wishes) as { reservation: object | null }[]
        assert.isTrue(
          wishes.some(({ reservation }) => reservation),
          page
        )
      }
    } finally {
      await clear()
    }
  })

test('The Recipient reads and changes the same whether their browser is in the neutral view or not', async ({
  assert,
  client,
}) => {
  const ids = giftIds()
  await managerSession(client, memberPerson)
  const gifts = [ids.free, ids.reserved, ids.bought, ids.chosen]
  let neutral = false
  const worlds = await withFrozenClock(() =>
    observeTwoWorlds(
      (world) => {
        neutral = world === 'B'
        return prepareGifts('B', ids, memberPerson.id, member.id)
      },
      async (answered) => {
        const { observations, inspect: observe } = observer(assert)
        const inspect: typeof observe = (response, expected) => {
          observe(response, expected)
          answered()
        }
        // Written by hand, as the Recipient never enters: this browser was in the neutral view of
        // someone else's List. The test encrypts what it sends: both worlds must draw for a cookie.
        const copy = neutral ? `${neutralViewCookie}-entry` : 'another-cookie'
        const browser = { ...(await managerSession(client, memberPerson)), [copy]: '1' }
        await db.from('sessions').update({ neutral_entry: neutral ? 'entry' : null })
        const send = managerApi(client, browser)
        for (const page of [`/lists/${ids.list}`, ...gifts.map((id) => `/wishes/${id}`)])
          for (const query of ['', '?view=neutral']) {
            inspect(
              await client
                .get(page + query)
                .cookies(browser)
                .accept('html'),
              200
            )
            inspect(await visit(client, browser, page + query), 200)
          }
        for (const id of [...gifts, unknown])
          inspect(await send('post', `/wishes/${id}/reservation`), 404)
        for (const id of [ids.reservedGift, ids.boughtGift, unknown]) {
          inspect(await send('put', `/reservations/${id}`, { status: 'bought' }), 404)
          inspect(await send('delete', `/reservations/${id}`), 404)
        }
        return observations
      },
      { fixedDraws: true }
    )
  )
  assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
})

test('SEC-5 the witnesses reach another member of the Group and never the Recipient', async ({
  assert,
  client,
}) => {
  const ids = giftIds()
  await managerSession(client, memberPerson)
  await managerSession(client, member)
  const shared = [`/lists/${ids.list}`, `/wishes/${ids.reserved}`, `/wishes/${ids.bought}`]
  const observe = (person: typeof memberPerson, witnessed: boolean) =>
    withFrozenClock(() =>
      observeTwoWorlds(
        (world) => prepareGifts(world, ids, memberPerson.id, member.id),
        async () => {
          const session = await managerSession(client, person)
          const secrets = await db.from('reservations').count('* as total').first()
          const observations = []
          for (const path of shared) {
            const page = await client.get(path).cookies(session).accept('html')
            const seen = page.text().includes('CANARY-')
            assert.equal(seen, witnessed && secrets.total > 0, path)
            observations.push({
              expected: 200,
              status: page.status(),
              headers: page.headers(),
              body: page.text(),
            })
          }
          return observations
        },
        { fixedDraws: true }
      )
    )
  const recipient = await observe(memberPerson, false)
  assert.deepEqual(recipient.withoutSecrets, recipient.withSecrets)
  const other = await observe(member, true)
  for (const index of shared.keys())
    assert.notEqual(other.withoutSecrets[index].body, other.withSecrets[index].body)
  const [list, reserved, bought] = other.withSecrets.map(({ body }) => body)
  assert.include(list, 'CANARY-GIVER')
  assert.include(list, 'CANARY-VARIANT')
  assert.include(reserved, 'CANARY-VARIANT')
  assert.include(bought, 'CANARY-GIVER')
})

test('SEC-6 the comparison fails on a route that leaks a counter', async ({ assert, client }) => {
  const ids = giftIds()
  await managerSession(client, memberPerson)
  await managerSession(client, member)
  const observe = (path: string) =>
    withFrozenClock(() =>
      observeTwoWorlds(
        (world) => prepareGifts(world, ids, memberPerson.id, member.id),
        async () => {
          const { observations, inspect } = observer(assert)
          const session = await managerSession(client, memberPerson)
          inspect(await visit(client, session, path), 200)
          return observations
        },
        { fixedDraws: true }
      )
    )
  const leaked = await observe(`/test/leaked-counter/${ids.list}`)
  assert.throws(() => assert.deepEqual(leaked.withoutSecrets, leaked.withSecrets))
  const honest = await observe(`/lists/${ids.list}`)
  assert.deepEqual(honest.withoutSecrets, honest.withSecrets)
})

test('SEC-6 the comparison fails on two different identifiers nobody expects', async ({
  assert,
  client,
}) => {
  const ids = giftIds()
  await managerSession(client, memberPerson)
  await managerSession(client, member)
  // Neither list exists: the two answers differ by this identifier alone.
  const observe = (shown: Record<'A' | 'B', string>) => {
    let path = ''
    return withFrozenClock(() =>
      observeTwoWorlds(
        (world) => {
          path = `/test/leaked-counter/${shown[world]}`
          return prepareGifts(world, ids, memberPerson.id, member.id)
        },
        async () => {
          const session = await managerSession(client, memberPerson)
          const { observations, inspect } = observer(assert)
          inspect(await visit(client, session, path), 200)
          return observations
        },
        { fixedDraws: true }
      )
    )
  }
  const [one, other] = [randomUUID(), randomUUID()]
  const different = await observe({ A: one, B: other })
  assert.throws(() => assert.deepEqual(different.withoutSecrets, different.withSecrets))
  const same = await observe({ A: one, B: one })
  assert.deepEqual(same.withoutSecrets, same.withSecrets)
})
