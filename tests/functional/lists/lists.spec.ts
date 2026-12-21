import { randomUUIDv7 } from 'node:crypto'
import { mock } from 'node:test'
import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import env from '#start/env'
import AccountMiddleware from '#middleware/account_middleware'
import { demoPeople } from '#services/demo_account'
import {
  makeInvitation,
  postWithSession,
  registration,
  requestOptions,
  sessionCookies,
} from '#tests/helpers/auth'
import { managerApi, managerSession } from '#tests/helpers/managers'
import {
  appoint,
  homeOutline,
  joinGroup,
  leaveGroup,
  makeGroup,
  makeList,
  makePerson,
  openAccount,
  pageProps,
  sharedWith,
  visit,
} from '#tests/helpers/lists'

const [admin, lea, paul, zoe] = demoPeople

async function signIn(client: ApiClient, person: (typeof demoPeople)[number]) {
  const cookies = await managerSession(client, person)
  return { cookies, send: managerApi(client, cookies) }
}

async function status(client: ApiClient, cookies: Record<string, string>, listId: string) {
  const page = await visit(client, cookies, `/lists/${listId}`)
  return page.status()
}

function day(offset: number) {
  const format = new Intl.DateTimeFormat('en-CA', { timeZone: env.get('APP_TIMEZONE') })
  return format.format(new Date(Date.now() + offset * 86_400_000))
}

function listNames(cards: Array<{ name: string }>) {
  return cards.map((card) => card.name)
}

test.group('Lists', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await db.from('people').delete()
      await db.from('groups').delete()
      await db.from('sessions').delete()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('LST-1 the creation form proposes every Group of the Recipient, and keeping none creates a Draft', async ({
    assert,
    client,
  }) => {
    const { cookies, send } = await signIn(client, lea)
    const family = await makeGroup('Famille', lea.id)
    const friends = await makeGroup('Amis', lea.id)
    const club = await makeGroup('Pétanque')
    const papy = await makePerson('Papy', [club])
    await appoint(lea.id, papy)

    const mine = await pageProps(client, cookies, '/my-lists')
    assert.deepEqual(mine.creation.groups, [
      { id: friends, name: 'Amis' },
      { id: family, name: 'Famille' },
    ])
    assert.deepEqual(mine.creation.selectedGroups, [friends, family])
    assert.deepEqual(mine.managed[0].creation.groups, [{ id: club, name: 'Pétanque' }])
    assert.deepEqual(mine.managed[0].creation.selectedGroups, [club])

    for (const [name, groupIds, badge] of [
      ['Partagée', [family], null],
      ['Secrète', [], 'Brouillon'],
    ] as const) {
      const created = await send('post', '/lists', {
        personId: lea.id,
        name,
        occasionOn: '2027-12-25',
        groupIds,
      })
      created.assertStatus(201)
      const list = await db.from('lists').where('name', name).firstOrFail()
      assert.equal(created.body().href, `/lists/${list.id}`)
      assert.equal(created.body().message, 'Liste créée.')
      assert.equal(list.person_id, lea.id)
      assert.equal(list.occasion_on, '2027-12-25')
      assert.deepEqual(await sharedWith(list.id), [...groupIds])
      const { lists } = await pageProps(client, cookies, '/my-lists')
      assert.equal(lists.find((card: { name: string }) => card.name === name).badge, badge)
    }
  })

  test('LST-2 a Draft answers 404 to a member and to an Admin, and opens for the Recipient and Managers', async ({
    assert,
    client,
  }) => {
    const recipient = await signIn(client, lea)
    const manager = await signIn(client, paul)
    const member = await signIn(client, zoe)
    const adminSession = await signIn(client, admin)
    await makeGroup('Famille', lea.id, zoe.id, admin.id)
    await appoint(paul.id, lea.id)
    const draft = await makeList(lea.id)

    assert.equal(await status(client, recipient.cookies, draft), 200)
    assert.equal(await status(client, manager.cookies, draft), 200)
    assert.equal(await status(client, member.cookies, draft), 404)
    assert.equal(await status(client, adminSession.cookies, draft), 404)
    const own = await pageProps(client, recipient.cookies, `/lists/${draft}`)
    assert.equal(own.sharing, 'Brouillon : seuls toi et tes Managers la voyez')
    const managed = await pageProps(client, manager.cookies, `/lists/${draft}`)
    assert.equal(managed.sharing, 'Brouillon : seuls Orcelin et ses Managers la voient')
    await db.from('managers').delete()
    const alone = await pageProps(client, recipient.cookies, `/lists/${draft}`)
    assert.equal(alone.sharing, 'Brouillon : personne d’autre que toi ne la voit')
  })

  test('LST-3 a shared List opens for the members of its Group and answers 404 to other Accounts', async ({
    assert,
    client,
  }) => {
    const member = await signIn(client, paul)
    const stranger = await signIn(client, zoe)
    const adminSession = await signIn(client, admin)
    await signIn(client, lea)
    const family = await makeGroup('Famille', lea.id, paul.id)
    // These two share another Group with the Recipient, not the one of the List.
    await makeGroup('Amis', lea.id, zoe.id, admin.id)
    const list = await makeList(lea.id, [family])

    const page = await pageProps(client, member.cookies, `/lists/${list}`)
    assert.equal(page.name, 'Brumefête')
    assert.isNull(page.sharing)
    assert.isNull(page.edit)
    assert.isNull(page.removal)
    assert.equal(await status(client, stranger.cookies, list), 404)
    assert.equal(await status(client, adminSession.cookies, list), 404)
    const guest = await client.get(`/lists/${list}`).redirects(0)
    guest.assertStatus(302)
    guest.assertHeader('location', '/login')
  })

  test('LST-3 a hidden List answers like a missing or malformed identifier', async ({
    assert,
    client,
  }) => {
    const { cookies, send } = await signIn(client, zoe)
    await signIn(client, lea)
    await makeGroup('Famille', lea.id, zoe.id)
    const hidden = await makeList(lea.id)
    const change = { name: 'Autre', occasionOn: null, groupIds: [] }
    const answers = []
    for (const id of [hidden, randomUUIDv7(), 'pas-un-identifiant', '%00', "'"]) {
      const page = await visit(client, cookies, `/lists/${id}`)
      const update = await send('put', `/lists/${id}`, change)
      const removal = await send('delete', `/lists/${id}`)
      assert.deepEqual([page.status(), update.status(), removal.status()], [404, 404, 404])
      answers.push({
        props: page.body().props,
        update: update.body(),
        removal: removal.body(),
      })
    }
    for (const answer of answers) assert.deepEqual(answer, answers[0])
    assert.isNotNull(await db.from('lists').where({ id: hidden, name: 'Brumefête' }).first())
  })

  test('An archived List stays readable by the Recipient and Managers only, and refuses changes', async ({
    assert,
    client,
  }) => {
    const recipient = await signIn(client, lea)
    const manager = await signIn(client, paul)
    const member = await signIn(client, zoe)
    const family = await makeGroup('Famille', lea.id, zoe.id)
    await appoint(paul.id, lea.id)
    const list = await makeList(lea.id, [family], { archived: true })

    assert.equal(await status(client, recipient.cookies, list), 200)
    assert.equal(await status(client, manager.cookies, list), 200)
    assert.equal(await status(client, member.cookies, list), 404)
    const page = await pageProps(client, recipient.cookies, `/lists/${list}`)
    assert.isNull(page.edit)
    assert.equal(page.sharing, 'Archivée, en lecture seule')
    const mine = await pageProps(client, manager.cookies, '/my-lists')
    assert.deepEqual(mine.managed[0].lists, [])
    assert.equal(mine.archived[0].name, 'Brumefête')
    assert.equal(mine.archived[0].owner, 'Orcelin')
    const refused = await recipient.send('put', `/lists/${list}`, {
      name: 'Changée',
      occasionOn: null,
      groupIds: [],
    })
    refused.assertStatus(409)
    assert.deepEqual(await sharedWith(list), [family])
    const removed = await recipient.send('delete', `/lists/${list}`)
    removed.assertStatus(200)
  })

  test('LST-4 sharing with a Group of the acting Manager but not of the Recipient is refused', async ({
    assert,
    client,
  }) => {
    const { send } = await signIn(client, lea)
    const club = await makeGroup('Pétanque')
    const papy = await makePerson('Papy', [club])
    await appoint(lea.id, papy)
    const managerOnly = await makeGroup('Amis', lea.id)
    const list = await makeList(papy, [club])

    const refusals = []
    for (const groupId of [managerOnly, randomUUIDv7()]) {
      const change = { name: 'Refusée', occasionOn: null, groupIds: [club, groupId] }
      const created = await send('post', '/lists', { ...change, personId: papy })
      created.assertStatus(422)
      const updated = await send('put', `/lists/${list}`, change)
      updated.assertStatus(422)
      refusals.push([created.body(), updated.body()])
    }
    // An unknown Group and someone else's Group are told apart nowhere.
    assert.deepEqual(refusals[0], refusals[1])
    assert.equal(refusals[0][0].message, 'Choisis seulement des Groupes de cette Personne.')
    assert.deepEqual(await sharedWith(list), [club])
    assert.deepEqual(listNames(await db.from('lists').select('name')), ['Brumefête'])
    const accepted = await send('put', `/lists/${list}`, {
      name: 'Acceptée',
      occasionOn: null,
      groupIds: [club],
    })
    accepted.assertStatus(200)
  })

  test('LST-5 a List disappears at the next request when the reader or the Recipient leaves the Group', async ({
    assert,
    client,
  }) => {
    const { cookies } = await signIn(client, paul)
    const recipient = await signIn(client, lea)
    const family = await makeGroup('Famille', lea.id, paul.id)
    const list = await makeList(lea.id, [family])

    for (const person of [paul, lea]) {
      assert.equal(await status(client, cookies, list), 200)
      // Only the membership goes: the sharing row stays, so the rule itself must refuse.
      await leaveGroup(person.id, family)
      assert.deepEqual(await sharedWith(list), [family])
      assert.equal(await status(client, cookies, list), 404)
      await joinGroup(person.id, family)
    }
    // For its Recipient, a List that only a Group they left could see is a Draft.
    await leaveGroup(lea.id, family)
    const mine = await pageProps(client, recipient.cookies, '/my-lists')
    assert.equal(mine.lists[0].badge, 'Brouillon')
    const page = await pageProps(client, recipient.cookies, `/lists/${list}`)
    assert.equal(page.sharing, 'Brouillon : personne d’autre que toi ne la voit')
    assert.deepEqual(page.edit.selectedGroups, [])
  })

  test('LST-5 removing the Recipient from a Group stops sharing their Lists there and nowhere else', async ({
    assert,
    client,
  }) => {
    const { send } = await signIn(client, admin)
    const reader = await signIn(client, paul)
    const papy = await makePerson('Papy')
    const mamie = await makePerson('Mamie')
    const family = await makeGroup('Famille', papy, mamie, paul.id)
    const club = await makeGroup('Pétanque', papy)
    const list = await makeList(papy, [family, club])
    const other = await makeList(mamie, [family])

    const removed = await send('delete', `/admin/groups/${family}/people/${papy}`)
    removed.assertStatus(200)
    assert.deepEqual(await sharedWith(list), [club])
    assert.deepEqual(await sharedWith(other), [family])
    // Coming back does not share the List again.
    await joinGroup(papy, family)
    assert.equal(await status(client, reader.cookies, list), 404)
  })

  test('LST-6 a Manager sees the Lists shared with the Groups of the Person they manage', async ({
    assert,
    client,
  }) => {
    const { cookies, send } = await signIn(client, lea)
    const papy = await makePerson('Papy')
    const gerard = await makePerson('Gérard')
    const club = await makeGroup('Pétanque', papy, gerard)
    const list = await makeList(gerard, [club])

    assert.equal(await status(client, cookies, list), 404)
    await appoint(lea.id, papy)
    assert.equal(await status(client, cookies, list), 200)
    const refused = await send('delete', `/lists/${list}`)
    refused.assertStatus(403)
  })

  test('LST-6 the rights of a managed Person who is also a Manager do not pass on', async ({
    assert,
    client,
  }) => {
    const { cookies } = await signIn(client, lea)
    await signIn(client, paul)
    const papy = await makePerson('Papy')
    await appoint(lea.id, paul.id)
    await appoint(paul.id, papy)
    const own = await makeList(paul.id)
    const beyond = await makeList(papy)

    assert.equal(await status(client, cookies, own), 200)
    assert.equal(await status(client, cookies, beyond), 404)
    const mine = await pageProps(client, cookies, '/my-lists')
    assert.deepEqual(listNames(mine.managed), [paul.name])
  })

  test('LST-7 changing or deleting the List of someone else answers 403, or 404 when it is hidden', async ({
    assert,
    client,
  }) => {
    const member = await signIn(client, paul)
    const adminSession = await signIn(client, admin)
    const stranger = await signIn(client, zoe)
    await signIn(client, lea)
    const guest = managerApi(client, sessionCookies(await client.get('/login')))
    const family = await makeGroup('Famille', lea.id, paul.id, admin.id)
    const list = await makeList(lea.id, [family])
    const change = { name: 'Détournée', occasionOn: '2027-01-01', groupIds: [] }

    for (const [send, expected] of [
      [member.send, 403],
      [adminSession.send, 403],
      [stranger.send, 404],
      [guest, 302],
    ] as const) {
      const updated = await send('put', `/lists/${list}`, change)
      updated.assertStatus(expected)
      const removed = await send('delete', `/lists/${list}`)
      removed.assertStatus(expected)
      const created = await send('post', '/lists', { ...change, personId: lea.id })
      created.assertStatus(expected === 302 ? 302 : 404)
    }
    const rows = await db.from('lists').select('name', 'occasion_on')
    assert.deepEqual(rows, [{ name: 'Brumefête', occasion_on: null }])
    assert.deepEqual(await sharedWith(list), [family])
  })

  test('LST-7 rights lost while the request is running are checked again before writing')
    .with(['post', 'put', 'delete'])
    .run(async ({ assert, client }, method) => {
      const { send } = await signIn(client, lea)
      const papy = await makePerson('Papy')
      await appoint(lea.id, papy)
      const list = await makeList(papy)
      const handle = AccountMiddleware.prototype.handle
      mock.method(
        AccountMiddleware.prototype,
        'handle',
        function (
          this: AccountMiddleware,
          ctx: Parameters<typeof handle>[0],
          next: Parameters<typeof handle>[1]
        ) {
          return handle.call(this, ctx, async () => {
            await db.from('managers').delete()
            return next()
          })
        }
      )
      try {
        const refused = await send(
          method as 'post' | 'put' | 'delete',
          method === 'post' ? '/lists' : `/lists/${list}`,
          {
            personId: papy,
            name: 'Tardive',
            occasionOn: null,
            groupIds: [],
          }
        )
        refused.assertStatus(404)
        assert.deepEqual(listNames(await db.from('lists').select('name')), ['Brumefête'])
      } finally {
        mock.restoreAll()
      }
    })

  test('An update saves the name, the date and the Groups together', async ({ assert, client }) => {
    const { cookies, send } = await signIn(client, lea)
    const family = await makeGroup('Famille', lea.id)
    const friends = await makeGroup('Amis', lea.id)
    const list = await makeList(lea.id, [family], { occasionOn: '2027-12-25' })
    const page = await pageProps(client, cookies, `/lists/${list}`)
    assert.deepEqual(page.edit.selectedGroups, [family])
    assert.equal(page.edit.occasionOn, '2027-12-25')
    assert.equal(page.sharing, 'Partagée avec Famille')

    const updated = await send('put', `/lists/${list}`, {
      personId: zoe.id,
      name: '  Mes 30 ans  ',
      occasionOn: '2028-02-29',
      groupIds: [friends],
    })
    updated.assertStatus(200)
    const row = await db.from('lists').firstOrFail()
    assert.equal(row.name, 'Mes 30 ans')
    assert.equal(row.occasion_on, '2028-02-29')
    assert.equal(row.person_id, lea.id)
    assert.deepEqual(await sharedWith(list), [friends])
    const cleared = await send('put', `/lists/${list}`, {
      name: 'Mes 30 ans',
      occasionOn: null,
      groupIds: [friends, family],
    })
    cleared.assertStatus(200)
    const after = await pageProps(client, cookies, `/lists/${list}`)
    assert.equal(after.date, 'Sans date')
    assert.equal(after.sharing, 'Partagée avec Amis et Famille')
  })

  test('A List needs a visible name of 80 characters at most, a real day and its Groups', async ({
    assert,
    client,
  }) => {
    const { send } = await signIn(client, lea)
    const valid = { personId: lea.id, name: 'é'.repeat(80), occasionOn: null, groupIds: [] }
    const accepted = await send('post', '/lists', valid)
    accepted.assertStatus(201)
    for (const [change, message] of [
      [{ name: 'é'.repeat(81) }, 'Indique un nom de 80 caractères maximum.'],
      [{ name: '\u200b' }, 'Indique un nom visible.'],
      [{ name: '   ' }, 'Indique un nom.'],
      [{ name: null }, 'Indique un nom.'],
      [{ occasionOn: '2027-02-29' }, 'Indique une date valide.'],
      [{ occasionOn: '25/12/2027' }, 'Indique une date valide.'],
      [{ occasionOn: undefined }, 'Indique une date valide.'],
      [{ groupIds: undefined }, 'Choisis les Groupes de la liste.'],
    ] as const) {
      const refused = await send('post', '/lists', { ...valid, ...change })
      refused.assertStatus(422)
      assert.equal(refused.body().errors[0].message, message)
    }
    assert.lengthOf(await db.from('lists').select('id'), 1)
  })

  test('Deleting a List removes its sharing and leaves the others', async ({ assert, client }) => {
    const { cookies, send } = await signIn(client, lea)
    const family = await makeGroup('Famille', lea.id)
    const list = await makeList(lea.id, [family])
    const kept = await makeList(lea.id, [family], { name: 'Gardée' })
    const page = await pageProps(client, cookies, `/lists/${list}`)
    assert.equal(page.removal.title, 'Supprimer « Brumefête » ?')
    assert.equal(
      page.labels.delete_help,
      'La liste et ses souhaits seront supprimés. Si quelqu’un avait réservé un souhait, il sera prévenu.'
    )
    const removed = await send('delete', `/lists/${list}`)
    removed.assertStatus(200)
    assert.deepEqual(removed.body(), { href: '/my-lists', message: 'Liste supprimée.' })
    assert.deepEqual(await sharedWith(list), [])
    assert.deepEqual(await sharedWith(kept), [family])
  })

  test('LST-8 the home shows People by Group with the next occasions first and none of my Lists', async ({
    assert,
    client,
  }) => {
    const { cookies } = await signIn(client, lea)
    const family = await makeGroup('Famille', lea.id)
    const friends = await makeGroup('Amis', lea.id)
    const aude = await makePerson('Aude', [family])
    const bastien = await makePerson('Bastien', [family, friends])
    const celia = await makePerson('Célia', [family])
    await makePerson('Zélie', [family])
    await makePerson('Émile', [family])
    await makeList(lea.id, [family, friends], { name: 'La mienne', occasionOn: day(1) })
    await makeList(aude, [family], { name: 'Éclipse' })
    await makeList(aude, [family], { name: 'Zénith' })
    await makeList(aude, [family], { name: 'Aurore' })
    await makeList(bastien, [family, friends], { name: 'Dans dix jours', occasionOn: day(10) })
    await makeList(bastien, [family], { name: 'Dans deux jours', occasionOn: day(2) })
    await makeList(bastien, [family], { name: 'Passée', occasionOn: day(-3) })
    await makeList(bastien, [family], { name: 'Sans jour' })
    await makeList(celia, [family], { name: 'Dans cinq jours', occasionOn: day(5) })

    assert.deepEqual(await homeOutline(client, cookies), [
      { owner: null, name: 'Amis', people: [['Bastien', 'Dans dix jours']] },
      {
        owner: null,
        name: 'Famille',
        people: [
          ['Bastien', 'Dans deux jours', 'Dans dix jours', 'Sans jour', 'Passée'],
          ['Célia', 'Dans cinq jours'],
          ['Aude', 'Aurore', 'Éclipse', 'Zénith'],
          ['Émile'],
          ['Zélie'],
        ],
      },
    ])
    const { groups } = await pageProps(client, cookies, '/')
    const card = groups[1].people[1].lists[0]
    assert.equal(card.countdown, 'dans 5 jours')
    assert.sameMembers(Object.keys(card), [
      'id',
      'href',
      'name',
      'date',
      'countdown',
      'badge',
      'photos',
      'count',
    ])
  })

  test('LST-8 the other Groups of managed People follow under their name', async ({
    assert,
    client,
  }) => {
    const { cookies } = await signIn(client, lea)
    const family = await makeGroup('Famille', lea.id)
    const club = await makeGroup('Aquarelle')
    const papy = await makePerson('Papy', [family, club])
    const gerard = await makePerson('Gérard', [club])
    await appoint(lea.id, papy)
    await makeList(papy, [club], { name: 'Boules' })
    await makeList(gerard, [club], { name: 'Pinceaux' })

    assert.deepEqual(await homeOutline(client, cookies), [
      { owner: null, name: 'Famille', people: [['Papy']] },
      { owner: 'Groupes de Papy', name: 'Aquarelle', people: [['Gérard', 'Pinceaux']] },
    ])
    await db.from('people').where({ id: papy }).update({ name: 'Émile' })
    const [, renamed] = await homeOutline(client, cookies)
    assert.equal(renamed.owner, 'Groupes d’Émile')
  })

  test('LST-14 a Person with only hidden Lists appears exactly like a Person without any List', async ({
    assert,
    client,
  }) => {
    const { cookies } = await signIn(client, lea)
    const family = await makeGroup('Famille', lea.id)
    const papy = await makePerson('Papy', [family])
    const elsewhere = await makeGroup('Ailleurs', papy)
    // A Manager who can open the Draft still reads the same home as any other member.
    await appoint(lea.id, papy)
    const read = async () => {
      const page = await visit(client, cookies, '/')
      page.assertStatus(200)
      const { groups } = page.body().props
      return groups.filter((entry: { owner: string | null }) => entry.owner === null)
    }
    const without = await read()
    assert.deepEqual(
      without[0].people.map((person: { name: string; lists: [] }) => [person.name, person.lists]),
      [['Papy', []]]
    )
    for (const [groupIds, archived] of [
      [[], false],
      [[family], true],
      [[elsewhere], false],
    ] as const) {
      const list = await makeList(papy, [...groupIds], { archived })
      assert.deepEqual(await read(), without)
      await db.from('lists').where({ id: list }).delete()
    }
    await makeList(papy, [family])
    assert.notDeepEqual(await read(), without)
  })

  test('LST-12 a Person who opens an Account finds the Lists their Managers had created', async ({
    assert,
    client,
  }) => {
    const { send } = await signIn(client, lea)
    const papy = await makeInvitation('Papy')
    await appoint(lea.id, papy.id)
    const created = await send('post', '/lists', {
      personId: papy.id,
      name: 'Noël de Papy',
      occasionOn: null,
      groupIds: [],
    })
    created.assertStatus(201)
    const cookies = sessionCookies(await client.get(`/invitation/${papy.token}`))
    const path = `/link/invitation/${papy.token}`
    const options = await requestOptions(client, path, cookies)
    const accepted = await postWithSession(
      client,
      path,
      cookies,
      registration(options.body().challenge)
    )
    accepted.assertStatus(200)
    const mine = await pageProps(client, sessionCookies(accepted), '/my-lists')
    assert.deepEqual(listNames(mine.lists), ['Noël de Papy'])
    assert.isNotNull(mine.lists[0].href)
  })

  test('ADM-11 deleting a Group keeps People and Lists, and a List without another Group becomes a Draft', async ({
    assert,
    client,
  }) => {
    const { send } = await signIn(client, admin)
    const recipient = await signIn(client, lea)
    const reader = await signIn(client, paul)
    const family = await makeGroup('Famille', lea.id, paul.id)
    const friends = await makeGroup('Amis', lea.id, paul.id)
    const only = await makeList(lea.id, [family], { name: 'Seule' })
    const both = await makeList(lea.id, [family, friends], { name: 'Double' })

    const removed = await send('delete', `/admin/groups/${family}`)
    removed.assertStatus(200)
    assert.lengthOf(await db.from('people').whereIn('id', [lea.id, paul.id]), 2)
    const { lists } = await pageProps(client, recipient.cookies, '/my-lists')
    assert.deepEqual(
      lists.map((card: { name: string; badge: string }) => [card.name, card.badge]),
      [
        ['Double', null],
        ['Seule', 'Brouillon'],
      ]
    )
    assert.equal(await status(client, reader.cookies, only), 404)
    assert.equal(await status(client, reader.cookies, both), 200)
  })

  test('ADM-12 a Person in two Groups keeps the same Lists, and joining a Group shares none', async ({
    assert,
    client,
  }) => {
    const { send } = await signIn(client, admin)
    const reader = await signIn(client, paul)
    const newcomer = await signIn(client, zoe)
    const papy = await makePerson('Papy')
    const family = await makeGroup('Famille', papy, paul.id)
    const friends = await makeGroup('Amis', papy, paul.id)
    const club = await makeGroup('Pétanque', zoe.id)
    const list = await makeList(papy, [family, friends])

    const added = await send('post', `/admin/groups/${club}/people`, { personIds: [papy] })
    added.assertStatus(200)
    assert.sameMembers(await sharedWith(list), [family, friends])
    assert.equal(await status(client, newcomer.cookies, list), 404)
    const { groups } = await pageProps(client, reader.cookies, '/')
    assert.lengthOf(groups, 2)
    for (const entry of groups) {
      assert.deepEqual(entry.people, groups[0].people)
      assert.equal(entry.people[0].id, papy)
      assert.equal(entry.people[0].lists[0].id, list)
    }
    assert.lengthOf(await db.from('people').where('name', 'Papy'), 1)
  })

  test('MGR-2 a Manager acts on the Lists of the Person, and loses every right at the next request', async ({
    assert,
    client,
  }) => {
    const { cookies, send } = await signIn(client, lea)
    const papy = await makePerson('Papy')
    const gerard = await makePerson('Gérard')
    const club = await makeGroup('Pétanque', papy, gerard)
    const shared = await makeList(gerard, [club])
    await appoint(lea.id, papy)
    const change = { name: 'Boules', occasionOn: null, groupIds: [club] }
    const created = await send('post', '/lists', { ...change, personId: papy })
    created.assertStatus(201)
    const path = created.body().href
    const updated = await send('put', path, { ...change, name: 'Cochonnet' })
    updated.assertStatus(200)
    const before = await homeOutline(client, cookies)
    assert.deepEqual(before, [
      { owner: 'Groupes de Papy', name: 'Pétanque', people: [['Gérard', 'Brumefête']] },
    ])

    const resigned = await send('delete', `/me/managed/${papy}`)
    resigned.assertStatus(200)
    const page = await visit(client, cookies, path)
    page.assertStatus(404)
    assert.equal(await status(client, cookies, shared), 404)
    for (const [method, target] of [
      ['put', path],
      ['delete', path],
      ['post', '/lists'],
    ] as const) {
      const refused = await send(method, target, { ...change, personId: papy })
      refused.assertStatus(404)
    }
    assert.deepEqual(await homeOutline(client, cookies), [])
    const mine = await pageProps(client, cookies, '/my-lists')
    assert.deepEqual(mine.managed, [])
    assert.lengthOf(await db.from('lists').where('name', 'Cochonnet'), 1)
  })

  test('MGR-5 My Lists warns a single Manager until a second Manager or an Account exists', async ({
    assert,
    client,
  }) => {
    const { cookies } = await signIn(client, lea)
    await signIn(client, paul)
    const papy = await makePerson('Papy')
    await appoint(lea.id, papy)
    const warning = async () => {
      const mine = await pageProps(client, cookies, '/my-lists')
      return mine.managed[0].warning
    }
    const text =
      "Tu gères Papy sans personne d'autre. Si Papy veut t'offrir quelque chose, personne ne pourra l'enregistrer. Demande à un admin d'ajouter quelqu'un."
    assert.equal(await warning(), text)
    await appoint(paul.id, papy)
    assert.isNull(await warning())
    await db.from('managers').where('manager_person_id', paul.id).delete()
    assert.equal(await warning(), text)
    await openAccount(papy)
    assert.isNull(await warning())
  })
})
