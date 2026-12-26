import { mock } from 'node:test'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { SecrecyService } from '#secrecy/secrecy_service'
import { demoPeople } from '#services/demo_account'
import { joinGroup, leaveGroup, visit } from '#tests/helpers/lists'
import { clearPeople, makeReservation } from '#tests/helpers/reservations'
import { makeSurprise, surpriseForm, surpriseScene } from '#tests/helpers/surprises'
import { imageStatus, makeImage, makeWish } from '#tests/helpers/wishes'

const [, , paul, zoe] = demoPeople

/** Takes a row away, to write it again later in a single statement. */
async function takeAway(table: string, id: string) {
  const row = await db.from(table).where('id', id).firstOrFail()
  await db.from(table).where('id', id).delete()
  return row
}

/**
 * Sends `writes` right after (or before) the nth check of the access to a List. They are not
 * awaited: the only connection serves in order, so they pass before any later read made outside
 * the transaction of the check, and after it otherwise.
 */
function aroundCheck(nth: number, when: 'before' | 'after', writes: () => Promise<unknown>[]) {
  const original = SecrecyService.openList
  const sent: Promise<unknown>[] = []
  let calls = 0
  const { mock: checks } = mock.method(
    SecrecyService,
    'openList',
    async (...args: Parameters<typeof original>) => {
      const now = ++calls === nth
      if (now && when === 'before') sent.push(...writes())
      const list = await original.apply(SecrecyService, args)
      if (now && when === 'after') sent.push(...writes())
      return list
    }
  )
  return { sent, restore: () => checks.restore() }
}

test.group('Access lost while a Secret is being read', (group) => {
  group.each.setup(async () => {
    await clearPeople()
    await limiter.clear()
  })

  test('RSV-1 a Reservation made after the reader lost the List is not on the page: {page}')
    .with([
      { page: 'of a Surprise', check: 2 },
      { page: 'of a List', check: 1 },
      { page: 'of a Wish', check: 1 },
    ])
    .run(async ({ assert, client }, { page, check }) => {
      const { member, group: rives, list } = await surpriseScene(client)
      const surprise = await makeSurprise(list, paul.id)
      const wish = await makeWish(list, 'Théière')
      const gift = page === 'of a Surprise' ? surprise : wish
      const row = await takeAway('reservations', await makeReservation(paul.id, gift))
      const path =
        page === 'of a Surprise'
          ? `/surprises/${surprise}`
          : page === 'of a List'
            ? `/lists/${list}`
            : `/wishes/${wish}`
      const { sent, restore } = aroundCheck(check, 'after', () => [
        db.from('group_people').where({ group_id: rives, person_id: zoe.id }).delete().exec(),
        db.table('reservations').insert(row).exec(),
      ])
      const { mock: reading } = mock.method(SecrecyService, 'forList')
      try {
        const read = await visit(client, member.cookies, path)
        assert.lengthOf(sent, 2)
        await Promise.all(sent)
        read.assertStatus(200)
        // The pages of a List and of a Wish would drop it later: it must not be read at all.
        const [{ result }] = reading.calls
        assert.deepEqual(await result, new Map())
        assert.notInclude(read.text(), `Réservé par ${paul.name}`)
      } finally {
        reading.restore()
        restore()
      }
      // Both writes took place, and a reader who still has the List sees the Reservation.
      const later = await visit(client, member.cookies, path)
      later.assertStatus(404)
      await joinGroup(zoe.id, rives)
      const back = await visit(client, member.cookies, path)
      assert.include(back.text(), `Réservé par ${paul.name}`)
    })

  test('SUR-2 a Surprise proposed after the reader lost the List is not in its section', async ({
    assert,
    client,
  }) => {
    const { member, group: rives, list } = await surpriseScene(client)
    const id = await makeSurprise(list, paul.id, 'CANARY-Boussole')
    const row = await takeAway('surprises', id)
    const { sent, restore } = aroundCheck(2, 'after', () => [
      db.from('group_people').where({ group_id: rives, person_id: zoe.id }).delete().exec(),
      db.table('surprises').insert(row).exec(),
    ])
    try {
      const read = await visit(client, member.cookies, `/lists/${list}`)
      assert.lengthOf(sent, 2)
      await Promise.all(sent)
      read.assertStatus(200)
      assert.notInclude(read.text(), 'CANARY-Boussole')
    } finally {
      restore()
    }
    await joinGroup(zoe.id, rives)
    const back = await visit(client, member.cookies, `/lists/${list}`)
    assert.include(back.text(), 'CANARY-Boussole')
  })

  test('SUR-2 a Surprise removed before the reader could see the List is never read', async ({
    assert,
    client,
  }) => {
    const { member, group: rives, list } = await surpriseScene(client)
    const id = await makeSurprise(list, paul.id, 'CANARY-Boussole')
    await leaveGroup(zoe.id, rives)
    const { sent, restore } = aroundCheck(1, 'before', () => [
      db.from('surprises').where('id', id).delete().exec(),
      db.table('group_people').insert({ group_id: rives, person_id: zoe.id }).exec(),
    ])
    try {
      const read = await visit(client, member.cookies, `/surprises/${id}`)
      assert.lengthOf(sent, 2)
      await Promise.all(sent)
      read.assertStatus(404)
      assert.notInclude(read.text(), 'CANARY-Boussole')
    } finally {
      restore()
    }
    const after = await visit(client, member.cookies, `/lists/${list}`)
    after.assertStatus(200)
  })

  test('RSV-2 reads and writes of the same gifts wait for each other, without an error', async ({
    assert,
    client,
  }) => {
    const { author, member, papy, list } = await surpriseScene(client)
    const picture = await makeImage(papy)
    const surprise = await makeSurprise(list, paul.id, 'Kaléidoscope', { image_id: picture })
    const wish = await makeWish(list, 'Théière')
    const kept = await makeWish(list, 'Loupe')
    const reservation = await makeReservation(paul.id, kept)
    const reads = () =>
      [`/lists/${list}`, `/wishes/${wish}`, `/surprises/${surprise}`].flatMap((path) => [
        visit(client, member.cookies, path).then((read) => read.status()),
        visit(client, author.cookies, path).then((read) => read.status()),
      ])
    const write = async (...args: Parameters<typeof author.send>) => {
      const answer = await author.send(...args)
      return answer.status()
    }
    const race = Promise.all(
      [member, author].map(({ send }) => send('post', `/wishes/${wish}/reservation`))
    )
    // Held open while the requests come in: they queue behind it.
    const holding = db.transaction(async (trx) => {
      await SecrecyService.surprises(trx, { kind: 'person', personId: zoe.id }, list)
      return SecrecyService.forList(trx, { kind: 'person', personId: zoe.id }, list)
    })
    const statuses = await Promise.all([
      ...reads(),
      write('put', `/surprises/${surprise}`, surpriseForm({ imageId: picture })),
      ...reads(),
      write('put', `/reservations/${reservation}`, { status: 'bought' }),
      imageStatus(client, member.cookies, picture),
      ...reads(),
      write('delete', `/reservations/${reservation}`),
      write('post', `/surprises/${surprise}/reservation`),
      ...reads(),
    ])
    assert.deepEqual(
      statuses.filter((status) => status !== 200),
      [201]
    )
    const given = await race
    assert.sameMembers(
      given.map((answer) => answer.status()),
      [201, 409]
    )
    assert.isNotNull(await holding)
  })
})
