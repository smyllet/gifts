import { randomUUIDv7 } from 'node:crypto'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { demoPeople } from '#services/demo_account'
import { giftScene } from '#tests/helpers/gifts'
import { visit } from '#tests/helpers/lists'
import { clearPeople, makeReservation } from '#tests/helpers/reservations'
import { makeSurprise } from '#tests/helpers/surprises'
import { makeWish } from '#tests/helpers/wishes'

const [, , paul, zoe] = demoPeople
const secret = 'CANARY-Boussole'

/**
 * Sends `writes` right after the answer to the query number `rank`, not awaited: the only connection
 * serves in order, so they pass before any later read made outside the transaction of that query.
 */
function afterQuery(rank: number, writes: () => Promise<unknown>[]) {
  const knex = db.connection().getWriteClient()
  const sent: Promise<unknown>[] = []
  let answered = 0
  const listen = () => {
    answered++
    if (answered === rank) sent.push(...writes())
  }
  knex.on('query-response', listen)
  return { sent, restore: () => knex.removeListener('query-response', listen) }
}

test.group('The neutral view opened while a page is being read', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('whatever the query it follows, nothing written after it is on the page: {page}')
    .with([
      { page: 'my gifts' },
      { page: 'one gift' },
      { page: 'a List' },
      { page: 'a Wish' },
      { page: 'a Surprise' },
    ])
    .run(async ({ assert, client }, { page }) => {
      const { giver, list } = await giftScene(client)
      const surprise = await makeSurprise(list, zoe.id)
      const wish = await makeWish(list, 'Théière')
      const id = await makeReservation(paul.id, surprise)
      await makeReservation(zoe.id, wish)
      const path = {
        'my gifts': '/gifts',
        'one gift': `/gifts/${id}`,
        'a List': `/lists/${list}`,
        'a Wish': `/wishes/${wish}`,
        'a Surprise': `/surprises/${surprise}`,
      }[page]!
      const write = (title: string, entry: string | null) => [
        db.from('sessions').update({ neutral_entry: entry }).exec(),
        db.from('surprises').where('id', surprise).update({ title }).exec(),
        db.from('people').where('id', zoe.id).update({ name: title }).exec(),
      ]
      const leaks: number[] = []
      let rank = 0
      let reached = true
      while (reached) {
        rank++
        await Promise.all(write('Ancien', null))
        const { sent, restore } = afterQuery(rank, () => write(secret, randomUUIDv7()))
        const read = await visit(client, giver.cookies, path)
        restore()
        await Promise.all(sent)
        reached = sent.length > 0
        if (reached && read.text().includes(secret)) leaks.push(rank)
      }
      assert.isAbove(rank, 8)
      assert.deepEqual(leaks, [])
      // The same Secret is read as soon as the neutral view is over.
      await Promise.all(write(secret, null))
      const later = await visit(client, giver.cookies, path)
      later.assertStatus(200)
      assert.include(later.text(), secret)
    })
})
