import { randomUUIDv7 } from 'node:crypto'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { demoPeople } from '#services/demo_account'
import { sessionCookies } from '#tests/helpers/auth'
import { giftCards, giftScene, onlyCard } from '#tests/helpers/gifts'
import { makeList, pageProps } from '#tests/helpers/lists'
import { managerApi } from '#tests/helpers/managers'
import { clearPeople, makeReservation, reservationOf } from '#tests/helpers/reservations'
import { makeSurprise } from '#tests/helpers/surprises'
import { makeVariants, makeWish } from '#tests/helpers/wishes'

const [, lea, paul, zoe] = demoPeople

async function receivedAt(wishId: string) {
  const row = await db.from('wishes').where('id', wishId).select('received_at').firstOrFail()
  return row.received_at as string | null
}

test.group('A received Wish', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('END-1 the Recipient and their Managers mark a Wish received and take it back', async ({
    assert,
    client,
  }) => {
    const { owner, giver, papy, group: shared, list } = await giftScene(client)
    const his = await makeList(papy, [shared])
    for (const [actor, listId] of [
      [owner, list],
      [giver, his],
    ] as const) {
      const wish = await makeWish(listId)
      const marked = await actor.send('put', `/wishes/${wish}/received`, { isReceived: true })
      marked.assertStatus(200)
      assert.deepEqual(marked.body(), { message: 'Noté comme reçu.' })
      const first = await receivedAt(wish)
      assert.isNotNull(first)
      const again = await actor.send('put', `/wishes/${wish}/received`, { isReceived: true })
      assert.deepEqual(again.body(), marked.body())
      assert.equal(await receivedAt(wish), first)
      const undone = await actor.send('put', `/wishes/${wish}/received`, { isReceived: false })
      undone.assertStatus(200)
      assert.deepEqual(undone.body(), { message: 'Le souhait n’est plus noté comme reçu.' })
      assert.isNull(await receivedAt(wish))
    }
  })

  test('END-1 anyone else is refused, and a Surprise or an unknown Wish is never received', async ({
    assert,
    client,
  }) => {
    const { boss, owner, giver, member, papy, group: shared, list } = await giftScene(client)
    const wish = await makeWish(list)
    const draft = await makeWish(await makeList(lea.id))
    const surprise = await makeSurprise(list, paul.id)
    const his = await makeWish(await makeList(papy, [shared]))
    const attempts = [
      [member, wish, 403],
      [giver, wish, 403],
      [member, his, 403],
      [boss, wish, 404],
      [boss, his, 404],
      [member, draft, 404],
      [owner, surprise, 404],
      [giver, surprise, 404],
      [owner, randomUUIDv7(), 404],
    ] as const
    for (const [actor, id, status] of attempts) {
      const refused = await actor.send('put', `/wishes/${id}/received`, { isReceived: true })
      refused.assertStatus(status)
    }
    const guest = sessionCookies(await client.get('/login'))
    const anonymous = await managerApi(client, guest)('put', `/wishes/${wish}/received`, {
      isReceived: true,
    })
    anonymous.assertStatus(302)
    anonymous.assertHeader('location', '/login')
    for (const isReceived of [undefined, null, 'true', 1]) {
      const invalid = await owner.send('put', `/wishes/${wish}/received`, { isReceived })
      invalid.assertStatus(422)
    }
    for (const id of [wish, draft, his]) assert.isNull(await receivedAt(id))
  })

  test('END-1 the answer is the same whether the Wish is free, reserved or bought', async ({
    assert,
    client,
  }) => {
    const { owner, list } = await giftScene(client)
    const free = await makeWish(list, 'A')
    const reserved = await makeWish(list, 'B')
    const chosen = await makeWish(list, 'C')
    const [variant] = await makeVariants(chosen, ['Bleu', 'Vert'])
    await makeReservation(paul.id, reserved, { status: 'bought' })
    await makeReservation(zoe.id, chosen, { variantId: variant })
    for (const isReceived of [true, false]) {
      const answers = []
      for (const id of [free, reserved, chosen]) {
        const answer = await owner.send('put', `/wishes/${id}/received`, { isReceived })
        answers.push({ status: answer.status(), body: answer.body() })
      }
      assert.equal(answers[0]!.status, 200)
      assert.deepEqual(answers[1], answers[0])
      assert.deepEqual(answers[2], answers[0])
    }
    const { wishes, secrets } = await pageProps(client, owner.cookies, `/lists/${list}`)
    assert.isNull(secrets)
    assert.deepEqual(
      (wishes as Array<{ title: string; received: boolean }>).map((wish) => [
        wish.title,
        wish.received,
      ]),
      [
        ['A', false],
        ['B', false],
        ['C', false],
      ]
    )
  })

  test('END-1 everyone who sees the List reads that a Wish is received', async ({
    assert,
    client,
  }) => {
    const { owner, member, list } = await giftScene(client)
    const wish = await makeWish(list)
    await owner.send('put', `/wishes/${wish}/received`, { isReceived: true })
    for (const { cookies } of [owner, member]) {
      const page = await pageProps(client, cookies, `/lists/${list}`)
      assert.isTrue((page.wishes as Array<{ received: boolean }>)[0]!.received)
      const detail = await pageProps(client, cookies, `/wishes/${wish}`)
      assert.isTrue(detail.received)
    }
  })

  test('END-2 a received Wish cannot be reserved until it is taken back', async ({
    assert,
    client,
  }) => {
    const { owner, giver, member, list } = await giftScene(client)
    const wish = await makeWish(list)
    await owner.send('put', `/wishes/${wish}/received`, { isReceived: true })
    const refused = await member.send('post', `/wishes/${wish}/reservation`, { giverId: zoe.id })
    refused.assertStatus(409)
    assert.equal(refused.body().message, 'Ce souhait ne peut plus être réservé.')
    assert.isNull(await reservationOf(wish))
    // The Secret comes before the state: the Recipient reads the answer of an unknown Wish.
    const hidden = await owner.send('post', `/wishes/${wish}/reservation`, { giverId: lea.id })
    const unknown = await owner.send('post', `/wishes/${randomUUIDv7()}/reservation`, {
      giverId: lea.id,
    })
    hidden.assertStatus(404)
    assert.deepEqual(hidden.body(), unknown.body())
    await owner.send('put', `/wishes/${wish}/received`, { isReceived: false })
    const accepted = await giver.send('post', `/wishes/${wish}/reservation`, { giverId: paul.id })
    accepted.assertStatus(201)
  })

  test('END-2 taking « Reçu » back gives the Reservation to whoever had it', async ({
    assert,
    client,
  }) => {
    const { owner, giver, member, list } = await giftScene(client)
    const wish = await makeWish(list)
    await giver.send('post', `/wishes/${wish}/reservation`, { giverId: paul.id })
    const before = await reservationOf(wish)
    await owner.send('put', `/wishes/${wish}/received`, { isReceived: true })
    assert.deepEqual(await reservationOf(wish), before)
    assert.lengthOf(await giftCards(client, giver), 0)
    const past = await onlyCard(client, giver, '?tab=past')
    assert.equal(past.state, `${lea.name} a noté l’avoir reçu`)
    await owner.send('put', `/wishes/${wish}/received`, { isReceived: false })
    assert.deepEqual(await reservationOf(wish), before)
    const { state } = await onlyCard(client, giver)
    assert.equal(state, 'Réservé')
    const taken = await member.send('post', `/wishes/${wish}/reservation`, { giverId: zoe.id })
    taken.assertStatus(409)
    assert.include(taken.body().message, paul.name)
  })

  test('END-2 a Reservation of a received Wish is still bought or released, not chosen anew', async ({
    assert,
    client,
  }) => {
    const { owner, giver, list } = await giftScene(client)
    const wish = await makeWish(list)
    const [blue, green] = await makeVariants(wish, ['Bleu', 'Vert'])
    const id = await makeReservation(paul.id, wish, { variantId: blue })
    await owner.send('put', `/wishes/${wish}/received`, { isReceived: true })
    const { secrets } = (await pageProps(client, giver.cookies, `/wishes/${wish}`)) as {
      secrets: { wishes: Record<string, { change: { variants: boolean } }> }
    }
    assert.isFalse(secrets.wishes[wish]!.change.variants)
    const variant = await giver.send('put', `/reservations/${id}`, { variantId: green })
    variant.assertStatus(409)
    assert.equal(
      variant.body().message,
      'Tu ne peux plus changer de version : ce souhait est noté comme reçu.'
    )
    const { variant_id: variantId } = await reservationOf(wish)
    assert.equal(variantId, blue)
    const bought = await giver.send('put', `/reservations/${id}`, { status: 'bought' })
    bought.assertStatus(200)
    const released = await giver.send('delete', `/reservations/${id}`)
    released.assertStatus(200)
  })

  test('END-2 a Reservation and « Reçu » sent together never leave a third state', async ({
    assert,
    client,
  }) => {
    const { owner, giver, list } = await giftScene(client)
    const wish = await makeWish(list)
    const [marked, reserved] = await Promise.all([
      owner.send('put', `/wishes/${wish}/received`, { isReceived: true }),
      giver.send('post', `/wishes/${wish}/reservation`, { giverId: paul.id }),
    ])
    marked.assertStatus(200)
    assert.include([201, 409], reserved.status())
    assert.equal(Boolean(await reservationOf(wish)), reserved.status() === 201)
    assert.isNotNull(await receivedAt(wish))
  })
})
