import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { demoPeople } from '#services/demo_account'
import { managerApi, managerSession } from '#tests/helpers/managers'
import { makeGroup, makeList, pageProps, sharedWith, visit } from '#tests/helpers/lists'
import { makeWish } from '#tests/helpers/wishes'
import { clearPeople, makeReservation, reservationOf } from '#tests/helpers/reservations'

const [admin, lea, paul, zoe] = demoPeople

async function signIn(client: ApiClient, person: (typeof demoPeople)[number]) {
  const cookies = await managerSession(client, person)
  return { cookies, send: managerApi(client, cookies) }
}

/** Léa and Paul each own a List, in two Groups that Zoé shares. */
async function scene(client: ApiClient) {
  const [boss, owner, giver, member] = [
    await signIn(client, admin),
    await signIn(client, lea),
    await signIn(client, paul),
    await signIn(client, zoe),
  ]
  const groups = [
    await makeGroup('Rives', lea.id, paul.id, zoe.id),
    await makeGroup('Dunes', lea.id, paul.id, zoe.id),
  ]
  const [list, theirs] = [await makeList(lea.id, groups), await makeList(paul.id, groups)]
  const [wish, gift] = [await makeWish(list, 'Théière'), await makeWish(theirs, 'Boussole')]
  return { boss, owner, giver, member, groups, list, theirs, wish, gift }
}

test.group('Removals', (removals) => {
  removals.each.setup(async () => {
    await clearPeople()
    await limiter.clear()
    return clearPeople
  })

  test('ADM-8 deleting a Person needs their exact name and takes their Account, Lists, Reservations and sessions', async ({
    assert,
    client,
  }) => {
    const { boss, giver, theirs, wish, gift } = await scene(client)
    await makeReservation(paul.id, wish)
    await makeReservation(zoe.id, gift)
    const path = `/admin/people/${paul.id}`
    const count = async (table: string, column: string) => {
      const rows = await db.from(table).where(column, paul.id)
      return rows.length
    }
    for (const name of ['', 'Pau', `${paul.name}x`, lea.name]) {
      const refused = await boss.send('delete', path, { name })
      assert.include([409, 422], refused.status())
      assert.equal(await count('people', 'id'), 1)
      assert.isNotNull(await reservationOf(wish))
    }
    const open = await visit(client, giver.cookies, '/')
    open.assertStatus(200)
    const { id: accountId } = await db.from('accounts').where('person_id', paul.id).firstOrFail()
    const sessions = () => db.from('sessions').where('user_id', accountId)
    assert.isNotEmpty(await sessions())
    const deleted = await boss.send('delete', path, { name: paul.name })
    deleted.assertStatus(200)
    assert.deepEqual(
      [
        await count('people', 'id'),
        await count('accounts', 'person_id'),
        await count('lists', 'person_id'),
        await count('reservations', 'giver_person_id'),
      ],
      [0, 0, 0, 0]
    )
    assert.isEmpty(await sessions())
    assert.isNull(await db.from('wishes').where('list_id', theirs).first())
    const closed = await client.get('/').cookies(giver.cookies).redirects(0)
    closed.assertStatus(302)
    closed.assertHeader('location', '/login')
    // What someone else reserved on their List stays with that giver.
    const [kept] = await db.from('reservations')
    assert.containSubset(kept, { giver_person_id: zoe.id, wish_id: null })
    assert.isNotNull(kept.withdrawn_at)
  })

  test('ADM-9 the Wish of a deleted giver is free again, and the Admin reads the same page and answer either way', async ({
    assert,
    client,
  }) => {
    const read = []
    for (const reserved of [false, true]) {
      await clearPeople()
      const { boss, member, list, wish } = await scene(client)
      if (reserved) await makeReservation(paul.id, wish)
      // The Admin is outside these Groups: they learn nothing about these gifts here.
      const { person, labels } = await pageProps(client, boss.cookies, `/admin/people/${paul.id}`)
      const deleted = await boss.send('delete', `/admin/people/${paul.id}`, { name: paul.name })
      deleted.assertStatus(200)
      read.push({ person: { ...person, groups: [] }, labels, answer: deleted.text() })
      const { secrets } = await pageProps(client, member.cookies, `/lists/${list}`)
      assert.isNull(secrets.wishes[wish].reservation)
      const taken = await member.send('post', `/wishes/${wish}/reservation`, { giverId: zoe.id })
      taken.assertStatus(201)
    }
    const strip = (value: unknown) => JSON.stringify(value).replaceAll(/[0-9a-f-]{36}/g, 'id')
    assert.equal(strip(read[0]), strip(read[1]))
    assert.include(
      strip(read[1]),
      "Ses listes, son accès et ce que cette personne s'était engagée à offrir seront supprimés"
    )
  })

  test('ADM-10 leaving a Group takes the Lists of the Person out of it alone and keeps their Reservations', async ({
    assert,
    client,
  }) => {
    const { boss, giver, member, groups, list, theirs, wish } = await scene(client)
    const id = await makeReservation(paul.id, wish)
    const answers = []
    for (const group of groups) {
      const removed = await boss.send('delete', `/admin/groups/${group}/people/${paul.id}`)
      removed.assertStatus(200)
      answers.push(removed.text())
      const left = groups.slice(groups.indexOf(group) + 1)
      assert.deepEqual(await sharedWith(theirs), left)
      const page = await visit(client, member.cookies, `/lists/${theirs}`)
      page.assertStatus(left.length ? 200 : 404)
      const other = await sharedWith(list)
      assert.sameMembers(other, groups)
      const { secrets } = await pageProps(client, member.cookies, `/lists/${list}`)
      assert.equal(secrets.wishes[wish].reservation.label, `Réservé par ${paul.name}`)
    }
    assert.equal(answers[0], answers[1])
    const hidden = await visit(client, giver.cookies, `/lists/${list}`)
    hidden.assertStatus(404)
    const bought = await giver.send('put', `/reservations/${id}`, { status: 'bought' })
    bought.assertStatus(200)
  })
})
