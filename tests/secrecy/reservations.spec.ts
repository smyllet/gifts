import { randomUUID } from 'node:crypto'
import type { ApiClient } from '@japa/api-client'
import type { Assert } from '@japa/assert'
import { test } from '@japa/runner'
import router from '@adonisjs/core/services/router'
import limiter from '@adonisjs/limiter/services/main'
import db from '@adonisjs/lucid/services/db'
import { demoPeople } from '#services/demo_account'
import { neutralViewCookie } from '#services/neutral_view'
import { sessionCookies } from '#tests/helpers/auth'
import { enterNeutralView } from '#tests/helpers/browser'
import { calledRoutes } from '#tests/helpers/called_routes'
import { openLinkSite, productData, shopPage } from '#tests/helpers/link_site'
import { appoint, makeList, pageProps, visit } from '#tests/helpers/lists'
import { adminPerson, memberPerson, managerApi, managerSession } from '#tests/helpers/managers'
import type { Card } from '#tests/helpers/gifts'
import { giveKeys, makeBrowser } from '#tests/helpers/notifications'
import { makeReservation } from '#tests/helpers/reservations'
import {
  giftIds,
  linkOf,
  makeGiftNotice,
  prepareGifts,
  reservationIds,
  surpriseIds,
  type GiftIds,
} from '#tests/helpers/two_worlds_gifts'
import { surpriseForm } from '#tests/helpers/surprises'
import {
  imageStatus,
  makeWish,
  picture,
  sendImage,
  variantForm,
  wishForm,
} from '#tests/helpers/wishes'
import { observer, observeTwoWorlds, withFrozenClock } from './two_worlds.js'

// Another Account of the same Group.
const member = demoPeople[2]
const unknown = '019b3f42-8500-7010-8000-00000000dead'

// Reached without a session, by a link the Recipient does not hold, or before signing in.
const guestRoutes = [
  'health_checks.live',
  'manifest.show',
  'service_worker.show',
  'offline.show',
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

/** The part of SEC-3 that must call this route. A new route belongs to one of them. */
function partOf(route: string) {
  if (/^surprise/.test(route)) return 'surprises'
  if (/reservations|neutral|^gifts|^notifications|^push_/.test(route)) return 'gifts'
  if (/^list_copies|archive$|Reminder$|received$/.test(route)) return 'occasion'
  if (/^(share_links|shared_lists)\./.test(route)) return 'links'
  return /^(lists|list_orders|wishes|images|link_previews)\./.test(route) ? 'lists' : 'people'
}

/** Both sides of « Mes cadeaux » in the name of a Person. */
const giftsOf = (id: string) => [`/gifts?person=${id}`, `/gifts?person=${id}&tab=past`]

/** Every page and image the Recipient can ask for, with the status it answers. */
function pagesOf(ids: GiftIds, reader: string, { admin = false, managed = false } = {}) {
  const pages = new Map<string, number>()
  for (const path of ['/', '/my-lists', '/me', '/device', '/notifications']) pages.set(path, 200)
  for (const path of ['/gifts', '/gifts?tab=past', ...giftsOf(ids.ward)]) pages.set(path, 200)
  for (const path of giftsOf(ids.giver)) pages.set(path, managed ? 200 : 404)
  for (const id of [ids.gone, unknown]) for (const path of giftsOf(id)) pages.set(path, 404)
  for (const id of [...reservationIds(ids), unknown]) pages.set(`/gifts/${id}`, 404)
  for (const id of [ids.list, ids.draft, ids.archived, ids.doomed, ids.theirList])
    pages.set(`/lists/${id}`, 200)
  for (const id of [ids.list, ids.draft, ids.archived, ids.doomed])
    pages.set(`/lists/${id}/copy`, 200)
  pages.set(`/lists/${ids.list}/copy?view=neutral`, 200)
  pages.set(`/lists/${ids.theirList}/copy`, managed ? 200 : 403)
  pages.set(`/lists/${unknown}/copy`, 404)
  const wishes = [ids.free, ids.reserved, ids.bought, ids.chosen, ids.unshared, ids.old, ids.lost]
  for (const id of [...wishes, ids.theirs]) pages.set(`/wishes/${id}`, 200)
  for (const path of [`/lists/${ids.list}`, `/wishes/${ids.reserved}`])
    pages.set(`${path}?view=neutral`, 200)
  for (const [id, status] of [
    [ids.image, 200],
    [ids.variantImage, 200],
    [ids.keptImage, 404],
    [ids.surpriseImage, 404],
    [ids.surpriseKeptImage, 404],
    [unknown, 404],
  ] as const)
    for (const size of [400, 1200]) {
      pages.set(`/images/${id}/${size}`, status)
      pages.set(`${linkOf(ids.list)}/images/${id}/${size}`, status === 200 ? 302 : 404)
    }
  // Their own sharing link leads to the List itself, and tells nothing on the way.
  pages.set(linkOf(ids.list), 302)
  for (const path of [linkOf(ids.archived), linkOf(unknown)]) pages.set(path, 404)
  // What the others propose answers like what does not exist, in the neutral view as well.
  for (const id of [...surpriseIds(ids), unknown])
    for (const view of ['', '?view=neutral']) pages.set(`/surprises/${id}${view}`, 404)
  if (admin) {
    for (const path of ['people', 'groups', `groups/${ids.group}`, `groups/${ids.otherGroup}`])
      pages.set(`/admin/${path}`, 200)
    for (const id of [reader, ids.giver, ids.gone, ids.ward]) pages.set(`/admin/people/${id}`, 200)
  }
  return pages
}

// The Recipients of docs/secrecy.md, who also open their own sharing link: see share_links.spec.ts.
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
          for (const [path, status] of pagesOf(ids, person.id, reader)) {
            const loaded = client.get(path).cookies(session).accept('html').redirects(0)
            inspect(await loaded, status)
            if (!path.includes('/images/')) inspect(await visit(client, session, path), status)
          }
          // Last, as it takes the whole browser into the neutral view.
          const neutral = '/gifts?view=neutral'
          const loaded = await client.get(neutral).cookies(session).accept('html')
          inspect(loaded, 200)
          const browser = { ...session, ...sessionCookies(loaded) }
          inspect(await visit(client, browser, neutral), 200)
          return observations
        },
        { fixedDraws: true }
      )
    )
    assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
    assert.deepEqual(missedRoutes(true, reader.admin), [])
  })

// One part at a time: every page is read again after every write, in both worlds.
test(
  'SEC-3 every write of {who} answers and leaves the same pages whether gifts are reserved or not'
)
  .with([
    { who: 'the Recipient, on gifts', part: 'gifts', person: memberPerson },
    { who: 'the Recipient, on surprises', part: 'surprises', person: memberPerson },
    { who: 'the Recipient, on lists', part: 'lists', person: memberPerson },
    { who: 'the Recipient, after the occasion', part: 'occasion', person: memberPerson },
    { who: 'the Recipient, on links', part: 'links', person: memberPerson },
    { who: 'the Recipient, on people', part: 'people', person: memberPerson },
    { who: 'an Admin, on gifts', part: 'gifts', person: adminPerson, admin: true },
    { who: 'an Admin, on surprises', part: 'surprises', person: adminPerson, admin: true },
    { who: 'an Admin, on lists', part: 'lists', person: adminPerson, admin: true },
    { who: 'an Admin, after the occasion', part: 'occasion', person: adminPerson, admin: true },
    { who: 'an Admin, on links', part: 'links', person: adminPerson, admin: true },
    { who: 'an Admin, on people', part: 'people', person: adminPerson, admin: true },
    { who: 'the Manager of a giver, on gifts', part: 'gifts', person: memberPerson, managed: true },
    {
      who: 'the Manager of a giver, on surprises',
      part: 'surprises',
      person: memberPerson,
      managed: true,
    },
    { who: 'the Manager of a giver, on lists', part: 'lists', person: memberPerson, managed: true },
    { who: 'the Manager of a giver, on links', part: 'links', person: memberPerson, managed: true },
    {
      who: 'the Manager of a giver, after the occasion',
      part: 'occasion',
      person: memberPerson,
      managed: true,
    },
    {
      who: 'the Manager of a giver, on people',
      part: 'people',
      person: memberPerson,
      managed: true,
    },
    {
      who: 'the Manager of a giver with an Account, on gifts',
      part: 'gifts',
      person: memberPerson,
      managed: true,
      account: true,
    },
    {
      who: 'the Manager of a giver with an Account, on surprises',
      part: 'surprises',
      person: memberPerson,
      managed: true,
      account: true,
    },
    {
      who: 'the Manager of a giver with an Account, on lists',
      part: 'lists',
      person: memberPerson,
      managed: true,
      account: true,
    },
    {
      who: 'the Manager of a giver with an Account, after the occasion',
      part: 'occasion',
      person: memberPerson,
      managed: true,
      account: true,
    },
    {
      who: 'the Manager of a giver with an Account, on links',
      part: 'links',
      person: memberPerson,
      managed: true,
      account: true,
    },
    {
      who: 'the Manager of a giver with an Account, on people',
      part: 'people',
      person: memberPerson,
      managed: true,
      account: true,
    },
    {
      who: 'an Admin who manages a giver, on gifts',
      part: 'gifts',
      person: adminPerson,
      admin: true,
      managed: true,
      account: true,
    },
    {
      who: 'an Admin who manages a giver, on surprises',
      part: 'surprises',
      person: adminPerson,
      admin: true,
      managed: true,
      account: true,
    },
    {
      who: 'an Admin who manages a giver, on lists',
      part: 'lists',
      person: adminPerson,
      admin: true,
      managed: true,
      account: true,
    },
    {
      who: 'an Admin who manages a giver, after the occasion',
      part: 'occasion',
      person: adminPerson,
      admin: true,
      managed: true,
      account: true,
    },
    {
      who: 'an Admin who manages a giver, on links',
      part: 'links',
      person: adminPerson,
      admin: true,
      managed: true,
      account: true,
    },
    {
      who: 'an Admin who manages a giver, on people',
      part: 'people',
      person: adminPerson,
      admin: true,
      managed: true,
      account: true,
    },
  ])
  .run(async ({ assert, client }, { person, part, ...reader }) => {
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
          return writeEverything(assert, client, cookies, ids, person, part, reader, answered)
        },
        { fixedDraws: true }
      )
    )
    assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
    const missed = missedRoutes(false, reader.admin)
    assert.deepEqual(
      missed.filter((name) => partOf(name) === part),
      []
    )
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
  part: string,
  { admin = false, managed = false, account = false },
  answered: () => void
) {
  const { observations, inspect: observe } = observer(assert)
  const inspect: typeof observe = (response, expected) => {
    observe(response, expected)
    answered()
  }
  const pages = pagesOf(ids, person.id, { admin, managed })
  const send = managerApi(client, cookies)
  const reread = async () => {
    // The clock stands still: the pages of a sharing link would soon be asked for too often.
    await limiter.clear()
    for (const [path, status] of pages) inspect(await visit(client, cookies, path), status)
    // Last, as it takes the whole browser into the neutral view until one leaves it.
    inspect(await visit(client, cookies, '/gifts?view=neutral'), 200)
    inspect(await send('delete', '/neutral-view', { page: '/gifts' }), 303)
  }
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
      const linked = linkOf(ids.list) + page
      if (pages.has(linked)) pages.set(linked, 404)
      if (pages.has(`${page}?view=neutral`)) pages.set(`${page}?view=neutral`, 404)
    }
    await reread()
    return response
  }

  if (part === 'gifts') {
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
    for (const id of [...reservationIds(ids), unknown]) {
      for (const body of [{}, { seen: 'withdrawn' }, { seen: 12, keepVariant: true }])
        inspect(await send('post', `/gifts/${id}/acknowledge`, body), 404)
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
      const own = await db.from('reservations').where('wish_id', ids.theirs).firstOrFail()
      await write('put', `/reservations/${own.id}`, { status: 'bought' }, 200)
      // They follow what they give, and nothing there speaks of what is given to them.
      pages.set(`/gifts/${own.id}`, 200)
      await write('post', `/gifts/${own.id}/acknowledge`, {}, 409)
      await db.from('wishes').where('id', ids.theirs).update({ title: 'Cahier' })
      const given = await pageProps(client, cookies, `/gifts?person=${giverId}`)
      const cards: Card[] = given.groups.flatMap(({ gifts }: { gifts: Card[] }) => gifts)
      const card = cards.find(({ id }) => id === own.id)
      const seen = card!.alerts[0]!.acknowledge!.body
      await write('post', `/gifts/${own.id}/acknowledge`, seen, 200)
      await write('delete', `/reservations/${own.id}`, {}, 200, [`/gifts/${own.id}`])
      await db.from('wishes').where('id', ids.theirs).update({ title: 'Carnet' })
    }

    // Of their notifications, one on a gift for them answers like one that does not exist.
    const refusals = new Set<string>()
    for (const id of [ids.giftNotice, unknown, 'malformed']) {
      const refused = await send('post', `/notifications/${id}/open`)
      inspect(refused, 404)
      refusals.add(refused.text())
    }
    assert.lengthOf(refusals, 1)
    await write('post', `/notifications/${ids.notice}/open`, {}, 200)
    await db.from('notifications').where('id', ids.notice).update({ read_at: null })
    await write('post', '/notifications/read', {}, 200)
    const takeKeys = giveKeys()
    const site = await openLinkSite((_request, response) => response.writeHead(201).end())
    try {
      const { subscription } = makeBrowser('https://boutique.test/push/theirs')
      await write('post', '/push-subscriptions', subscription, 200)
      await write('delete', '/push-subscriptions', {}, 200)
      const endpoint = 'https://localhost/push/theirs'
      await write('post', '/push-subscriptions', { ...subscription, endpoint }, 422)
    } finally {
      await site.close()
      takeKeys()
    }
  }

  if (part === 'surprises') {
    // The Recipient can neither propose anything on their own Lists, nor learn that someone did.
    const kept = await db.from('images').count('* as total').first()
    const hidden = await sendImage(client, cookies, await picture())
    inspect(hidden, 201)
    const forms = [
      {},
      surpriseForm(),
      surpriseForm({ giving: true }),
      surpriseForm({ authorId: person.id }),
      surpriseForm({ authorId: ids.ward }),
      surpriseForm({ authorId: ids.giver, giving: true }),
      surpriseForm({ title: '', url: 'x', imageId: 'x', authorId: 'x' }),
      surpriseForm({ imageId: hidden.body().id }),
      surpriseForm({ imageId: ids.surpriseImage }),
    ]
    const proposed = await db.from('surprises').count('* as total').first()
    for (const body of forms) {
      for (const id of [ids.list, ids.draft, ids.archived, ids.doomed, unknown])
        inspect(await send('post', `/lists/${id}/surprises`, body), 404)
      for (const id of [...surpriseIds(ids), unknown])
        inspect(await send('put', `/surprises/${id}`, body), 404)
    }
    for (const id of [...surpriseIds(ids), unknown]) {
      for (const body of [{}, { giverId: ids.ward }, { giverId: ids.giver }, { giverId: 'x' }])
        inspect(await send('post', `/surprises/${id}/reservation`, body), 404)
      inspect(await send('delete', `/surprises/${id}`), 404)
    }
    assert.deepEqual(await db.from('surprises').count('* as total').first(), proposed)
    const files = await db.from('images').count('* as total').first()
    assert.equal(files.total, kept.total + 1)
    await reread()

    // On the List of someone else, they propose, give and remove like anyone.
    for (const authorId of [person.id, ids.ward]) {
      const surprise = surpriseForm({ title: 'Kaléidoscope', authorId })
      const form = { ...surprise, giving: true }
      await write('post', `/lists/${ids.theirList}/surprises`, form, 201)
      const own = await db.from('surprises').where('list_id', ids.theirList).firstOrFail()
      const gift = await db.from('reservations').where('surprise_id', own.id).firstOrFail()
      await write('put', `/reservations/${gift.id}`, { status: 'bought' }, 200)
      await write('delete', `/reservations/${gift.id}`, {}, 200)
      await write('put', `/surprises/${own.id}`, surpriseForm({ title: 'Boussole' }), 200)
      const giving = { giverId: ids.ward }
      await write('post', `/surprises/${own.id}/reservation`, giving, 201)
      await write('delete', `/surprises/${own.id}`, {}, 200)
    }
    await write('post', `/lists/${ids.theirList}/surprises`, surpriseForm({ title: '' }), 422)
  }

  if (part === 'lists') {
    const list = `/lists/${ids.list}`
    for (const id of [ids.reserved, ids.bought, ids.chosen])
      await write('put', `/wishes/${id}/favorite`, { isFavorite: true }, 200)
    const wishIds = [ids.chosen, ids.bought, ids.reserved, ids.free]
    await write('put', `${list}/order`, { wishIds }, 200)
    await write('put', `${list}/order`, { wishIds: [ids.free] }, 409)
    const photo = await picture()
    const site = await openLinkSite((request, response) => {
      if (request.url === '/photo.jpg') return response.end(photo)
      const head = productData({ name: 'Théière', image: '/photo.jpg' })
      response.writeHead(200, { 'Content-Type': 'text/html' }).end(shopPage(head))
    })
    try {
      await write('post', '/link-preview', { url: 'https://boutique.test/theiere' }, 200)
      await write('post', '/link-preview', { url: 'https://localhost/' }, 422)
    } finally {
      await site.close()
    }
    const uploaded = await sendImage(client, cookies, await picture())
    const imageId = uploaded.body().id as string
    inspect(uploaded, 201)
    const images = (id: string) => [`/images/${id}/400`, `/images/${id}/1200`]
    const changed = wishForm({ title: 'Changée', imageId })
    await write('put', `/wishes/${ids.reserved}`, changed, 200, images(ids.image))
    await write('put', `/wishes/${ids.reserved}`, wishForm({ imageId: ids.image }), 422)
    await write('put', `/wishes/${ids.reserved}`, wishForm({ imageId: ids.keptImage }), 422)
    for (const id of [ids.surpriseImage, ids.surpriseKeptImage])
      await write('put', `/wishes/${ids.reserved}`, wishForm({ imageId: id }), 422)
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
    await write('delete', `/lists/${ids.doomed}`, {}, 200, [
      `/lists/${ids.doomed}`,
      `/lists/${ids.doomed}/copy`,
      `/wishes/${ids.lost}`,
    ])
  }

  if (part === 'links') {
    const list = `/lists/${ids.list}`
    const doomed = `/lists/${ids.doomed}`
    const share = async (path: string, id: string) => {
      // Created, then kept.
      await write('post', `${path}/share-link`, {}, 200)
      await write('post', `${path}/share-link`, {}, 200)
      const { token } = await db.from('share_links').where('list_id', id).firstOrFail()
      pages.set(`/p/${token}`, 302)
      return `/p/${token}`
    }
    const link = await share(doomed, ids.doomed)
    for (const answer of ['no', 'yes', 'hide', 'x'])
      await write('post', `${link}/answer`, { answer }, 204)
    await write('delete', doomed, {}, 200, [doomed, `${doomed}/copy`, link, `/wishes/${ids.lost}`])
    // The addresses of its pictures die with the link.
    const linked = [...pages.keys()].filter((page) => page.startsWith(linkOf(ids.list)))
    await write('delete', `${list}/share-link`, {}, 200, linked)
    await write('delete', `${list}/share-link`, {}, 200)
    const renewed = await share(list, ids.list)
    await write('post', `/lists/${ids.archived}/share-link`, {}, 409)

    // Again once the reserved Wishes are gone and the List is a draft.
    const images = (id: string) => [`/images/${id}/400`, `/images/${id}/1200`]
    for (const [id, gone] of [
      [ids.reserved, images(ids.image)],
      [ids.bought, []],
      [ids.chosen, images(ids.variantImage)],
    ] as const)
      await write('delete', `/wishes/${id}`, {}, 200, [`/wishes/${id}`, ...gone])
    await write('put', list, { name: 'Brumefête', occasionOn: null, groupIds: [] }, 200)
    await write('delete', `${list}/share-link`, {}, 200, [renewed])
    await write('delete', `${list}/share-link`, {}, 200)
    await share(list, ids.list)
  }

  if (part === 'occasion') {
    const list = `/lists/${ids.list}`
    // Received or not yet: neither the answer nor any page tells whether someone gave it.
    const gifts = [ids.free, ids.reserved, ids.bought, ids.chosen]
    for (const isReceived of [true, false])
      for (const id of gifts) await write('put', `/wishes/${id}/received`, { isReceived }, 200)
    await write('put', `/wishes/${ids.bought}/received`, { isReceived: true }, 200)
    await write('put', `/wishes/${ids.reserved}/received`, {}, 422)
    await write('put', `/wishes/${ids.old}/received`, { isReceived: true }, 409)
    await write('put', `/lists/${ids.doomed}/reminder`, {}, 200)
    // Put away, the List only opens again, goes, or gives its Wishes to another one.
    // Its sharing link is dead meanwhile, pictures included, then comes back as it was.
    const linked = [...pages].filter(([page]) => page.startsWith(linkOf(ids.list)))
    await write(
      'put',
      `${list}/archive`,
      { isArchived: true },
      200,
      linked.map(([page]) => page)
    )
    for (const id of gifts) {
      inspect(await send('put', `/wishes/${id}/received`, { isReceived: true }), 409)
      inspect(await send('put', `/wishes/${id}/favorite`, { isFavorite: true }), 409)
      inspect(await send('put', `/wishes/${id}`, wishForm()), 409)
      inspect(await send('delete', `/wishes/${id}`), 409)
    }
    await write('put', `${list}/reminder`, {}, 409)
    for (const [page, status] of linked) pages.set(page, status)
    await write('put', `${list}/archive`, { isArchived: false }, 200)
    for (const wishIds of [[ids.free, ids.surpriseFree], [ids.surpriseFree], [unknown]])
      await write('post', `${list}/copy`, { wishIds, listId: ids.draft }, 422)
    for (const listId of [ids.list, ids.archived, ids.theirList, unknown])
      await write('post', `${list}/copy`, { wishIds: [ids.reserved], listId }, 422)
    /** What a copy creates is read as well, then again after each later write. */
    const copy = async (from: string, wishIds: string[], listId: string | null) => {
      const copied = await write('post', `/lists/${from}/copy`, { wishIds, listId }, 201)
      const target = copied.body().href as string
      const wishes = await db.from('wishes').where('list_id', target.split('/').at(-1)!)
      assert.isAtLeast(wishes.length, wishIds.length)
      for (const path of [target, `${target}/copy`, ...wishes.map(({ id }) => `/wishes/${id}`)]) {
        pages.set(path, 200)
        inspect(await visit(client, cookies, path), 200)
      }
    }
    await copy(ids.archived, [ids.old], null)
    // Every Wish, given or not, copied to a List that exists and to a new one.
    for (const listId of [ids.draft, null]) await copy(ids.list, gifts, listId)
  }

  if (part === 'people') {
    const look = { name: 'Orcelin Sureau', color: 'lilac', shape: 'shield' }
    await write('put', '/me', look, 200)
    await write('post', '/me/managers', { personIds: [member.id] }, 200)
    await write('delete', `/me/managers/${member.id}`, {}, 200)
    await write('delete', `/me/managed/${ids.ward}`, {}, 200, giftsOf(ids.ward))
    const theirCopy = `/lists/${ids.theirList}/copy`
    pages.set(theirCopy, 403)
    if (managed) await write('delete', `/me/managed/${ids.giver}`, {}, 200, giftsOf(ids.giver))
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
      for (const path of [...giftsOf(ids.giver), theirCopy]) pages.set(path, 200)
      await write('post', `${giver}/managers`, { personIds: [person.id] }, 200)
      pages.set(theirCopy, 403)
      await write('delete', `${giver}/managers/${person.id}`, {}, 200, giftsOf(ids.giver))
      await write('post', `${giver}/groups`, { groupIds: [ids.otherGroup] }, 200)
      await write('post', `${giver}/link`, { kind: account ? 'recovery' : 'invitation' }, 201)
      await write('delete', `${giver}/link`, {}, 200)
      for (const isAdmin of [true, false])
        await write('put', `/admin/people/${member.id}/admin`, { isAdmin }, 200)
      const theirs = [`/lists/${ids.theirList}`, theirCopy, `/wishes/${ids.theirs}`]
      await write('delete', `${group}/people/${ids.giver}`, {}, 200, theirs)
      await write('post', `${group}/people`, { personIds: [ids.giver] }, 200)
      await write('put', group, { name: 'Rives du soir' }, 200)
      await write('delete', group, {}, 200, [group])
      await write('delete', giver, { name: 'Rosétoile' }, 200, [giver])
      await write('delete', `/admin/people/${ids.gone}`, { name: 'Fuselune' }, 200, [
        `/admin/people/${ids.gone}`,
      ])
    }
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

/** The only notification of this reader is unread and speaks of a gift for the Recipient. */
async function tellReader(personId: string, ids: GiftIds) {
  await db.from('notifications').delete()
  await makeGiftNotice(personId, memberPerson.id, ids)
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
      ...['/', '/my-lists', '/me', '/gifts', '/notifications', `/lists/${ids.list}`].map(
        (path) => [path, 200] as const
      ),
      ...gifts.map((id) => [`/wishes/${id}`, 200] as const),
      [`/lists/${ids.archived}`, archived],
      [`/wishes/${ids.old}`, archived],
      // A Surprise has no neutral page: its address would already tell.
      ...[...surpriseIds(ids), unknown].map((id) => [`/surprises/${id}`, 404] as const),
    ] as const
    const worlds = await withFrozenClock(() =>
      observeTwoWorlds(
        async (world) => {
          const clear = await prepareGifts(world, ids, memberPerson.id, person.id, reader)
          if (manages) await appoint(person.id, manages === 'giver' ? ids.giver : memberPerson.id)
          // This reader gives too: nothing says so either.
          if (world === 'B') {
            await makeReservation(person.id, ids.free, {}, { title: 'CANARY-TITLE' })
            await tellReader(person.id, ids)
          }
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
              if (path === '/gifts') assert.notProperty(answer.body().props, 'groups')
              if (path === '/notifications') assert.notProperty(answer.body().props, 'items')
              if (status === 200) assert.notProperty(answer.body().props, 'unread', page)
              if (status === 200 && /^\/(lists|wishes)/.test(path)) {
                assert.isNull(answer.body().props.secrets, page)
                // The banner itself says that no Surprise is shown.
                const { neutral, ...rest } = answer.body().props
                assert.isTrue(neutral.active, page)
                assert.notMatch(JSON.stringify(rest), /surprise/i, page)
              }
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
          if (world === 'B') await tellReader(person.id, ids)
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
          // Only who may copy Wishes has a page for it, and the neutral view sends them away.
          for (const query of ['', '?view=neutral'])
            inspect(
              await visit(client, browser, `/lists/${ids.list}/copy${query}`),
              manages === 'recipient' ? 302 : 403
            )
          // « Mes cadeaux » has one neutral page, whoever gives and whatever the address.
          const mine = ['/gifts', '/gifts?tab=past', ...giftsOf(ids.giver), ...giftsOf(ids.gone)]
          for (const id of [...reservationIds(ids), unknown])
            mine.push(`/gifts/${id}`, `/gifts/${id}?view=neutral`)
          for (const page of mine) {
            inspect(await client.get(page).cookies(browser).redirects(0).accept('html'), 302)
            inspect(await visit(client, browser, page), 302)
          }
          const empty = await visit(client, browser, '/gifts?view=neutral')
          inspect(empty, 200)
          assert.notProperty(empty.body().props, 'groups')
          // Nor does their center tell that something is new, nor any page around it.
          for (const page of ['/notifications', '/notifications?page=2']) {
            inspect(await client.get(page).cookies(browser).redirects(0).accept('html'), 302)
            inspect(await visit(client, browser, page), 302)
          }
          const center = await visit(client, browser, '/notifications?view=neutral')
          inspect(center, 200)
          assert.notProperty(center.body().props, 'items')
          for (const page of ['/', '/my-lists', '/me', '/device']) {
            const around = await visit(client, browser, page)
            inspect(around, 200)
            assert.notProperty(around.body().props, 'unread', page)
          }
          // The page of a Surprise is one Secret: it answers like an unknown one.
          for (const id of [...surpriseIds(ids), unknown])
            for (const query of ['', '?page=2', '?view=neutral']) {
              inspect(await visit(client, browser, `/surprises/${id}${query}`), 404)
              const address = `/surprises/${id}${query}`
              inspect(await client.get(address).cookies(browser).accept('html'), 404)
            }
          for (const id of [ids.surpriseImage, ids.surpriseKeptImage, ids.keptImage, unknown])
            for (const size of [400, 1200])
              inspect(
                await client.get(`/images/${id}/${size}`).cookies(browser).accept('json'),
                404
              )
          // A tab left on an ordinary page still knows its Wishes: no answer says more.
          const send = managerApi(client, browser)
          const refusals = []
          for (const body of [{}, { title: 'A', giving: true }]) {
            const refused = await send('post', `/lists/${ids.list}/surprises`, body)
            inspect(refused, 409)
            refusals.push(refused.text())
          }
          for (const id of gifts)
            for (const body of [{}, { giverId: ids.giver }, { variantId: ids.red }]) {
              const refused = await send('post', `/wishes/${id}/reservation`, body)
              inspect(refused, 409)
              refusals.push(refused.text())
            }
          for (const id of [...reservationIds(ids), unknown, 'malformed'])
            for (const body of [{}, { seen: 'withdrawn' }, { seen: 12, keepVariant: true }]) {
              const refused = await send('post', `/gifts/${id}/acknowledge`, body)
              inspect(refused, 409)
              refusals.push(refused.text())
            }
          for (const id of [ids.giftNotice, ids.notice, unknown, 'malformed']) {
            const refused = await send('post', `/notifications/${id}/open`)
            inspect(refused, 409)
            refusals.push(refused.text())
          }
          for (const refused of [
            await send('post', '/notifications/read'),
            await send('delete', '/push-subscriptions'),
          ]) {
            inspect(refused, 409)
            refusals.push(refused.text())
          }
          // A Surprise or a Reservation is one Secret: not even its existence shows.
          for (const id of [...surpriseIds(ids), unknown])
            for (const refused of [
              await send('put', `/surprises/${id}`, surpriseForm()),
              await send('delete', `/surprises/${id}`),
              await send('post', `/surprises/${id}/reservation`),
            ]) {
              inspect(refused, 409)
              refusals.push(refused.text())
            }
          for (const id of [ids.reservedGift, ids.surpriseReservedGift, ids.withdrawnGift, unknown])
            for (const refused of [
              await send('put', `/reservations/${id}`, { status: 'bought' }),
              await send('delete', `/reservations/${id}`),
            ]) {
              inspect(refused, 409)
              refusals.push(refused.text())
            }
          // The Manager of the Recipient changes nothing either, others are still kept out first.
          const changes = []
          for (const isReceived of [true, false])
            for (const id of gifts)
              changes.push(await send('put', `/wishes/${id}/received`, { isReceived }))
          for (const isArchived of [true, false])
            changes.push(await send('put', `${pages[0]}/archive`, { isArchived }))
          for (const refused of changes) {
            inspect(refused, manages === 'recipient' ? 409 : 403)
            if (manages === 'recipient') refusals.push(refused.text())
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
      await tellReader(person.id, ids)
      const session = await managerSession(client, person)
      const told = await pageProps(client, session, '/notifications')
      assert.equal(told.unread.count, 1)
      assert.include(told.items[0].text, 'CANARY-NOTICE')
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

test(
  'SEC-4 a member with an unread notification reads every page of the neutral view as without: {who}'
)
  .with([
    { who: 'a member', person: member },
    { who: 'an Admin', person: adminPerson, admin: true },
    { who: 'the Manager of the Recipient', person: member, manages: true },
  ])
  .run(async ({ assert, client }, { person, manages, ...reader }) => {
    const ids = giftIds()
    await managerSession(client, memberPerson)
    await managerSession(client, person)
    // Each status is written here, not taken from the answer: a page refused in both worlds would
    // otherwise go unseen.
    const open = [
      ...['/', '/my-lists', '/me', '/device'],
      ...(reader.admin
        ? ['people', `people/${person.id}`, 'groups', `groups/${ids.group}`].map(
            (path) => `/admin/${path}`
          )
        : []),
    ]
    // The ordinary address of these only leads to the neutral one.
    const redirected = ['/gifts', '/notifications', `/lists/${ids.list}`, `/wishes/${ids.reserved}`]
    const pages: { page: string; status: number; location?: string }[] = [
      ...open.flatMap((page) => [
        { page, status: 200 },
        { page: `${page}?view=neutral`, status: 200 },
      ]),
      ...redirected.flatMap((page) => [
        { page, status: 302, location: `${page}?view=neutral` },
        { page: `${page}?view=neutral`, status: 200 },
      ]),
      // The sharing link leads a member to the List itself.
      ...['', '?view=neutral'].map((view) => ({
        page: `${linkOf(ids.list)}${view}`,
        status: 302,
        location: `/lists/${ids.list}${view}`,
      })),
      { page: '/no-such-page', status: 404 },
      { page: '/no-such-page?view=neutral', status: 404 },
    ]
    const worlds = await withFrozenClock(() =>
      observeTwoWorlds(
        async (world) => {
          // The same gifts in both worlds: only the notification differs.
          const clear = await prepareGifts('B', ids, memberPerson.id, person.id, reader)
          if (manages) await appoint(person.id, memberPerson.id)
          await db.from('notifications').delete()
          if (world === 'B') await tellReader(person.id, ids)
          return clear
        },
        async (answered) => {
          const { observations, inspect: observe } = observer(assert)
          const inspect: typeof observe = (response, expected) => {
            observe(response, expected)
            answered()
          }
          const session = await managerSession(client, person)
          const browser = await enterNeutralView(client, session, `/lists/${ids.list}`)
          for (const { page, status, location } of pages) {
            const loaded = await client.get(page).cookies(browser).redirects(0).accept('html')
            inspect(loaded, status)
            const visited = await visit(client, browser, page)
            inspect(visited, status)
            for (const answer of [loaded, visited])
              assert.equal(answer.header('location'), location, page)
            const text = loaded.text() + visited.text()
            assert.notInclude(text, 'CANARY-NOTICE', page)
            assert.notInclude(text, '"unread"', page)
          }
          return observations
        },
        { fixedDraws: true }
      )
    )
    assert.isAtLeast(worlds.withSecrets.filter(({ status }) => status === 200).length, 12)
    assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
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
      async (world) => {
        neutral = world === 'B'
        const clear = await prepareGifts('B', ids, memberPerson.id, member.id)
        // The neutral view tells no news: theirs is read. The one on their own gift stays unread.
        await db
          .from('notifications')
          .where('id', ids.notice)
          .update({ read_at: new Date().toISOString() })
        return clear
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
        for (const id of [ids.surpriseFree, ids.surpriseReserved, unknown])
          inspect(await visit(client, browser, `/surprises/${id}`), 404)
        inspect(await send('post', `/lists/${ids.list}/surprises`, { title: 'A' }), 404)
        return observations
      },
      { fixedDraws: true }
    )
  )
  assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
})

test('SEC-3 the Recipient never tells a real Surprise or Reservation from an invented one, {view}')
  .with([
    { view: 'in the ordinary view', entry: null, status: 404 },
    { view: 'in the neutral view', entry: 'entry', status: 409 },
  ])
  .run(async ({ assert, client }, { entry, status }) => {
    const ids = giftIds()
    await managerSession(client, memberPerson)
    const worlds = await withFrozenClock(() =>
      observeTwoWorlds(
        (world) => prepareGifts(world, ids, memberPerson.id, member.id),
        async (answered) => {
          const { observations, inspect } = observer(assert)
          // Written by hand, as the Recipient enters by the List of someone else.
          const session = await managerSession(client, memberPerson)
          await db.from('sessions').update({ neutral_entry: entry })
          const send = managerApi(client, session)
          const texts = new Set<string>()
          const gifts = [
            ids.reservedGift,
            ids.boughtGift,
            ids.surpriseReservedGift,
            ids.withdrawnGift,
            ids.surpriseWithdrawnGift,
          ]
          for (const id of [...surpriseIds(ids), ...gifts, unknown, 'malformed'])
            for (const body of [{}, surpriseForm(), { status: 'bought' }])
              for (const [method, path] of [
                ['put', `/surprises/${id}`],
                ['delete', `/surprises/${id}`],
                ['post', `/surprises/${id}/reservation`],
                ['put', `/reservations/${id}`],
                ['delete', `/reservations/${id}`],
                ['post', `/gifts/${id}/acknowledge`],
              ] as const) {
                const answer = await send(method, path, body)
                inspect(answer, status)
                answered()
                texts.add(answer.text())
              }
          assert.lengthOf(texts, 1)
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
  for (const title of ['FREE', 'RESERVED', 'BOUGHT'])
    assert.include(list, `CANARY-SURPRISE-${title}`)
})

// Here the giver also gives to someone else, so that an order, a total or a group could tell.
test('GFT-6 the gifts of a Person tell {who} nothing of what this Person gives them')
  .with([
    { who: 'a Manager', person: memberPerson },
    { who: 'a Manager of a giver with an Account', person: memberPerson, account: true },
    { who: 'an Admin who manages them', person: adminPerson, admin: true, account: true },
  ])
  .run(async ({ assert, client }, { person, ...reader }) => {
    const ids = giftIds()
    const [other, first, second] = [randomUUID(), randomUUID(), randomUUID()]
    await managerSession(client, person)
    await managerSession(client, member)
    const worlds = await withFrozenClock(() =>
      observeTwoWorlds(
        async (world) => {
          const clear = await prepareGifts(world, ids, person.id, member.id, {
            ...reader,
            managed: true,
          })
          await makeList(member.id, [ids.group], { id: other, name: 'Autre fête' })
          for (const [id, title] of [
            [first, 'Rabot'],
            [second, 'Équerre'],
          ] as const) {
            await makeWish(other, title, { id, price_cents: 1050 })
            await makeReservation(ids.giver, id, { id })
          }
          return clear
        },
        async (answered) => {
          const { observations, inspect } = observer(assert)
          const cookies = await managerSession(client, person)
          const send = managerApi(client, cookies)
          const read = async () => {
            for (const path of ['/gifts', '/gifts?tab=past', ...giftsOf(ids.giver)]) {
              inspect(await client.get(path).cookies(cookies).accept('html'), 200)
              answered()
              const page = await visit(client, cookies, path)
              inspect(page, 200)
              answered()
            }
            const { groups } = await pageProps(client, cookies, `/gifts?person=${ids.giver}`)
            const cards = groups.flatMap(({ gifts }: { gifts: Card[] }) => gifts) as Card[]
            // Positive control: the page does show what this Person gives to someone else.
            assert.sameMembers(
              cards.map(({ title }) => title),
              ['Rabot', 'Équerre']
            )
            for (const id of [...reservationIds(ids), unknown]) {
              inspect(await visit(client, cookies, `/gifts/${id}`), 404)
              answered()
              inspect(await send('post', `/gifts/${id}/acknowledge`, { seen: 'withdrawn' }), 404)
              answered()
            }
          }
          await read()
          // Once the Wish or the whole List is gone, the trace must still know its Recipient.
          for (const path of [
            `/wishes/${ids.bought}`,
            `/lists/${ids.list}`,
            `/lists/${ids.archived}`,
          ]) {
            inspect(await send('delete', path), 200)
            answered()
            await read()
          }
          return observations
        },
        { fixedDraws: true }
      )
    )
    assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
  })

test('SEC-5 « Mes cadeaux » shows the witnesses to whom gives, and never to the Recipient', async ({
  assert,
  client,
}) => {
  const ids = giftIds()
  await managerSession(client, memberPerson)
  await managerSession(client, member)
  const clear = await prepareGifts('B', ids, memberPerson.id, member.id, { managed: true })
  try {
    await appoint(member.id, ids.giver)
    const read = async (person: typeof member, path: string) => {
      const session = await managerSession(client, person)
      const answer = await client.get(path).cookies(session).accept('html')
      return answer.text()
    }
    const page = `/gifts?person=${ids.giver}`
    const [seen, detail] = [
      await read(member, page),
      await read(member, `/gifts/${ids.withdrawnGift}`),
    ]
    assert.include(seen, 'CANARY-TITLE')
    assert.include(seen, 'CANARY-RECIPIENT')
    assert.include(detail, 'CANARY-NOTE')
    assert.notInclude(await read(memberPerson, page), 'CANARY-')
  } finally {
    await clear()
  }
})

test('SEC-5 the witnesses of a Surprise and its picture reach another member of the Group', async ({
  assert,
  client,
}) => {
  const ids = giftIds()
  await managerSession(client, memberPerson)
  await managerSession(client, member)
  const seen = await withFrozenClock(async () => {
    const clear = await prepareGifts('B', ids, memberPerson.id, member.id)
    try {
      const session = await managerSession(client, member)
      const read = async (id: string) => {
        const page = await client.get(`/surprises/${id}`).cookies(session).accept('html')
        return page.text()
      }
      const image = (id: string, size: number) => imageStatus(client, session, id, size)
      return {
        free: await read(ids.surpriseFree),
        bought: await read(ids.surpriseBought),
        images: [await image(ids.surpriseImage, 400), await image(ids.surpriseImage, 1200)],
        kept: await image(ids.surpriseKeptImage, 400),
      }
    } finally {
      await clear()
    }
  })
  for (const witness of ['FREE', 'NOTE', 'URL'])
    assert.include(seen.free, `CANARY-SURPRISE-${witness}`)
  assert.include(seen.bought, 'CANARY-GIVER')
  assert.deepEqual(seen.images, [200, 200])
  // The copy of a withdrawn Surprise only serves its giver.
  assert.equal(seen.kept, 404)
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
