import { randomUUIDv7 } from 'node:crypto'
import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { SecrecyService } from '#secrecy/secrecy_service'
import { personViewer } from '#secrecy/viewer'
import { demoPeople } from '#services/demo_account'
import { acknowledge, changes, giftScene, kinds, onlyCard, type Card } from '#tests/helpers/gifts'
import { makePerson } from '#tests/helpers/lists'
import { clearPeople, makeReservation, onlyReservation } from '#tests/helpers/reservations'
import { imageStatus, makeImage, makeWish } from '#tests/helpers/wishes'

const [, lea, paul] = demoPeople
type Look = { name: string; priceCents?: number; url?: string; imageId?: string }

const described = ({ name, priceCents, url, imageId }: Look) => ({
  name,
  priceCents: priceCents ?? null,
  url: url ?? null,
  imageId: imageId ?? null,
})
const plain = (texts: string[]) => texts.map((text) => text.replaceAll(/\s/g, ' '))

/**
 * A Wish whose Variants are `looks`, the first one reserved. `named` tells whether its copy keeps
 * their identifiers.
 */
async function reserved(client: ApiClient, looks: Look[], { named = true, choice = 0 } = {}) {
  const scene = await giftScene(client)
  const wish = await makeWish(scene.list, 'Théière')
  const add = async (look: Look) => {
    const id = randomUUIDv7()
    const { priceCents, imageId, ...row } = described(look)
    const { length: position } = await db.from('wish_variants').where('wish_id', wish)
    await db
      .table('wish_variants')
      .insert({ id, wish_id: wish, position, price_cents: priceCents, image_id: imageId, ...row })
    return id
  }
  const ids: string[] = []
  for (const look of looks) ids.push(await add(look))
  const remove = (...gone: string[]) => db.from('wish_variants').whereIn('id', gone).delete()
  const variants = looks.map((look, rank) => ({
    ...(named ? { id: ids[rank] } : {}),
    ...described(look),
  }))
  await makeReservation(
    paul.id,
    wish,
    { variantId: ids[choice]! },
    { recipientName: lea.name, variant: variants[choice], variants }
  )
  return { ...scene, wish, ids, add, remove }
}

const red = { name: 'Rouge', priceCents: 1000 }
const dear = { name: 'Rouge', priceCents: 2000 }
const blue = { name: 'Bleue', priceCents: 1500 }

test.group('The Variants of a gift', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('GFT-2 a Variant added or removed also shows its link and its picture', async ({
    assert,
    client,
  }) => {
    const someone = await makePerson('Photographe')
    const [old, next] = [await makeImage(someone), await makeImage(someone)]
    const gone = { ...blue, url: 'https://example.com/bleue', imageId: old }
    const { giver, ids, add, remove } = await reserved(client, [red, gone, { name: 'Grise' }])
    await remove(ids[1]!, ids[2]!)
    await add({ name: 'Verte', url: 'https://example.com/verte', imageId: next })
    const card = await onlyCard(client, giver)
    const shown = card.alerts[0]!.changes.map(({ label, before, after }) => [label, before, after])
    const nothing = { text: null, image: null }
    assert.deepEqual(JSON.parse(JSON.stringify(shown).replaceAll(/[  ]/g, ' ')), [
      [
        'Version',
        nothing,
        { text: 'Verte, https://example.com/verte', image: `/images/${next}/400` },
      ],
      [
        'Version',
        { text: 'Bleue, environ 15 €, https://example.com/bleue', image: `/images/${old}/400` },
        nothing,
      ],
      ['Version', { text: 'Grise', image: null }, nothing],
    ])
    for (const image of [old, next])
      assert.equal(await imageStatus(client, giver.cookies, image), 200)
  })

  test('two Variants of the same name change nothing by themselves, with or without identifiers')
    .with([
      { named: true, choice: 0 },
      { named: false, choice: 0 },
      { named: false, choice: 1 },
      { named: false, choice: 2 },
    ])
    .run(async ({ assert, client }, options) => {
      const { giver } = await reserved(client, [red, dear, dear, blue], options)
      assert.deepEqual(kinds(await onlyCard(client, giver)), [])
    })

  test('a Variant added under the name of others is shown once, and goes once seen')
    .with([{ named: true }, { named: false }])
    .run(async ({ assert, client }, options) => {
      const { giver, add } = await reserved(client, [red, dear], options)
      await add({ name: 'Rouge', priceCents: 3000 })
      const card = await onlyCard(client, giver)
      assert.deepEqual(plain(changes(card)), ['Version: — → Rouge, environ 30 €'])
      const seen = await acknowledge(giver, card, 'changed')
      seen.assertStatus(200)
      assert.deepEqual(kinds(await onlyCard(client, giver)), [])
    })

  test('among Variants of the same name, only the one that changed or went away is shown')
    .with([{ named: true }, { named: false }])
    .run(async ({ assert, client }, options) => {
      const { giver, ids, remove } = await reserved(client, [blue, red, dear], options)
      await db.from('wish_variants').where('id', ids[2]!).update({ price_cents: 2500 })
      assert.deepEqual(plain(changes(await onlyCard(client, giver))), [
        'Version « Rouge », prix: environ 20 € → environ 25 €',
      ])
      await remove(ids[1]!)
      await db.from('wish_variants').where('id', ids[2]!).update({ price_cents: 2000 })
      assert.deepEqual(plain(changes(await onlyCard(client, giver))), [
        'Version: Rouge, environ 10 € → —',
      ])
    })

  test('once the old Variant is kept, a new one that takes its name is shown, then goes once seen')
    .with([{ named: true }, { named: false }])
    .run(async ({ assert, client }, options) => {
      const { giver, ids, add, remove } = await reserved(client, [red, blue], options)
      await remove(ids[0]!)
      const lost = await onlyCard(client, giver)
      const bought = await giver.send('put', lost.gift.change!.url, { status: 'bought' })
      bought.assertStatus(200)
      const kept = await acknowledge(giver, await onlyCard(client, giver), 'variant')
      kept.assertStatus(200)
      assert.deepEqual(kinds(await onlyCard(client, giver)), [])
      await add(red)
      const card = await onlyCard(client, giver)
      assert.deepEqual(plain(changes(card)), ['Version: — → Rouge, environ 10 €'])
      const seen = await acknowledge(giver, card, 'changed')
      seen.assertStatus(200)
      const settled = await onlyCard(client, giver)
      assert.deepEqual(kinds(settled), [])
      assert.equal(settled.gift.reservation!.variant, 'Rouge')
    })

  test('choosing the other Variant of the same name shows no change')
    .with([{ named: true }, { named: false }])
    .run(async ({ assert, client }, options) => {
      const { giver, ids } = await reserved(client, [red, dear, blue], options)
      const { gift } = await onlyCard(client, giver)
      for (const variantId of [ids[1]!, ids[0]!, ids[2]!]) {
        const chosen = await giver.send('put', gift.change!.url, { variantId })
        chosen.assertStatus(200)
        assert.deepEqual(kinds(await onlyCard(client, giver)), [])
      }
      const { snapshot } = await onlyReservation()
      assert.lengthOf(snapshot.variants, 3)
    })

  test('a Variant replaced by another one just alike is shown as added and removed', async ({
    assert,
    client,
  }) => {
    const { giver, ids, add, remove } = await reserved(client, [blue, red])
    await remove(ids[1]!)
    await add(red)
    assert.deepEqual(plain(changes(await onlyCard(client, giver))), [
      'Version: — → Rouge, environ 10 €',
      'Version: Rouge, environ 10 € → —',
    ])
  })

  test('without identifiers, choosing a Variant changed since keeps apart the one of the same name', async ({
    assert,
    client,
  }) => {
    const { giver, ids } = await reserved(client, [red, dear], { named: false })
    await db.from('wish_variants').where('id', ids[1]!).update({ price_cents: 2500 })
    const { gift } = await onlyCard(client, giver)
    const chosen = await giver.send('put', gift.change!.url, { variantId: ids[1]! })
    chosen.assertStatus(200)
    assert.deepEqual(kinds(await onlyCard(client, giver)), [])
  })

  test('choosing the Variant that replaces a lost one of the same name shows no change')
    .with([{ named: true }, { named: false }])
    .run(async ({ assert, client }, options) => {
      const { giver, ids, remove } = await reserved(client, [red, dear, blue], options)
      await remove(ids[0]!)
      const { gift } = await onlyCard(client, giver)
      const chosen = await giver.send('put', gift.change!.url, { variantId: ids[1]! })
      chosen.assertStatus(200)
      assert.deepEqual(kinds(await onlyCard(client, giver)), [])
    })

  test('GFT-5 the old Variant is only kept once the gift is bought, whatever is left to choose')
    .with([{ left: true }, { left: false }])
    .run(async ({ assert, client }, { left }) => {
      const { giver, ids, remove } = await reserved(client, [red, blue])
      await remove(...(left ? [ids[0]!] : ids))
      const card = await onlyCard(client, giver)
      const alert = lost(card)
      assert.isNull(alert.acknowledge)
      assert.equal(
        alert.help,
        left
          ? 'Choisis une autre version. Si l’ancienne est déjà achetée, indique-le pour pouvoir la garder.'
          : 'Il ne reste aucune autre version. Si l’ancienne est déjà achetée, indique-le pour pouvoir la garder.'
      )
      // Sent anyway, with the very state its giver was shown.
      const before = await onlyReservation()
      const found = await SecrecyService.gift(db.connection(), personViewer(paul.id), card.id)
      const body = { seen: found!.gift.now!.seen, keepVariant: true }
      const refused = await giver.send('post', card.acknowledgeUrl, body)
      refused.assertStatus(409)
      refused.assertBody({
        message: 'Ce cadeau vient encore de changer. Regarde ce qui est affiché, puis recommence.',
      })
      assert.deepEqual(await onlyReservation(), before)

      assert.equal(card.gift.change!.buy!.text, 'Je l’ai acheté')
      const bought = await giver.send('put', card.gift.change!.url, { status: 'bought' })
      bought.assertStatus(200)
      const paid = await onlyCard(client, giver)
      assert.equal(lost(paid).acknowledge!.text, 'Je garde l’ancienne')
      assert.equal(
        lost(paid).help,
        left
          ? 'Choisis une autre version, ou garde l’ancienne.'
          : 'Il ne reste aucune autre version, mais tu peux garder l’ancienne.'
      )
      const kept = await acknowledge(giver, paid, 'variant')
      kept.assertStatus(200)
      const settled = await onlyCard(client, giver)
      assert.notInclude(kinds(settled), 'variant')
      assert.equal(settled.gift.reservation!.variant, 'Rouge')

      // No longer bought, it has to be answered again.
      const unbought = await giver.send('put', card.gift.change!.url, { status: 'reserved' })
      unbought.assertStatus(200)
      assert.isNull(lost(await onlyCard(client, giver)).acknowledge)
      const released = await giver.send('delete', card.gift.change!.url)
      released.assertStatus(200)
      assert.lengthOf(await db.from('reservations'), 0)
    })

  test('saving the Variant already chosen changes neither the copy nor what is to be seen')
    .with([
      { named: true, choice: 0 },
      { named: false, choice: 0 },
      { named: true, choice: 1 },
      { named: false, choice: 1 },
    ])
    .run(async ({ assert, client }, { named, choice }) => {
      const { giver, ids } = await reserved(client, [red, dear, blue], { named, choice })
      const { gift } = await onlyCard(client, giver)
      const before = await onlyReservation()
      const save = async () => {
        const saved = await giver.send('put', gift.change!.url, { variantId: ids[choice]! })
        saved.assertStatus(200)
        assert.deepEqual(await onlyReservation(), before)
      }
      await Promise.all([save(), save()])
      assert.deepEqual(kinds(await onlyCard(client, giver)), [])

      // A real change, of the chosen Variant or of another, is still to be seen.
      for (const id of [ids[choice]!, ids[2]!])
        await db.from('wish_variants').where('id', id).update({ price_cents: 2500 })
      const pending = changes(await onlyCard(client, giver))
      assert.lengthOf(pending, 2)
      await save()
      assert.deepEqual(changes(await onlyCard(client, giver)), pending)
    })

  test(
    'going back and forth between two Variants, each sent twice, only leaves what really changed'
  )
    .with([{ named: true }, { named: false }])
    .run(async ({ assert, client }, options) => {
      const { giver, ids } = await reserved(client, [red, dear, blue], options)
      await db.from('wish_variants').where('id', ids[2]!).update({ price_cents: 2500 })
      const { gift } = await onlyCard(client, giver)
      for (const variantId of [ids[1]!, ids[0]!, ids[1]!]) {
        const send = () => giver.send('put', gift.change!.url, { variantId })
        for (const saved of await Promise.all([send(), send()])) saved.assertStatus(200)
        const { snapshot } = await onlyReservation()
        assert.lengthOf(snapshot.variants, 3)
        assert.deepEqual(plain(changes(await onlyCard(client, giver))), [
          'Version « Bleue », prix: environ 15 € → environ 25 €',
        ])
      }
    })

  test('without identifiers, choosing one of three Variants of the same name keeps the others apart', async ({
    assert,
    client,
  }) => {
    const third = { name: 'Rouge', priceCents: 3000 }
    const { giver, ids } = await reserved(client, [red, dear, third], { named: false })
    await db.from('wish_variants').where('id', ids[2]!).update({ price_cents: 3500 })
    const { gift } = await onlyCard(client, giver)
    const chosen = await giver.send('put', gift.change!.url, { variantId: ids[2]! })
    chosen.assertStatus(200)
    const { snapshot } = await onlyReservation()
    assert.lengthOf(snapshot.variants, 3)
    assert.deepEqual(kinds(await onlyCard(client, giver)), [])
  })

  test('without identifiers, choosing a Variant added under the name of another hides nothing', async ({
    assert,
    client,
  }) => {
    const { giver, add } = await reserved(client, [red, blue], { named: false })
    const variantId = await add({ name: 'Bleue', priceCents: 3000 })
    const { gift } = await onlyCard(client, giver)
    const chosen = await giver.send('put', gift.change!.url, { variantId })
    chosen.assertStatus(200)
    assert.deepEqual(kinds(await onlyCard(client, giver)), [])
  })

  test('GFT-5 once another Variant replaces the one kept, losing it too is to be answered')
    .with([{ named: true }, { named: false }])
    .run(async ({ assert, client }, options) => {
      const { giver, ids, remove } = await reserved(client, [red, blue], options)
      await remove(ids[0]!)
      const { gift } = await onlyCard(client, giver)
      const bought = await giver.send('put', gift.change!.url, { status: 'bought' })
      bought.assertStatus(200)
      const kept = await acknowledge(giver, await onlyCard(client, giver), 'variant')
      kept.assertStatus(200)
      for (let time = 0; time < 2; time++) {
        const chosen = await giver.send('put', gift.change!.url, { variantId: ids[1]! })
        chosen.assertStatus(200)
        const { snapshot } = await onlyReservation()
        assert.lengthOf(snapshot.variants, 1)
        assert.deepEqual(kinds(await onlyCard(client, giver)), [])
      }
      await remove(ids[1]!)
      const card = await onlyCard(client, giver)
      assert.include(kinds(card), 'variant')
      assert.equal(lost(card).acknowledge!.text, 'Je garde l’ancienne')
    })

  test('GFT-5 the old Variant is not kept ahead of its loss, which is told all the same', async ({
    assert,
    client,
  }) => {
    const { giver, ids, remove } = await reserved(client, [red, blue])
    const card = await onlyCard(client, giver)
    const bought = await giver.send('put', card.gift.change!.url, { status: 'bought' })
    bought.assertStatus(200)
    const before = await onlyReservation()
    const found = await SecrecyService.gift(db.connection(), personViewer(paul.id), card.id)
    const body = { seen: found!.gift.now!.seen, keepVariant: true }
    const refused = await giver.send('post', card.acknowledgeUrl, body)
    refused.assertStatus(409)
    assert.deepEqual(await onlyReservation(), before)
    await remove(ids[0]!)
    assert.include(kinds(await onlyCard(client, giver)), 'variant')
  })
})

const lost = (card: Card) => card.alerts.find(({ kind }) => kind === 'variant')!
