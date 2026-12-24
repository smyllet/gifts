import { randomUUIDv7 } from 'node:crypto'
import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { demoPeople } from '#services/demo_account'
import { sessionCookies } from '#tests/helpers/auth'
import { managerApi, managerSession } from '#tests/helpers/managers'
import {
  appoint,
  joinGroup,
  leaveGroup,
  makeGroup,
  makeList,
  makePerson,
  openAccount,
  pageProps,
} from '#tests/helpers/lists'
import { makeVariants, makeWish } from '#tests/helpers/wishes'
import {
  clearPeople,
  makeReservation,
  onlyReservation,
  reservationOf,
} from '#tests/helpers/reservations'

const [admin, lea, paul, zoe] = demoPeople
const unknown = '019b3f42-8500-7010-8000-00000000dead'
const forbidden = 'Seuls la Personne qui l’offre et ses Managers peuvent changer cette réservation.'

async function signIn(client: ApiClient, person: (typeof demoPeople)[number]) {
  const cookies = await managerSession(client, person)
  return { cookies, send: managerApi(client, cookies) }
}
type Member = Awaited<ReturnType<typeof signIn>>

/** Paul manages Papy; Léa owns the List; Zoé is a member; the Admin is in none of their Groups. */
async function scene(client: ApiClient, options = {}) {
  const [boss, owner, manager, member] = [
    await signIn(client, admin),
    await signIn(client, lea),
    await signIn(client, paul),
    await signIn(client, zoe),
  ]
  const group = await makeGroup('Rives', lea.id, paul.id, zoe.id)
  const papy = await makePerson('Papy', [group])
  await appoint(paul.id, papy)
  const list = await makeList(lea.id, [group], options)
  const wish = await makeWish(list, 'Théière')
  return { boss, owner, manager, member, group, papy, list, wish }
}

async function secretsOf(client: ApiClient, { cookies }: Member, list: string, query = '') {
  const { secrets } = await pageProps(client, cookies, `/lists/${list}${query}`)
  return secrets
}

async function giversOf(client: ApiClient, member: Member, list: string) {
  const { givers } = await secretsOf(client, member, list)
  return givers.map(({ id }: { id: string }) => id)
}

test.group('Reservations on behalf of someone', (group) => {
  group.each.setup(async () => {
    await clearPeople()
    await limiter.clear()
    return clearPeople
  })

  test('RSV-3 a Manager never gives on their own List for someone else, nor to the Person they manage', async ({
    assert,
    client,
  }) => {
    const { manager, group: rives, papy } = await scene(client)
    const own = await makeWish(await makeList(paul.id, [rives]), 'Boussole')
    const taken = await makeWish(await makeList(paul.id, [rives]), 'Longue-vue')
    await makeReservation(zoe.id, taken)
    const answers = []
    for (const wish of [own, taken, unknown])
      for (const body of [{ giverId: papy }, { giverId: 12 }, { giverId: unknown }]) {
        const answer = await manager.send('post', `/wishes/${wish}/reservation`, body)
        answer.assertStatus(404)
        answers.push(answer.text())
      }
    assert.lengthOf(new Set(answers), 1)
    // On a List of Papy, Paul gives as himself only.
    const papyList = await makeList(papy, [rives])
    const gift = await makeWish(papyList, 'Canne')
    assert.deepEqual(await giversOf(client, manager, papyList), [paul.id])
    const refused = await manager.send('post', `/wishes/${gift}/reservation`, { giverId: papy })
    refused.assertStatus(404)
    assert.equal(refused.text(), answers[0])
    assert.isNull(await reservationOf(gift))
    assert.isNull(await reservationOf(own))
  })

  test('RSV-3 naming the Person of the List, whom one manages, is a 404 whatever the state of the Wish', async ({
    assert,
    client,
  }) => {
    const { manager, member, group: rives, papy } = await scene(client)
    const list = await makeList(papy, [rives])
    const archived = await makeList(papy, [rives], { archived: true })
    const [free, mine, others, received, varied] = [
      await makeWish(list, 'Canne'),
      await makeWish(list, 'Casquette'),
      await makeWish(list, 'Pipe'),
      await makeWish(list, 'Plaid', { received_at: new Date().toISOString() }),
      await makeWish(list, 'Bottes'),
    ]
    const shelved = await makeWish(archived, 'Loupe')
    await makeVariants(varied, ['Brunes', 'Noires'])
    await makeReservation(paul.id, mine)
    await makeReservation(zoe.id, others)
    const missing = await manager.send('post', `/wishes/${unknown}/reservation`, { giverId: papy })
    missing.assertStatus(404)
    for (const wish of [free, mine, others, received, shelved, varied])
      for (const body of [
        { giverId: papy },
        { giverId: papy.toUpperCase() },
        { giverId: papy, variantId: unknown },
        { giverId: papy, variantId: 12 },
      ]) {
        const answer = await manager.send('post', `/wishes/${wish}/reservation`, body)
        answer.assertStatus(404)
        assert.equal(answer.text(), missing.text())
      }
    for (const wish of [free, received, shelved, varied]) assert.isNull(await reservationOf(wish))
    // Someone who does not manage that Person learns nothing by naming them: they read what any
    // Person they may not give for would get them, in every state they can see.
    for (const wish of [free, mine, others, received, varied]) {
      const [named, stranger] = [
        await member.send('post', `/wishes/${wish}/reservation`, { giverId: papy }),
        await member.send('post', `/wishes/${wish}/reservation`, { giverId: unknown }),
      ]
      assert.notEqual(named.status(), 404)
      assert.equal(named.status(), stranger.status())
      assert.equal(named.text(), stranger.text())
    }
  })

  test('RSV-4 a Manager gives for a Person who sees the List, and the others read that name', async ({
    assert,
    client,
  }) => {
    const { manager, member, papy, list, wish } = await scene(client)
    const shown = await secretsOf(client, manager, list)
    assert.deepEqual(
      shown.givers.map(({ name, text }: { name: string; text: string }) => [name, text]),
      [
        ['Moi', 'Je l’offre'],
        ['Papy', 'Papy l’offre'],
      ]
    )
    const given = await manager.send('post', `/wishes/${wish}/reservation`, { giverId: papy })
    given.assertStatus(201)
    assert.equal(given.body().message, `Réservé. ${lea.name} ne le voit pas.`)
    const { giver_person_id: giverId } = await onlyReservation()
    assert.equal(giverId, papy)
    for (const reader of [member, manager]) {
      const secrets = await secretsOf(client, reader, list)
      assert.equal(secrets.wishes[wish].reservation.label, 'Réservé par Papy')
    }
    const [mine, theirs] = [
      await secretsOf(client, manager, list),
      await secretsOf(client, member, list),
    ]
    assert.equal(mine.wishes[wish].change.buy.text, 'Papy l’a acheté')
    assert.equal(mine.wishes[wish].change.release.text, 'Papy ne l’offre plus')
    assert.isNull(theirs.wishes[wish].change)
  })

  test('RSV-4 a Person who does not see the List, a stranger and an unknown one are refused alike', async ({
    assert,
    client,
  }) => {
    const { manager, group: rives, papy, list, wish } = await scene(client)
    await leaveGroup(papy, rives)
    // Managed by Papy, not by Paul, although this Person sees the List.
    const leo = await makePerson('Léo', [rives])
    await appoint(papy, leo)
    assert.deepEqual(await giversOf(client, manager, list), [paul.id])
    const answers = []
    for (const giverId of [papy, leo, zoe.id, lea.id, admin.id, unknown]) {
      const refused = await manager.send('post', `/wishes/${wish}/reservation`, { giverId })
      refused.assertStatus(422)
      answers.push(refused.text())
    }
    assert.lengthOf(new Set(answers), 1)
    assert.isNull(await reservationOf(wish))
  })

  test('A Manager who only sees the List through someone is not offered themselves', async ({
    assert,
    client,
  }) => {
    const { manager, group: rives, papy, list, wish } = await scene(client)
    await leaveGroup(paul.id, rives)
    const { givers, wishes } = await secretsOf(client, manager, list)
    assert.deepEqual(
      givers.map(({ id, text }: { id: string; text: string }) => [id, text]),
      [[papy, 'Papy l’offre']]
    )
    assert.equal(wishes[wish].give.text, 'Papy l’offre')
    assert.equal(wishes[wish].give.label, 'Papy l’offre : Théière')
    const path = `/wishes/${wish}/reservation`
    const alone = await manager.send('post', path, { giverId: paul.id })
    alone.assertStatus(422)
    const unnamed = await manager.send('post', path)
    unnamed.assertStatus(422)
    assert.isNull(await reservationOf(wish))
    const given = await manager.send('post', path, { giverId: papy })
    given.assertStatus(201)
  })

  test(
    'Only a Manager of the Recipient is offered on a List that is archived or that no Group sees any more'
  )
    .with(['archived', 'left'])
    .run(async ({ assert, client }, state) => {
      const { manager, group: rives, papy, list, wish } = await scene(client)
      await appoint(paul.id, lea.id)
      assert.deepEqual(await giversOf(client, manager, list), [paul.id, papy])
      if (state === 'archived') await db.from('lists').update({ archived_at: '2026-01-01' })
      else await leaveGroup(lea.id, rives)
      assert.deepEqual(await giversOf(client, manager, list), [paul.id])
      const path = `/wishes/${wish}/reservation`
      const refused = await manager.send('post', path, { giverId: papy })
      assert.include([409, 422], refused.status())
      assert.isNull(await reservationOf(wish))
    })

  test('A Manager who gives twice reads the name of the Person who already gives', async ({
    assert,
    client,
  }) => {
    const { manager, papy, wish } = await scene(client)
    await makeReservation(papy, wish)
    for (const giverId of [papy, paul.id]) {
      const taken = await manager.send('post', `/wishes/${wish}/reservation`, { giverId })
      taken.assertStatus(409)
      assert.equal(taken.body().message, 'Papy vient de le réserver.')
    }
  })

  test('A Manager who has just lost the Person they manage no longer gives for them', async ({
    assert,
    client,
  }) => {
    const { manager, papy, wish } = await scene(client)
    const id = await makeReservation(papy, wish)
    await db.from('managers').where('managed_person_id', papy).delete()
    for (const [method, body] of [
      ['put', { status: 'bought' }],
      ['delete', {}],
    ] as const) {
      const refused = await manager.send(method, `/reservations/${id}`, body)
      refused.assertStatus(403)
    }
    await db.from('reservations').delete()
    const refused = await manager.send('post', `/wishes/${wish}/reservation`, { giverId: papy })
    refused.assertStatus(422)
    assert.isNull(await reservationOf(wish))
  })

  test('RSV-7 the giver and their Managers change the state, an Admin who sees the List only releases', async ({
    assert,
    client,
  }) => {
    const { boss, owner, manager, member, group: rives, papy, list, wish } = await scene(client)
    await joinGroup(admin.id, rives)
    const id = await makeReservation(papy, wish)
    const path = `/reservations/${id}`
    const refuse = async ({ send }: Member, status: number, methods: Array<'put' | 'delete'>) => {
      for (const method of methods)
        for (const body of [{ status: 'bought' }, { status: 'x' }, { variantId: unknown }]) {
          const refused = await send(method, path, body)
          refused.assertStatus(status)
          assert.equal(refused.body().message, status === 403 ? forbidden : 'Page introuvable')
        }
    }
    await refuse(member, 403, ['put', 'delete'])
    await refuse(owner, 404, ['put', 'delete'])
    await refuse(boss, 403, ['put'])
    for (const status of ['bought', 'reserved']) {
      const changed = await manager.send('put', path, { status })
      changed.assertStatus(200)
      const saved = await onlyReservation()
      assert.equal(saved.status, status)
    }
    const seen = await secretsOf(client, boss, list)
    const { change } = seen.wishes[wish]
    assert.isNull(change.buy)
    assert.isFalse(change.variants)
    assert.equal(change.release.text, 'Papy ne l’offre plus')
    // An Admin releases what is not theirs: nothing here says who is told, or not.
    assert.equal(change.release.help, '« Théière » redeviendra libre.')
    const released = await boss.send('delete', path)
    released.assertStatus(200)
    assert.isNull(await reservationOf(wish))
    const again = await makeReservation(papy, wish)
    const freed = await manager.send('delete', `/reservations/${again}`)
    freed.assertStatus(200)
    assert.isNull(await reservationOf(wish))
  })

  test('RSV-7 an Admin no longer releases the gift of a Wish withdrawn since they opened the page', async ({
    assert,
    client,
  }) => {
    const { boss, owner, manager, member, group: rives, papy, list, wish } = await scene(client)
    await joinGroup(admin.id, rives)
    const other = await makeWish(list, 'Carafe')
    const own = await makeWish(await makeList(admin.id, [rives]), 'Boussole')
    const ids = [await makeReservation(zoe.id, wish), await makeReservation(papy, other)]
    const hidden = await makeReservation(papy, own)
    const paths = ids.map((id) => `/reservations/${id}`)
    const seen = await secretsOf(client, boss, list)
    assert.isNotNull(seen.wishes[wish].change.release)
    const rows = () => db.from('reservations').orderBy('id')
    const recipients = async () => {
      const answers = [
        await owner.send('delete', paths[0]),
        await boss.send('delete', `/reservations/${hidden}`),
        await owner.send('delete', `/reservations/${unknown}`),
      ]
      for (const answer of answers) answer.assertStatus(404)
      return answers.map((answer) => answer.text())
    }
    const before = await recipients()

    for (const [reader, id] of [
      [owner, wish],
      [owner, other],
      [boss, own],
    ] as const) {
      const withdrawn = await reader.send('delete', `/wishes/${id}`)
      withdrawn.assertStatus(200)
    }
    const kept = await rows()
    assert.deepEqual(
      kept.map(({ wish_id: id }) => id),
      [null, null, null]
    )
    const [refused, ordinary] = [
      await boss.send('delete', paths[0]),
      await manager.send('delete', paths[0]),
    ]
    for (const answer of [refused, ordinary]) {
      answer.assertStatus(403)
      answer.assertBody({ message: forbidden })
    }
    assert.deepEqual(await recipients(), before)
    assert.lengthOf(new Set(before), 1)
    assert.deepEqual(await rows(), kept)

    for (const [index, sender] of [member, manager].entries()) {
      const released = await sender.send('delete', paths[index])
      released.assertStatus(200)
    }
    const left = await rows()
    assert.deepEqual(
      left.map(({ id }) => id),
      [hidden]
    )
  })

  test('RSV-7 a Manager of the Recipient, who gives nothing, is refused like any member', async ({
    client,
  }) => {
    const { member, papy, wish } = await scene(client)
    await appoint(zoe.id, lea.id)
    const id = await makeReservation(papy, wish)
    for (const method of ['put', 'delete'] as const) {
      const refused = await member.send(method, `/reservations/${id}`, { status: 'bought' })
      refused.assertStatus(403)
    }
  })

  test('RSV-8 an Admin who does not see the List, or who is its Recipient, gets the 404 of an unknown one', async ({
    assert,
    client,
  }) => {
    const { boss, group: rives, papy, wish } = await scene(client)
    const hidden = await makeReservation(paul.id, wish)
    const answers: string[] = []
    const refuse = async (id: string) => {
      for (const [method, body] of [
        ['put', { status: 'bought' }],
        ['put', { status: 'x' }],
        ['delete', {}],
      ] as const) {
        const refused = await boss.send(method, `/reservations/${id}`, body)
        refused.assertStatus(404)
        answers.push(refused.text())
      }
    }
    await refuse(hidden)
    await refuse(unknown)
    await joinGroup(admin.id, rives)
    const own = await makeWish(await makeList(admin.id, [rives]), 'Boussole')
    await refuse(await makeReservation(zoe.id, own))
    await db.from('reservations').where('wish_id', own).delete()
    // Even when this Admin manages the giver, with or without an Account.
    await appoint(admin.id, papy)
    const managed = await makeReservation(papy, own)
    await refuse(managed)
    await openAccount(papy)
    await refuse(managed)
    assert.lengthOf(new Set(answers), 1)
    assert.lengthOf(await db.from('reservations'), 2)
  })

  test('RSV-9 the Reservation outlives the access of its giver, who still buys and releases it')
    .with(['Group', 'sharing', 'archived'])
    .run(async ({ assert, client }, loss) => {
      const { boss, manager, member, group: rives, papy, list, wish } = await scene(client)
      const [red, blue] = await makeVariants(wish, ['Rouge', 'Bleue'])
      const ids = [await makeReservation(papy, wish, { variantId: red })]
      const path = `/reservations/${ids[0]}`
      if (loss === 'Group') for (const id of [papy, paul.id]) await leaveGroup(id, rives)
      if (loss === 'sharing') await db.from('list_groups').delete()
      if (loss === 'archived') await db.from('lists').update({ archived_at: '2026-01-01' })
      if (loss !== 'Group') await appoint(zoe.id, lea.id)
      const { cookies } = manager
      const page = await client.get(`/lists/${list}`).cookies(cookies)
      page.assertStatus(404)
      await db.from('wishes').where('id', wish).update({ title: 'Nouveau titre' })

      const followed = await manager.send('put', path, { variantId: blue })
      followed.assertStatus(422)
      assert.notInclude(followed.text(), 'Bleue')
      const bought = await manager.send('put', path, { status: 'bought' })
      bought.assertStatus(200)
      assert.notInclude(bought.text(), 'Nouveau titre')
      const kept = await onlyReservation()
      assert.equal(kept.variant_id, red)
      assert.equal(kept.snapshot.title, 'Théière')
      const others = await secretsOf(client, member, list)
      const { reservation } = others.wishes[wish]
      assert.equal(reservation.label, 'Acheté par Papy')
      const stranger = await boss.send('delete', path)
      stranger.assertStatus(404)
      const released = await manager.send('delete', path)
      released.assertStatus(200)
      assert.isNull(await reservationOf(wish))
    })

  test('A Manager who still sees the List does not change the Variant for a giver who has lost it', async ({
    assert,
    client,
  }) => {
    const { manager, group: rives, papy, list, wish } = await scene(client)
    const [red, blue] = await makeVariants(wish, ['Rouge', 'Bleue'])
    const id = await makeReservation(papy, wish, { variantId: red })
    const variants = async () => {
      const secrets = await secretsOf(client, manager, list)
      return secrets.wishes[wish].change.variants as boolean
    }
    assert.isTrue(await variants())
    await leaveGroup(papy, rives)
    assert.isFalse(await variants())
    const followed = await manager.send('put', `/reservations/${id}`, { variantId: blue })
    followed.assertStatus(422)
    const saved = await onlyReservation()
    assert.equal(saved.variant_id, red)
  })

  test('RSV-12 a Manager reads the Reservations of the Person they manage and none on their own Lists', async ({
    assert,
    client,
  }) => {
    const { manager, member, group: rives, papy } = await scene(client)
    const theirs = await makeList(papy, [rives])
    const gift = await makeWish(theirs, 'Canne')
    await makeReservation(zoe.id, gift)
    const own = await makeList(paul.id, [rives])
    const taken = await makeWish(own, 'Boussole')
    await makeReservation(papy, taken)
    const read = await secretsOf(client, manager, theirs)
    assert.equal(read.wishes[gift].reservation.label, `Réservé par ${zoe.name}`)
    assert.isNull(await secretsOf(client, manager, own))
    const page = await pageProps(client, manager.cookies, `/wishes/${taken}`)
    assert.isNull(page.secrets)
    const other = await secretsOf(client, member, own)
    assert.equal(other.wishes[taken].reservation.label, 'Réservé par Papy')
  })

  test('LST-9 the neutral view of a List and of its Wishes holds no secret and offers nothing')
    .with(['neutral', '', 'NEUTRAL', 'full', 'neutral&view=full'])
    .run(async ({ assert, client }, view) => {
      const { boss, member, papy, list, wish } = await scene(client)
      // A member, then a Manager of the Recipient.
      await appoint(admin.id, lea.id)
      await makeReservation(papy, wish)
      for (const { cookies } of [member, boss]) {
        const ordinary = await client.get(`/lists/${list}`).cookies(cookies)
        assert.include(ordinary.text(), 'Papy')
        let browser = cookies
        for (const path of [`/lists/${list}`, `/wishes/${wish}`]) {
          const page = await client.get(`${path}?view=${view}`).cookies(browser)
          page.assertStatus(200)
          browser = { ...browser, ...sessionCookies(page) }
          assert.notInclude(page.text(), 'Papy')
          assert.notInclude(page.text(), '/reservation')
          const props = await pageProps(client, browser, `${path}?view=${view}`)
          assert.isNull(props.secrets)
          assert.isTrue(props.neutral.active)
          // Every way out of the page stays neutral.
          const links = [props.homeUrl, props.myListsUrl, props.meUrl]
          const { people, groups } = props.adminNavigation ?? {}
          if (cookies === boss.cookies) links.push(people.href, groups.href)
          if (props.list) links.push(props.list.href)
          else links.push(...props.wishes.map(({ href }: { href: string }) => href))
          for (const link of links) assert.match(link, /\?view=neutral$/)
          for (const change of [props.edit, props.removal, props.wishActions])
            assert.isTrue(change === null || change === undefined)
        }
        for (const path of ['/', '/my-lists']) {
          const props = await pageProps(client, browser, `${path}?view=${view}`)
          const hrefs = JSON.stringify(props).match(/\/lists\/[^"]+/g) ?? []
          for (const href of hrefs) assert.match(href, /\?view=neutral$/)
        }
      }
    })

  test('The neutral view empties the history, and the Recipient is not offered it', async ({
    assert,
    client,
  }) => {
    const { member, owner, group: rives, papy, list } = await scene(client)
    const read = async ({ cookies }: Member, query: string) => {
      const page = await client
        .get(`/lists/${list}${query}`)
        .cookies(cookies)
        .header('X-Inertia', 'true')
        .header('X-Inertia-Version', '1')
      return page.body()
    }
    const neutral = await read(member, '?view=neutral')
    assert.isTrue(neutral.clearHistory)
    assert.isTrue(neutral.encryptHistory)
    const left = await member.send('delete', '/neutral-view')
    left.assertStatus(303)
    const ordinary = await read(member, '')
    assert.isNotTrue(ordinary.clearHistory)
    assert.isFalse(ordinary.props.neutral.active)
    // The banner only suggests it when the Recipient has no Account of their own.
    assert.isFalse(ordinary.props.neutral.suggested)
    const papyList = await makeList(papy, [rives])
    const { neutral: mode } = await pageProps(client, member.cookies, `/lists/${papyList}`)
    assert.isTrue(mode.suggested)
    for (const query of ['', '?view=neutral']) {
      const own = await read(owner, query)
      assert.isNull(own.props.neutral)
      assert.isNull(own.props.secrets)
      assert.isNotNull(own.props.edit)
    }
  })

  test('A Person deleted with their own gifts and Lists leaves only what others gave them', async ({
    assert,
    client,
  }) => {
    const { boss, group: rives, papy, wish } = await scene(client)
    const papyWish = await makeWish(await makeList(papy, [rives]), 'Canne')
    await makeReservation(papy, wish)
    const given = await makeReservation(paul.id, papyWish)
    const deleted = await boss.send('delete', `/admin/people/${papy}`, { name: 'Papy' })
    deleted.assertStatus(200)
    const kept = await onlyReservation()
    assert.containSubset(kept, { id: given, wish_id: null, recipient_person_id: null })
    assert.isNotNull(kept.withdrawn_at)
    // The giver goes too: nothing is left of the gift.
    const gone = await boss.send('delete', `/admin/people/${paul.id}`, { name: paul.name })
    gone.assertStatus(200)
    assert.lengthOf(await db.from('reservations'), 0)
    assert.isNotNull(await db.from('wishes').where('id', wish).first())
  })

  test('A giver named by a value that is no identifier is refused by the form', async ({
    assert,
    client,
  }) => {
    const { manager, wish } = await scene(client)
    for (const giverId of ['x', 12, {}, [randomUUIDv7()]]) {
      const refused = await manager.send('post', `/wishes/${wish}/reservation`, { giverId })
      refused.assertStatus(422)
    }
    assert.isNull(await reservationOf(wish))
  })
})
