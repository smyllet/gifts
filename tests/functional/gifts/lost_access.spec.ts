import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { SecrecyService } from '#secrecy/secrecy_service'
import { personViewer } from '#secrecy/viewer'
import { demoPeople } from '#services/demo_account'
import { acknowledge, giftScene, giftsPage, kinds, onlyCard } from '#tests/helpers/gifts'
import { appoint, joinGroup, visit } from '#tests/helpers/lists'
import { clearPeople, makeReservation } from '#tests/helpers/reservations'
import { imageStatus, makeImage, makeWish } from '#tests/helpers/wishes'

const [, lea, paul] = demoPeople

/** The queries that say who this reader acts for, then which Lists the giver still sees. */
const acting = /^select `people`\.`id` from `people`/
const reachable = /^select `lists`\.`id`.* from `lists` .*`lists`\.`id` in/
const images = /^select `images`\.`id` from `images`/

/**
 * Sends `writes` as soon as the first query like `pattern` is answered. They are not awaited: the
 * only connection serves in order, so they pass before any later read made outside the transaction
 * of that query, and after it otherwise.
 */
function after(pattern: RegExp, writes: () => Promise<unknown>[]) {
  const knex = db.connection().getWriteClient()
  const sent: Promise<unknown>[] = []
  const listen = (_: unknown, { sql }: { sql: string }) => {
    if (sent.length || !pattern.test(sql)) return
    sent.push(...writes())
  }
  knex.on('query-response', listen)
  return { sent, restore: () => knex.removeListener('query-response', listen) }
}

const leave = (group: string, person: string) =>
  db.from('group_people').where({ group_id: group, person_id: person }).delete().exec()
const dismiss = (person: string) =>
  db.from('managers').where('managed_person_id', person).delete().exec()

test.group('Access lost while my gifts are being read', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('GFT-9 a gift reserved after its reader stopped managing the giver is never read', async ({
    assert,
    client,
  }) => {
    const { giver, papy, list } = await giftScene(client)
    const id = await makeReservation(papy, await makeWish(list, 'CANARY-Boussole'))
    const row = await db.from('reservations').where('id', id).firstOrFail()
    await db.from('reservations').delete()
    const { sent, restore } = after(acting, () => [
      dismiss(papy),
      db.table('reservations').insert(row).exec(),
    ])
    try {
      const gifts = await SecrecyService.gifts(db.connection(), personViewer(paul.id), papy)
      assert.lengthOf(sent, 2)
      await Promise.all(sent)
      assert.deepEqual(gifts, [])
    } finally {
      restore()
    }
    // Both writes took place, and a reader who manages the giver again finds the gift.
    const later = await visit(client, giver.cookies, `/gifts?person=${papy}`)
    later.assertStatus(404)
    await appoint(paul.id, papy)
    const { title } = await onlyCard(client, giver, `?person=${papy}`)
    assert.equal(title, 'CANARY-Boussole')
  })

  test('GFT-8 what a Wish became after its giver lost the List is on no page: {page}')
    .with([{ page: 'of my gifts' }, { page: 'of one gift' }])
    .run(async ({ assert, client }, { page }) => {
      const { giver, group: rives, list } = await giftScene(client)
      const wish = await makeWish(list, 'Théière')
      const id = await makeReservation(paul.id, wish)
      const path = page === 'of my gifts' ? '/gifts' : `/gifts/${id}`
      const { sent, restore } = after(reachable, () => [
        leave(rives, paul.id),
        db.from('wishes').where('id', wish).update({ title: 'CANARY-Boussole' }).exec(),
      ])
      try {
        const read = await visit(client, giver.cookies, path)
        assert.lengthOf(sent, 2)
        await Promise.all(sent)
        read.assertStatus(200)
        assert.include(read.text(), 'Théière')
        assert.notInclude(read.text(), 'CANARY-Boussole')
      } finally {
        restore()
      }
      const later = await visit(client, giver.cookies, path)
      assert.include(later.text(), 'Tu n’as plus accès à cette liste')
      assert.notInclude(later.text(), 'CANARY-Boussole')
      await joinGroup(paul.id, rives)
      const back = await visit(client, giver.cookies, path)
      assert.include(back.text(), 'CANARY-Boussole')
    })

  test('GFT-9 the picture of a copy is refused to who stops managing its giver meanwhile', async ({
    assert,
    client,
  }) => {
    const { giver, papy, list } = await giftScene(client)
    const image = await makeImage(lea.id)
    const wish = await makeWish(list, 'Théière')
    const id = await makeReservation(papy, wish, {}, { imageId: image })
    assert.equal(await imageStatus(client, giver.cookies, image), 200)
    const { snapshot } = await db.from('reservations').where('id', id).firstOrFail()
    const copy = (imageId: string | null) => {
      const changed = JSON.stringify({ ...JSON.parse(snapshot as string), imageId })
      return db.from('reservations').where('id', id).update({ snapshot: changed }).exec()
    }
    // The copy only holds the picture once its reader has lost the right to it.
    await copy(null)
    const { sent, restore } = after(images, () => [dismiss(papy), copy(image)])
    try {
      assert.equal(await imageStatus(client, giver.cookies, image), 404)
      assert.lengthOf(sent, 2)
      await Promise.all(sent)
    } finally {
      restore()
    }
    assert.equal(await imageStatus(client, giver.cookies, image), 404)
    await appoint(paul.id, papy)
    assert.equal(await imageStatus(client, giver.cookies, image), 200)
  })

  test('« J’ai vu » and the pages of the same gifts wait for each other, without an error', async ({
    assert,
    client,
  }) => {
    const { owner, giver, list } = await giftScene(client)
    const wish = await makeWish(list, 'Théière')
    const id = await makeReservation(paul.id, wish)
    await owner.send('delete', `/wishes/${wish}`)
    const card = await onlyCard(client, giver)
    const reads = () =>
      ['/gifts', `/gifts/${id}`].map(async (path) => {
        const answer = await visit(client, giver.cookies, path)
        return answer.status()
      })
    // Held open while the requests come in: they queue behind it.
    const holding = db.transaction((trx) =>
      SecrecyService.gifts(trx, personViewer(paul.id), paul.id)
    )
    const statuses = await Promise.all([
      ...reads(),
      acknowledge(giver, card, 'withdrawn').then((answer) => answer.status()),
      ...reads(),
    ])
    assert.deepEqual(statuses, [200, 200, 200, 200, 200])
    assert.lengthOf((await holding)!, 1)
    const { groups } = await giftsPage(client, giver)
    assert.deepEqual(kinds(groups[0]!.gifts[0]!), [])
  })
})
