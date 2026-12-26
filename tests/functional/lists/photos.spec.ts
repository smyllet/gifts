import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { demoPeople } from '#services/demo_account'
import { appoint, pageProps } from '#tests/helpers/lists'
import { makeImage, makeWish } from '#tests/helpers/wishes'
import { clearPeople, makeReservation } from '#tests/helpers/reservations'
import { makeSurprise, surpriseScene } from '#tests/helpers/surprises'

const [admin, lea, paul, zoe] = demoPeople

test.group('Pictures of a List', (group) => {
  group.each.setup(async () => {
    await clearPeople()
    await limiter.clear()
    return clearPeople
  })

  test('LST-13 the pictures of a List are those of its first three Wishes with one, whatever Surprise or Reservation is added, for every reader', async ({
    assert,
    client,
  }) => {
    const { boss, owner, author, member, list } = await surpriseScene(client)
    await appoint(admin.id, lea.id)
    const images = []
    for (let rank = 0; rank < 4; rank++) images.push(await makeImage(lea.id))
    const wishes = [await makeWish(list, 'Sans photo')]
    // Created in another order than the one of the List.
    for (const position of [4, 2, 3, 1])
      wishes[position] = await makeWish(list, `Rang ${position}`, {
        position,
        image_id: images[position - 1],
      })
    const expected = images.slice(0, 3).map((id) => `/images/${id}/400`)
    const cards = async () => {
      const read = []
      const mine = await pageProps(client, owner.cookies, '/my-lists')
      read.push(mine)
      // The Admin reads it as a Manager of its Recipient, the others from their home.
      read.push(await pageProps(client, boss.cookies, '/my-lists'))
      for (const { cookies } of [author, member]) read.push(await pageProps(client, cookies, '/'))
      return read.map((props) => {
        const found: Array<{ id: string; photos: string[]; count: string }> = []
        JSON.stringify(props, (_key, value) => {
          if (value?.id === list && value.photos) found.push(value)
          return value
        })
        return found.map(({ photos, count }) => ({ photos, count }))
      })
    }
    const before = await cards()
    for (const read of before) {
      assert.isNotEmpty(read)
      for (const { photos } of read) assert.deepEqual(photos, expected)
    }
    const past = '2020-01-01T00:00:00.000Z'
    for (const giver of [zoe.id, null]) {
      const imageId = await makeImage(paul.id)
      const surprise = await makeSurprise(list, paul.id, 'Belle', {
        image_id: imageId,
        created_at: past,
      })
      if (giver) await makeReservation(giver, surprise)
      assert.deepEqual(await cards(), before)
    }
    await makeReservation(zoe.id, wishes[1]!)
    await makeReservation(paul.id, wishes[2]!, { status: 'bought' })
    assert.deepEqual(await cards(), before)
    assert.lengthOf(await db.from('surprises'), 2)
  })
})
