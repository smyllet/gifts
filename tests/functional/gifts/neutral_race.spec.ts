import { randomUUIDv7 } from 'node:crypto'
import { mock } from 'node:test'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import drive from '@adonisjs/drive/services/main'
import limiter from '@adonisjs/limiter/services/main'
import { demoPeople } from '#services/demo_account'
import { enterNeutralView } from '#tests/helpers/browser'
import { giftScene } from '#tests/helpers/gifts'
import { visit } from '#tests/helpers/lists'
import { clearPeople, makeReservation } from '#tests/helpers/reservations'
import { makeSurprise } from '#tests/helpers/surprises'
import { imageStatus, makeImage, makeWish } from '#tests/helpers/wishes'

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

  test('whatever the query it follows, a picture made secret after it is not sent: {of}')
    .with([{ of: 'a Surprise' }, { of: 'a copy' }])
    .run(async ({ assert, client }, { of }) => {
      const { giver, list } = await giftScene(client)
      const [image, ordinary] = [await makeImage(zoe.id), await makeImage(zoe.id)]
      const surprise = await makeSurprise(list, zoe.id)
      await makeWish(list, 'Théière', { image_id: ordinary })
      const id = await makeReservation(paul.id, surprise)
      const { snapshot } = await db.from('reservations').where('id', id).firstOrFail()
      const copy = (imageId: string | null) =>
        JSON.stringify({ ...JSON.parse(snapshot as string), imageId })
      const write = (imageId: string | null, entry: string | null) => [
        db.from('sessions').update({ neutral_entry: entry }).exec(),
        of === 'a copy'
          ? db
              .from('reservations')
              .where('id', id)
              .update({ snapshot: copy(imageId) })
              .exec()
          : db.from('surprises').where('id', surprise).update({ image_id: imageId }).exec(),
      ]
      const leaks: number[] = []
      let rank = 0
      let reached = true
      while (reached) {
        rank++
        await Promise.all(write(null, null))
        const { sent, restore } = afterQuery(rank, () => write(image, randomUUIDv7()))
        const status = await imageStatus(client, giver.cookies, image)
        restore()
        await Promise.all(sent)
        reached = sent.length > 0
        if (reached && status === 200) leaks.push(rank)
      }
      assert.isAbove(rank, 7)
      assert.deepEqual(leaks, [])

      // Refused like an unknown one, headers included, while an ordinary picture is still sent.
      await Promise.all(write(image, null))
      const browser = await enterNeutralView(client, giver.cookies, '/gifts')
      const answer = async (asked: string) => {
        const response = await client.get(`/images/${asked}/400`).cookies(browser).redirects(0)
        const headers = Object.entries(response.headers()).filter(
          ([name]) => !['date', 'set-cookie', 'x-request-id'].includes(name)
        )
        const cookies = Object.keys(response.cookies())
        const told = JSON.stringify([headers, cookies, response.text()])
          .replaceAll(asked, 'ID')
          .replaceAll(/nonce(-|=\\")[\w-]+/g, 'nonce')
        return { status: response.status(), cache: response.header('cache-control'), told }
      }
      const refused = await answer(image)
      assert.equal(refused.status, 404)
      assert.equal(refused.cache, 'private, no-store')
      assert.deepEqual(refused, await answer(randomUUIDv7()))
      assert.equal(await imageStatus(client, browser, ordinary), 200)
      await Promise.all(write(image, null))
      assert.equal(await imageStatus(client, giver.cookies, image), 200)
    })

  test('a picture is read from the disk once the database is free', async ({ assert, client }) => {
    const { giver, list } = await giftScene(client)
    const image = await makeImage(zoe.id)
    await makeSurprise(list, zoe.id, 'Boussole', { image_id: image })
    const { pool } = db.connection().getWriteClient().client
    const used: number[] = []
    const disk = drive.use()
    const read = disk.getBytes.bind(disk)
    const reading = mock.method(disk, 'getBytes', (key: string) => {
      used.push(pool.numUsed())
      return read(key)
    })
    try {
      await imageStatus(client, giver.cookies, image)
    } finally {
      reading.mock.restore()
    }
    assert.deepEqual(used, [0])
  })
})
