import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { demoPeople } from '#services/demo_account'
import {
  acknowledge,
  changes,
  giftCards,
  giftScene,
  giftsPage,
  kinds,
  onlyCard,
  type Card,
} from '#tests/helpers/gifts'
import { appoint, leaveGroup, makeList, makePerson, pageProps } from '#tests/helpers/lists'
import { clearPeople, makeReservation, onlyReservation } from '#tests/helpers/reservations'
import { makeSurprise, surpriseForm } from '#tests/helpers/surprises'
import {
  imageStatus,
  makeImage,
  makeWish,
  uploadImage,
  variantForm,
  wishForm,
} from '#tests/helpers/wishes'

const [, lea, paul, zoe] = demoPeople
const plain = (texts: string[]) => texts.map((text) => text.replaceAll(/\s/g, ' '))

/** A Wish written and reserved through the application, with its form to change it again. */
async function reserved(client: ApiClient, form: Record<string, unknown> = {}, choice?: string) {
  const scene = await giftScene(client)
  const { owner, giver, list } = scene
  const created = await owner.send('post', `/lists/${list}/wishes`, wishForm(form))
  created.assertStatus(201)
  const { id: wish } = await db.from('wishes').firstOrFail()
  const variants = await db.from('wish_variants').orderBy('position')
  const variantId = variants.find(({ name }) => name === choice)?.id ?? null
  const given = await giver.send('post', `/wishes/${wish}/reservation`, {
    giverId: paul.id,
    variantId,
  })
  given.assertStatus(201)
  const ids = Object.fromEntries(variants.map(({ id, name }) => [name, id as string]))
  const change = async (changed: Record<string, unknown>) => {
    const answer = await owner.send('put', `/wishes/${wish}`, wishForm({ ...form, ...changed }))
    answer.assertStatus(200)
  }
  return { ...scene, wish, ids, change }
}

/** The Reservation of the only Surprise. */
async function onlySurprise() {
  const row = await db.from('reservations').whereNotNull('surprise_id').firstOrFail()
  return { ...row, snapshot: JSON.parse(row.snapshot) }
}

const colors = ['Rouge', 'Bleue', 'Verte']
const variants = (ids: Record<string, string>, names = colors, changed = {}) =>
  names.map((name) => ({ ...variantForm(name, changed), ...(ids[name] ? { id: ids[name] } : {}) }))

test.group('The copy of a gift', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('GFT-2 changing the title, the note, the link or the price shows what it was and what it is')
    .with([
      { changed: { title: 'Bouilloire' }, shown: ['Titre: Théière → Bouilloire'] },
      { changed: { note: 'En fonte' }, shown: ['Note: Émaillée → En fonte'] },
      { changed: { note: null }, shown: ['Note: Émaillée → —'] },
      {
        changed: { url: 'https://example.com/b' },
        shown: ['Lien: https://example.com/a → https://example.com/b'],
      },
      { changed: { price: '30' }, shown: ['Prix: environ 20 € → environ 30 €'] },
      {
        changed: { price: null, title: 'Bouilloire' },
        shown: ['Titre: Théière → Bouilloire', 'Prix: environ 20 € → —'],
      },
    ])
    .run(async ({ assert, client }, { changed, shown }) => {
      const form = { note: 'Émaillée', url: 'https://example.com/a', price: '20' }
      const { giver, change } = await reserved(client, form)
      assert.deepEqual(kinds(await onlyCard(client, giver)), [])
      await change(changed)
      const card = await onlyCard(client, giver)
      assert.deepEqual(kinds(card), ['changed'])
      assert.equal(card.alerts[0]!.title, `${lea.name} a modifié ce souhait`)
      assert.deepEqual(plain(changes(card)), shown)
      const detail = await pageProps(client, giver.cookies, card.href)
      assert.deepEqual(plain(changes(detail.gift as Card)), shown)
    })

  test('GFT-2 changing the picture shows both, and the giver still reads the old one', async ({
    assert,
    client,
  }) => {
    const { giver, owner, member, wish, change } = await reserved(client)
    const old = await makeImage(lea.id)
    await db.from('wishes').where('id', wish).update({ image_id: old })
    const { snapshot } = await onlyReservation()
    await db
      .from('reservations')
      .update({ snapshot: JSON.stringify({ ...snapshot, imageId: old }) })
    const next = await uploadImage(client, owner.cookies)
    await change({ imageId: next })
    assert.deepEqual(changes(await onlyCard(client, giver)), [`Photo: ${old} → ${next}`])
    assert.equal(await imageStatus(client, giver.cookies, old), 200)
    assert.equal(await imageStatus(client, giver.cookies, next), 200)
    assert.equal(await imageStatus(client, owner.cookies, old), 404)
    assert.equal(await imageStatus(client, member.cookies, old), 404)
  })

  test('GFT-2 a changed, added or removed Variant is shown, the chosen one first', async ({
    assert,
    client,
  }) => {
    const { giver, ids, change } = await reserved(
      client,
      { variants: variants({}, colors, { price: '10' }) },
      'Verte'
    )
    const [red, , green] = variants(ids, colors, { price: '10' })
    await change({
      variants: [
        { ...red, price: '12' },
        { ...green, name: 'Olive', url: 'https://example.com/olive' },
        variantForm('Jaune'),
      ],
    })
    assert.deepEqual(plain(changes(await onlyCard(client, giver))), [
      'Version choisie: Verte → Olive',
      'Version choisie, lien: — → https://example.com/olive',
      'Version « Rouge », prix: environ 10 € → environ 12 €',
      'Version: — → Jaune',
      'Version: Bleue, environ 10 € → —',
    ])
  })

  test('GFT-2 the order and the favourites show nothing', async ({ assert, client }) => {
    const { giver, owner, list, wish, ids, change } = await reserved(
      client,
      { variants: variants({}) },
      'Rouge'
    )
    const other = await makeWish(list, 'Tasse')
    const order = await owner.send('put', `/lists/${list}/order`, { wishIds: [other, wish] })
    order.assertStatus(200)
    await change({
      isFavorite: true,
      variants: variants(ids, ['Verte', 'Bleue', 'Rouge']).map((row) => ({
        ...row,
        isPreferred: row.name === 'Bleue',
      })),
    })
    assert.deepEqual(kinds(await onlyCard(client, giver)), [])
  })

  test('GFT-3 « J’ai vu » makes the alert go, and a new change brings it back', async ({
    assert,
    client,
  }) => {
    const { giver, change } = await reserved(client, { price: '20' })
    await change({ price: '30' })
    const before = await onlyReservation()
    const answer = await acknowledge(giver, await onlyCard(client, giver), 'changed')
    answer.assertStatus(200)
    const after = await onlyReservation()
    assert.deepEqual({ ...after, snapshot: null }, { ...before, snapshot: null })
    assert.equal(after.snapshot.priceCents, 3000)
    assert.deepEqual(kinds(await onlyCard(client, giver)), [])
    await change({ price: '40' })
    assert.deepEqual(plain(changes(await onlyCard(client, giver))), [
      'Prix: environ 30 € → environ 40 €',
    ])
  })

  test('« J’ai vu » never accepts a state its giver has not seen')
    .with(['changed again', 'put back', 'withdrawn', 'access lost', 'nothing sent'])
    .run(async ({ assert, client }, race) => {
      const { owner, giver, group: rives, wish, change } = await reserved(client)
      await change({ title: 'Bouilloire' })
      const card = await onlyCard(client, giver)
      if (race === 'changed again') await change({ title: 'Samovar' })
      if (race === 'put back') await change({})
      if (race === 'withdrawn') await owner.send('delete', `/wishes/${wish}`)
      if (race === 'access lost') await leaveGroup(paul.id, rives)
      const before = await onlyReservation()
      const answer =
        race === 'nothing sent'
          ? await giver.send('post', card.acknowledgeUrl)
          : await acknowledge(giver, card, 'changed')
      answer.assertStatus(409)
      assert.deepEqual(answer.body(), {
        message: 'Ce cadeau vient encore de changer. Regarde ce qui est affiché, puis recommence.',
      })
      assert.deepEqual(await onlyReservation(), before)
    })

  test('GFT-4 a withdrawn Wish or List leaves the copy and its picture to the giver')
    .with(['wishes', 'lists'])
    .run(async ({ assert, client }, removed) => {
      const { owner, giver, member, list, wish } = await reserved(client, {
        note: 'Émaillée',
        price: '20',
      })
      const image = await makeImage(lea.id)
      const { snapshot } = await onlyReservation()
      await db
        .from('reservations')
        .update({ snapshot: JSON.stringify({ ...snapshot, imageId: image }) })
      await db.from('wishes').update({ image_id: image })
      const answer = await owner.send('delete', `/${removed}/${removed === 'lists' ? list : wish}`)
      answer.assertStatus(200)
      const card = await onlyCard(client, giver)
      assert.deepEqual(kinds(card), ['withdrawn'])
      assert.equal(card.alerts[0]!.title, `${lea.name} a retiré ce souhait`)
      assert.equal(card.alerts[0]!.help, `${lea.name} ne sait pas que tu l’avais réservé.`)
      const { gift, note } = await pageProps(client, giver.cookies, card.href)
      assert.equal((gift as Card).title, 'Théière')
      assert.equal(note, 'Émaillée')
      assert.equal(card.image, `/images/${image}/400`)
      assert.equal(await imageStatus(client, giver.cookies, image), 200)
      for (const reader of [owner, member])
        assert.equal(await imageStatus(client, reader.cookies, image), 404)
    })

  test('GFT-5 a removed Variant is signalled apart, until another one is chosen', async ({
    assert,
    client,
  }) => {
    const { giver, ids, change } = await reserved(client, { variants: variants({}) }, 'Rouge')
    await change({ title: 'Bouilloire', variants: variants(ids, ['Bleue', 'Verte']) })
    const card = await onlyCard(client, giver)
    assert.deepEqual(kinds(card), ['variant', 'changed'])
    assert.deepEqual(changes(card), ['Titre: Théière → Bouilloire'])
    const seen = await acknowledge(giver, card, 'changed')
    seen.assertStatus(200)
    const still = await onlyCard(client, giver)
    assert.deepEqual(kinds(still), ['variant'])
    assert.equal(still.gift.reservation!.variant, 'Rouge')
    const chosen = await giver.send('put', still.gift.change!.url, { variantId: ids.Bleue })
    chosen.assertStatus(200)
    const settled = await onlyCard(client, giver)
    assert.deepEqual(kinds(settled), [])
    assert.equal(settled.gift.reservation!.variant, 'Bleue')
  })

  test(
    'GFT-5 the old Variant can be kept: it stays described and is no longer signalled, even after another change'
  )
    .with([['Bleue', 'Verte'], []])
    .run(async ({ assert, client }, left) => {
      const { giver, ids, change } = await reserved(client, { variants: variants({}) }, 'Rouge')
      await change({ variants: variants(ids, left) })
      const { gift } = await onlyCard(client, giver)
      const bought = await giver.send('put', gift.change!.url, { status: 'bought' })
      bought.assertStatus(200)
      const kept = await acknowledge(giver, await onlyCard(client, giver), 'variant')
      kept.assertStatus(200)
      const { snapshot } = await onlyReservation()
      assert.isTrue(snapshot.variantKept)
      if (left.length) assert.deepEqual(kinds(await onlyCard(client, giver)), [])
      await change({ title: 'Bouilloire', variants: variants(ids, left) })
      const card = await onlyCard(client, giver)
      assert.deepEqual(kinds(card), ['changed'])
      assert.include(changes(card), 'Titre: Théière → Bouilloire')
      const seen = await acknowledge(giver, card, 'changed')
      seen.assertStatus(200)
      const last = await onlyCard(client, giver)
      assert.deepEqual(kinds(last), [])
      assert.equal(last.gift.reservation!.variant, 'Rouge')
    })

  test('choosing another Variant leaves the other changes to see', async ({ assert, client }) => {
    const { giver, ids, change } = await reserved(client, { variants: variants({}) }, 'Rouge')
    const [red, blue, green] = variants(ids)
    await change({ variants: [red, { ...blue, name: 'Marine' }, { ...green, price: '5' }] })
    const { gift } = await onlyCard(client, giver)
    const chosen = await giver.send('put', gift.change!.url, { variantId: ids.Bleue })
    chosen.assertStatus(200)
    assert.deepEqual(plain(changes(await onlyCard(client, giver))), [
      'Version « Verte », prix: — → environ 5 €',
    ])
  })

  test(
    'GFT-8 without access to the List, the giver reads the copy, not what it became, and can release'
  )
    .with([true, false])
    .run(async ({ assert, client }, changed) => {
      const {
        owner,
        giver,
        group: rives,
        list,
        change,
      } = await reserved(client, { variants: variants({}) }, 'Rouge')
      await leaveGroup(paul.id, rives)
      const before = await onlyCard(client, giver)
      const { color, shape } = await db.from('people').where('id', lea.id).firstOrFail()
      const person = { name: lea.name, color, shape }
      if (changed) {
        await change({ title: 'Bouilloire', price: '20' })
        await db.from('wish_variants').where('name', 'Rouge').delete()
        await owner.send('put', `/lists/${list}`, {
          name: 'Solstice',
          occasionOn: '2030-01-01',
          groupIds: [rives],
        })
        const look = { name: 'Marguerite', color: 'rose', shape: 'shield' }
        assert.notInclude([color, shape], look.color)
        assert.notInclude([color, shape], look.shape)
        await db.from('people').where('id', lea.id).update(look)
        await db.from('wishes').update({ received_at: new Date().toISOString() })
        await db.from('lists').update({ archived_at: new Date().toISOString() })
      }
      const card = await onlyCard(client, giver)
      assert.deepEqual(card, before)
      assert.equal(card.title, 'Théière')
      assert.equal(card.access, 'Tu n’as plus accès à cette liste. Voici ce que tu avais réservé.')
      assert.isNull(card.origin)
      const { groups } = await giftsPage(client, giver)
      assert.deepEqual(groups[0]!.person, person)
      const detail = await pageProps(client, giver.cookies, card.href)
      assert.deepEqual(detail.person, person)
      const page = JSON.stringify(detail)
      for (const text of ['Bouilloire', 'Solstice', 'Marguerite']) assert.notInclude(page, text)
      const released = await giver.send('delete', card.gift.change!.url)
      released.assertStatus(200)
      assert.lengthOf(await giftCards(client, giver), 0)
    })

  test('without access, a copy made before it kept the look of its Recipient shows a neutral one', async ({
    assert,
    client,
  }) => {
    const { giver, group: rives, list } = await giftScene(client)
    const wish = await makeWish(list, 'Théière')
    const id = await makeReservation(paul.id, wish, {}, { recipientName: lea.name })
    const { color, shape } = await db.from('people').where('id', lea.id).firstOrFail()
    const read = async () => {
      const { groups } = await giftsPage(client, giver)
      const { person } = await pageProps(client, giver.cookies, `/gifts/${id}`)
      assert.deepEqual(person, groups[0]!.person)
      return person
    }
    assert.deepEqual(await read(), { name: lea.name, color, shape })
    await leaveGroup(paul.id, rives)
    assert.deepEqual(await read(), { name: lea.name, color: 'mist', shape: 'clover' })
  })

  test('a new look of the Recipient is no change to see, and « J’ai vu » still names the same state', async ({
    assert,
    client,
  }) => {
    const {
      giver,
      group: rives,
      ids,
      change,
    } = await reserved(client, { variants: variants({}) }, 'Rouge')
    await change({ title: 'Bouilloire', variants: variants(ids, ['Bleue', 'Verte']) })
    const { gift } = await onlyCard(client, giver)
    const bought = await giver.send('put', gift.change!.url, { status: 'bought' })
    bought.assertStatus(200)
    const card = await onlyCard(client, giver)
    assert.deepEqual(kinds(card), ['variant', 'changed'])
    const look = { name: 'Marguerite', color: 'rose', shape: 'shield' }
    await db.from('people').where('id', lea.id).update(look)
    const repainted = await onlyCard(client, giver)
    assert.deepEqual(changes(repainted), changes(card))
    assert.deepEqual(
      repainted.alerts.map(({ acknowledge: answer }) => answer!.body),
      card.alerts.map(({ acknowledge: answer }) => answer!.body)
    )
    // The Variant that is kept touches nothing else, then the rest follows what was shown.
    const { snapshot: first } = await onlyReservation()
    assert.include(first, {
      recipientName: lea.name,
      recipientColor: 'sky',
      recipientShape: 'arch',
    })
    const kept = await acknowledge(giver, card, 'variant')
    kept.assertStatus(200)
    const { snapshot: second } = await onlyReservation()
    assert.deepEqual(second, { ...first, variantKept: true })
    const seen = await acknowledge(giver, card, 'changed')
    seen.assertStatus(200)
    assert.deepEqual(kinds(await onlyCard(client, giver)), [])
    await db.from('people').where('id', lea.id).update({ color: 'lime', shape: 'pill' })
    assert.deepEqual(kinds(await onlyCard(client, giver)), [])
    await leaveGroup(paul.id, rives)
    const { groups } = await giftsPage(client, giver)
    assert.deepEqual(groups[0]!.person, look)
  })

  test('choosing another Variant keeps the look of the Recipient in the copy', async ({
    assert,
    client,
  }) => {
    const { giver, ids } = await reserved(client, { variants: variants({}) }, 'Rouge')
    const { gift } = await onlyCard(client, giver)
    const chosen = await giver.send('put', gift.change!.url, { variantId: ids.Bleue })
    chosen.assertStatus(200)
    const { snapshot } = await onlyReservation()
    assert.include(snapshot, { recipientColor: 'sky', recipientShape: 'arch' })
  })

  test('« J’ai vu » also keeps the name and the date of the List, for the day it is out of reach', async ({
    assert,
    client,
  }) => {
    const { owner, giver, group: rives, list, change } = await reserved(client)
    await change({ title: 'Bouilloire' })
    await owner.send('put', `/lists/${list}`, {
      name: 'Solstice',
      occasionOn: '2030-01-01',
      groupIds: [rives],
    })
    const seen = await acknowledge(giver, await onlyCard(client, giver), 'changed')
    seen.assertStatus(200)
    await leaveGroup(paul.id, rives)
    const { groups } = await giftsPage(client, giver)
    assert.equal(groups[0]!.list, 'Solstice')
    assert.include(groups[0]!.date, '2030')
  })

  test('without access to the List, a withdrawal is still signalled', async ({
    assert,
    client,
  }) => {
    const { owner, giver, group: rives, wish } = await reserved(client)
    await leaveGroup(paul.id, rives)
    await owner.send('delete', `/wishes/${wish}`)
    assert.deepEqual(kinds(await onlyCard(client, giver)), ['withdrawn'])
  })

  test('GFT-10 « Je l’offre quand même » keeps the gift to give, « Je ne l’offre plus » deletes it', async ({
    assert,
    client,
  }) => {
    const { owner, giver, wish } = await reserved(client)
    await owner.send('delete', `/wishes/${wish}`)
    const before = await onlyReservation()
    const kept = await acknowledge(giver, await onlyCard(client, giver), 'withdrawn')
    kept.assertStatus(200)
    const after = await onlyReservation()
    assert.isNotNull(after.acknowledged_at)
    assert.deepEqual({ ...after, acknowledged_at: null }, before)
    const card = await onlyCard(client, giver)
    assert.deepEqual(kinds(card), [])
    const released = await giver.send('delete', card.gift.change!.url)
    released.assertStatus(200)
    assert.lengthOf(await db.from('reservations'), 0)
  })

  test('a Surprise changed or removed by its author follows the same rules', async ({
    assert,
    client,
  }) => {
    const { giver, member, list } = await giftScene(client)
    const surprise = await makeSurprise(list, zoe.id)
    const given = await giver.send('post', `/surprises/${surprise}/reservation`, {
      giverId: paul.id,
      variantId: null,
    })
    given.assertStatus(201)
    const form = surpriseForm({ title: 'Longue-vue' })
    const changed = await member.send('put', `/surprises/${surprise}`, form)
    changed.assertStatus(200)
    const card = await onlyCard(client, giver)
    assert.equal(card.alerts[0]!.title, 'Cette surprise a été modifiée')
    assert.deepEqual(changes(card), ['Titre: Kaléidoscope → Longue-vue'])
    const seen = await acknowledge(giver, card, 'changed')
    seen.assertStatus(200)
    const renamed = await onlyCard(client, giver)
    assert.equal(renamed.title, 'Longue-vue')
    const removed = await member.send('delete', `/surprises/${surprise}`)
    removed.assertStatus(200)
    const gone = await onlyCard(client, giver)
    assert.equal(gone.alerts[0]!.title, 'Cette surprise a été retirée')
    assert.equal(gone.alerts[0]!.help, `${lea.name} ne sait pas que tu l’avais réservée.`)
    const kept = await acknowledge(giver, gone, 'withdrawn')
    kept.assertStatus(200)
    assert.deepEqual(kinds(await onlyCard(client, giver)), [])
  })

  test('a Surprise reserved before its copy said so is still called one once it is gone')
    .with(['the Surprise', 'its List', 'its Recipient'])
    .run(async ({ assert, client }, removed) => {
      const { boss, giver, member, group: rives } = await giftScene(client)
      const mamie = await makePerson('Mamie', [rives])
      await appoint(zoe.id, mamie)
      const list = await makeList(mamie, [rives])
      const surprise = await makeSurprise(list, zoe.id)
      await makeReservation(paul.id, surprise, {}, { recipientName: 'Mamie' })
      await makeReservation(paul.id, await makeWish(list), {}, { recipientName: 'Mamie' })
      const { snapshot } = await onlySurprise()
      assert.notProperty(snapshot, 'surprise')
      const gone = await {
        'the Surprise': () => member.send('delete', `/surprises/${surprise}`),
        'its List': () => member.send('delete', `/lists/${list}`),
        'its Recipient': () => boss.send('delete', `/admin/people/${mamie}`, { name: 'Mamie' }),
      }[removed]!()
      gone.assertStatus(200)
      const cards = await giftCards(client, giver)
      const titles = cards.map(({ title, alerts }) => [title, alerts[0]?.title])
      assert.sameDeepMembers(titles, [
        ['Kaléidoscope', 'Cette surprise a été retirée'],
        ['Théière', removed === 'the Surprise' ? undefined : 'Mamie a retiré ce souhait'],
      ])
    })

  test('a Surprise stays one when its author leaves the Group, then the instance', async ({
    assert,
    client,
  }) => {
    const { boss, giver, group: rives, list } = await giftScene(client)
    await makeReservation(paul.id, await makeSurprise(list, zoe.id))
    await leaveGroup(zoe.id, rives)
    const left = await onlyCard(client, giver)
    assert.equal(left.origin!.text, 'Voir la surprise')
    const gone = await boss.send('delete', `/admin/people/${zoe.id}`, { name: zoe.name })
    gone.assertStatus(200)
    const card = await onlyCard(client, giver)
    assert.deepEqual([card.origin, card.alerts], [left.origin, []])
  })

  test('the Recipient writes and reads the same thing, whatever their giver acknowledges', async ({
    assert,
    client,
  }) => {
    const { owner, giver, list, wish, change } = await reserved(client)
    await change({ title: 'Bouilloire' })
    const read = async () => [
      await pageProps(client, owner.cookies, `/lists/${list}`),
      await pageProps(client, owner.cookies, `/wishes/${wish}`),
      await db.from('wishes'),
      await db.from('lists'),
    ]
    const before = await read()
    const seen = await acknowledge(giver, await onlyCard(client, giver), 'changed')
    seen.assertStatus(200)
    assert.deepEqual(await read(), before)
  })
})
