import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { demoPeople } from '#services/demo_account'
import { appoint, joinGroup, makeList, pageProps } from '#tests/helpers/lists'
import { imageStatus, makeImage, makeWish } from '#tests/helpers/wishes'
import { clearPeople, makeReservation, onlyReservation } from '#tests/helpers/reservations'
import {
  makeSurprise,
  surpriseRow,
  surpriseScene,
  surprisesOf,
  type Member,
} from '#tests/helpers/surprises'

const [admin, lea, paul, zoe] = demoPeople

/** What the List of Léa may hold: nothing, or a Surprise of Paul, given by Zoé or by its author. */
const worlds = ['none', 'free', 'reserved', 'bought', 'own'] as const

async function fill(world: (typeof worlds)[number], list: string) {
  if (world === 'none') return {}
  const imageId = await makeImage(paul.id)
  const surprise = await makeSurprise(list, paul.id, 'Kaléidoscope', { image_id: imageId })
  if (world === 'free') return { surprise, imageId }
  const giver = world === 'own' ? paul : zoe
  const status = world === 'bought' ? 'bought' : 'reserved'
  const reservation = await makeReservation(giver.id, surprise, { status })
  return { surprise, imageId, giver, status, reservation }
}

test.group('Removals around Surprises', (removals) => {
  removals.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test(
    'What the Recipient deletes answers alike with or without Surprises, and the giver keeps the withdrawn copy'
  )
    .with([
      'List',
      'archived List',
      'List by a Manager',
      'Recipient without an Account',
      'Recipient',
      'Recipient who offers elsewhere',
    ])
    .run(async ({ assert, client }, deletion) => {
      const answers = []
      for (const world of worlds) {
        await clearPeople()
        await limiter.clear()
        const { boss, owner, author, member, group, list } = await surpriseScene(client)
        await makeWish(list, 'Théière')
        const made = await fill(world, list)
        if (deletion.endsWith('Manager')) await appoint(admin.id, lea.id)
        if (deletion === 'archived List')
          await db.from('lists').update({ archived_at: new Date().toISOString() })
        if (deletion === 'Recipient without an Account')
          await db.from('accounts').where('person_id', lea.id).delete()
        if (deletion.endsWith('elsewhere')) {
          const theirs = await makeList(paul.id, [group])
          await makeReservation(lea.id, await makeSurprise(theirs, lea.id, 'Boussole'))
        }
        const actor = deletion.endsWith('Manager') ? boss : owner
        const answer = deletion.startsWith('Recipient')
          ? await boss.send('delete', `/admin/people/${lea.id}`, { name: lea.name })
          : await actor.send('delete', `/lists/${list}`)
        answer.assertStatus(200)
        answers.push(answer.text().replaceAll(list, 'LIST'))
        if (deletion.endsWith('elsewhere')) {
          const left = await db.from('surprises')
          assert.deepEqual(
            left.map(({ title, author_person_id: by }) => [title, by]),
            [['Boussole', null]]
          )
        } else assert.lengthOf(await db.from('surprises'), 0)
        const { giver, status, reservation, imageId } = made
        if (!giver) {
          assert.lengthOf(await db.from('reservations'), 0)
          continue
        }
        const kept = await onlyReservation()
        assert.containSubset(kept, {
          id: reservation,
          status,
          surprise_id: null,
          wish_id: null,
          giver_person_id: giver.id,
          recipient_person_id: deletion.startsWith('Recipient') ? null : lea.id,
          snapshot: { title: 'Kaléidoscope', imageId },
        })
        assert.isNotNull(kept.withdrawn_at)
        const holder = giver === paul ? author : member
        const other = giver === paul ? member : author
        assert.equal(await imageStatus(client, holder.cookies, imageId!), 200)
        assert.equal(await imageStatus(client, other.cookies, imageId!), 404)
        if (!deletion.startsWith('Recipient')) {
          assert.equal(await imageStatus(client, owner.cookies, imageId!), 404)
          const refused = await owner.send('delete', `/reservations/${reservation}`)
          refused.assertStatus(404)
        }
        const bought = await holder.send('put', `/reservations/${reservation}`, {
          status: 'bought',
        })
        bought.assertStatus(200)
        const released = await holder.send('delete', `/reservations/${reservation}`)
        released.assertStatus(200)
      }
      assert.lengthOf(new Set(answers), 1)
    })

  test('Removing a reserved Surprise answers as for a free one, and its giver keeps the copy')
    .with(['author', 'Manager of the author', 'Admin'])
    .run(async ({ assert, client }, by) => {
      const answers = []
      for (const world of ['free', 'reserved', 'bought', 'own'] as const) {
        await clearPeople()
        const { boss, author, group, list } = await surpriseScene(client)
        await joinGroup(admin.id, group)
        await db
          .from('accounts')
          .where('person_id', admin.id)
          .update({ is_admin: by === 'Admin' })
        if (by.startsWith('Manager')) await appoint(admin.id, paul.id)
        const { surprise, giver, status, reservation } = await fill(world, list)
        const removed = await (by === 'author' ? author : boss).send(
          'delete',
          `/surprises/${surprise}`
        )
        removed.assertStatus(200)
        assert.deepEqual(removed.body(), {
          href: `/lists/${list}`,
          message: 'Surprise retirée.',
        })
        answers.push(removed.text().replaceAll(list, 'LIST'))
        assert.isNull(await surpriseRow(surprise!))
        if (!giver) {
          assert.lengthOf(await db.from('reservations'), 0)
          continue
        }
        const kept = await onlyReservation()
        assert.containSubset(kept, { id: reservation, status, surprise_id: null, list_id: list })
        assert.isNotNull(kept.withdrawn_at)
        assert.equal(kept.snapshot.title, 'Kaléidoscope')
      }
      assert.lengthOf(new Set(answers), 1)
    })

  test('Once a Surprise is withdrawn, an Admin and the other members no longer touch what its giver keeps', async ({
    assert,
    client,
  }) => {
    const { boss, owner, author, member, group, list } = await surpriseScene(client)
    await joinGroup(admin.id, group)
    const { surprise, reservation } = await fill('reserved', list)
    const removed = await author.send('delete', `/surprises/${surprise}`)
    removed.assertStatus(200)
    for (const [actor, status] of [
      [boss, 403],
      [author, 403],
      [owner, 404],
    ] as Array<[Member, number]>) {
      const refused = await actor.send('delete', `/reservations/${reservation}`)
      refused.assertStatus(status)
    }
    const again = await member.send('post', `/surprises/${surprise}/reservation`)
    again.assertStatus(404)
    assert.deepEqual((await surprisesOf(client, member, list))!.items, [])
  })

  test('Deleting the author, the giver or a Group leaves the Surprise and answers alike')
    .with(['author', 'giver', 'Group', 'membership'])
    .run(async ({ assert, client }, change) => {
      const answers = []
      for (const world of worlds) {
        await clearPeople()
        await limiter.clear()
        const { boss, author, member, group, list } = await surpriseScene(client)
        await appoint(admin.id, lea.id)
        // Paul must not keep the List through Papy, a member of the same Group.
        await db.from('managers').where('manager_person_id', paul.id).delete()
        const { surprise, giver } = await fill(world, list)
        const person = change === 'giver' ? zoe : paul
        const answer =
          change === 'Group'
            ? await boss.send('delete', `/admin/groups/${group}`)
            : change === 'membership'
              ? await boss.send('delete', `/admin/groups/${group}/people/${person.id}`)
              : await boss.send('delete', `/admin/people/${person.id}`, { name: person.name })
        answer.assertStatus(200)
        answers.push(answer.text())
        if (!surprise) continue
        const { author_person_id: authorId } = await surpriseRow(surprise)
        assert.equal(authorId, change === 'author' ? null : paul.id)
        const kept = await db.from('reservations')
        const gone = change === 'author' ? paul : change === 'giver' ? zoe : null
        assert.lengthOf(kept, giver && giver !== gone ? 1 : 0)
        for (const row of kept)
          assert.containSubset(row, { surprise_id: surprise, withdrawn_at: null })
        const { items } = (await surprisesOf(client, boss, list))!
        assert.lengthOf(items, 1)
        assert.equal(items[0]!.gift.reservation === null, kept.length === 0)
        if (change === 'membership') {
          assert.isNotNull(await surprisesOf(client, member, list))
          const refused = await author.send('delete', `/surprises/${surprise}`)
          refused.assertStatus(404)
        }
      }
      assert.lengthOf(new Set(answers), 1)
    })

  test('Deleting someone who is author, giver and Recipient at once leaves only what others gave them', async ({
    assert,
    client,
  }) => {
    const { boss, group, papy, list } = await surpriseScene(client)
    const theirs = await makeList(paul.id, [group])
    const given = await makeSurprise(list, paul.id, 'Proposée')
    await makeReservation(paul.id, given)
    const mine = await makeSurprise(theirs, papy, 'Reçue')
    await makeReservation(zoe.id, mine)
    await makeReservation(papy, await makeWish(theirs, 'Voulue'))
    const deleted = await boss.send('delete', `/admin/people/${paul.id}`, { name: paul.name })
    deleted.assertStatus(200)
    assert.lengthOf(await db.from('surprises'), 1)
    assert.containSubset(await surpriseRow(given), { author_person_id: null })
    const kept = await db.from('reservations')
    assert.sameMembers(
      kept.map((row) => JSON.parse(row.snapshot).title),
      ['Reçue', 'Voulue']
    )
    for (const row of kept) {
      assert.isNull(row.surprise_id)
      assert.isNull(row.recipient_person_id)
      assert.isNotNull(row.withdrawn_at)
    }
  })

  test('A Reservation sent while the Surprise or its List goes away never gets in the way')
    .with(['Surprise', 'List'])
    .run(async ({ assert, client }, target) => {
      const { owner, author, member, group } = await surpriseScene(client)
      for (let round = 0; round < 4; round++) {
        const list = await makeList(lea.id, [group])
        const surprise = await makeSurprise(list, paul.id)
        const reserve = () => member.send('post', `/surprises/${surprise}/reservation`)
        const act = () =>
          target === 'List'
            ? owner.send('delete', `/lists/${list}`)
            : author.send('delete', `/surprises/${surprise}`)
        const answers = await Promise.all(round % 2 ? [act(), reserve()] : [reserve(), act()])
        const [reserved, acted] = round % 2 ? answers.toReversed() : answers
        acted!.assertStatus(200)
        assert.include([201, 404], reserved!.status())
        assert.isNull(await surpriseRow(surprise))
      }
    })

  test('ADM-3 the administration pages hold neither the name nor the number of any List, Wish, Reservation or Surprise', async ({
    assert,
    client,
  }) => {
    const { boss, member, group, papy, list } = await surpriseScene(client)
    await db.from('lists').where('id', list).delete()
    const read = async () => {
      const pages = []
      for (const path of [
        '/admin/people',
        '/admin/groups',
        `/admin/groups/${group}`,
        ...[admin.id, lea.id, paul.id, zoe.id, papy].map((id) => `/admin/people/${id}`),
      ])
        pages.push(JSON.stringify(await pageProps(client, boss.cookies, path)))
      return pages
    }
    const before = await read()
    for (const owner of [lea.id, paul.id, papy, admin.id])
      for (const name of ['CANARY-Liste A', 'CANARY-Liste B']) {
        const made = await makeList(owner, [group], { name })
        await makeReservation(zoe.id, await makeWish(made, 'CANARY-Souhait'))
        await makeReservation(zoe.id, await makeSurprise(made, zoe.id, 'CANARY-Surprise'))
      }
    assert.deepEqual(await read(), before)
    // They hold the texts of the confirmations too, which name no List and count nothing.
    assert.include(before.join(), 'Ses listes, son accès')
    // The same names are there for who may read them.
    const home = await pageProps(client, member.cookies, '/')
    assert.include(JSON.stringify(home), 'CANARY-Liste A')
  })
})
