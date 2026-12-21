import { randomUUIDv7 } from 'node:crypto'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { demoPeople } from '#services/demo_account'
import { managerApi, managerSession } from '#tests/helpers/managers'
import { makeList } from '#tests/helpers/lists'
import { makeWish, titles, wishForm } from '#tests/helpers/wishes'

const lea = demoPeople[1]
const changed = 'La liste a changé, recharge la page'

test.group('Order of the Wishes', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await db.from('people').delete()
      await db.from('sessions').delete()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('WSH-7 an order that is not exactly the Wishes of the List is refused and changes nothing', async ({
    assert,
    client,
  }) => {
    const send = managerApi(client, await managerSession(client, lea))
    const list = await makeList(lea.id)
    const other = await makeWish(await makeList(lea.id), 'Ailleurs')
    const a = await makeWish(list, 'A')
    const b = await makeWish(list, 'B')
    const c = await makeWish(list, 'C')
    for (const wishIds of [
      [],
      [b, a],
      [c, b, b],
      [c, b, a, a],
      [c, b, other],
      [c, b, a, other],
      [c, b, randomUUIDv7()],
      [c, b, 'mauvais'],
    ]) {
      const refused = await send('put', `/lists/${list}/order`, { wishIds })
      refused.assertStatus(409)
      assert.equal(refused.body().message, changed)
      assert.deepEqual(await titles(list), ['A', 'B', 'C'])
    }
    for (const wishIds of [undefined, null, 'a', [1, 2, 3], [[a], b, c]]) {
      const refused = await send('put', `/lists/${list}/order`, { wishIds })
      refused.assertStatus(422)
      assert.deepEqual(await titles(list), ['A', 'B', 'C'])
    }
    const accepted = await send('put', `/lists/${list}/order`, { wishIds: [c, a, b] })
    accepted.assertStatus(200)
    assert.equal(accepted.body().message, 'Ordre enregistré.')
    assert.deepEqual(await titles(list), ['C', 'A', 'B'])
    const elsewhere = await db.from('wishes').where('id', other).firstOrFail()
    assert.deepEqual(await titles(elsewhere.list_id), ['Ailleurs'])
  })

  test('Two orders sent together leave one of them whole', async ({ assert, client }) => {
    const send = managerApi(client, await managerSession(client, lea))
    const list = await makeList(lea.id)
    const ids = []
    for (const title of ['A', 'B', 'C', 'D']) ids.push(await makeWish(list, title))
    const [a, b, c, d] = ids
    const responses = await Promise.all(
      [
        [d, c, b, a],
        [b, a, d, c],
      ].map((wishIds) => send('put', `/lists/${list}/order`, { wishIds }))
    )
    for (const response of responses) response.assertStatus(200)
    const ordered = await titles(list)
    assert.include(['DCBA', 'BADC'], ordered.join(''))
  })

  test('A Wish added while another device reorders is never lost nor misplaced', async ({
    assert,
    client,
  }) => {
    const send = managerApi(client, await managerSession(client, lea))
    const list = await makeList(lea.id)
    const a = await makeWish(list, 'A')
    const b = await makeWish(list, 'B')
    const [added, ordered] = await Promise.all([
      send('post', `/lists/${list}/wishes`, wishForm({ title: 'C' })),
      send('put', `/lists/${list}/order`, { wishIds: [b, a] }),
    ])
    added.assertStatus(201)
    assert.include([200, 409], ordered.status())
    const expected = { 200: 'BAC', 409: 'ABC' }[ordered.status()]
    assert.deepEqual(await titles(list), [...expected!])
    const late = await send('put', `/lists/${list}/order`, { wishIds: [b, a] })
    late.assertStatus(409)
    assert.deepEqual(await titles(list), [...expected!])
  })
})
