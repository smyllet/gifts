import { randomUUIDv7 } from 'node:crypto'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { demoPeople } from '#services/demo_account'
import { deleteUnusedImages } from '#services/images'
import { sessionCookies } from '#tests/helpers/auth'
import { giftScene } from '#tests/helpers/gifts'
import { enterNeutralView } from '#tests/helpers/browser'
import { answers, makeList, pageProps, sharedWith, visit } from '#tests/helpers/lists'
import { managerApi } from '#tests/helpers/managers'
import { clearPeople, makeReservation } from '#tests/helpers/reservations'
import { makeSurprise } from '#tests/helpers/surprises'
import { imageStatus, makeImage, makeVariants, makeWish, titles } from '#tests/helpers/wishes'

const [, lea, paul, zoe] = demoPeople

type CopyPage = {
  wishes: Array<{ id: string; title: string; checked: boolean; image: string | null }>
  targets: Array<{ id: string; name: string }>
  storeUrl: string
}

async function copyPage(client: Parameters<typeof pageProps>[0], cookies = {}, list = '') {
  return (await pageProps(client, cookies, `/lists/${list}/copy`)) as unknown as CopyPage
}

/** What a copy must bring, without identifiers, dates and rank. */
async function described(listId: string) {
  const wishes = await db.from('wishes').where('list_id', listId).orderBy(['position', 'id'])
  const all = []
  for (const wish of wishes) {
    const variants = await db.from('wish_variants').where('wish_id', wish.id).orderBy('position')
    const keep = ({
      id,
      wish_id,
      list_id,
      created_at,
      updated_at,
      position,
      ...row
    }: typeof wish) => row
    all.push({ ...keep(wish), variants: variants.map(keep) })
  }
  return all
}

test.group('Copying Wishes to another List', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('END-6 copies every field and Variant of the chosen Wishes, and nothing else', async ({
    assert,
    client,
  }) => {
    const { owner, list } = await giftScene(client)
    const target = await makeList(lea.id, [], { name: 'Anniversaire' })
    await makeWish(target, 'Déjà là')
    const [photo, swatch] = [await makeImage(lea.id), await makeImage(paul.id)]
    const full = await makeWish(list, 'Lanterne', {
      note: 'En laiton',
      url: 'https://exemple.fr/lanterne',
      price_cents: 4990,
      image_id: photo,
      is_favorite: true,
      received_at: new Date().toISOString(),
    })
    const [, green] = await makeVariants(full, ['Bleu', 'Vert'])
    await db.from('wish_variants').where('id', green!).update({
      price_cents: 5990,
      url: 'https://exemple.fr/vert',
      image_id: swatch,
      is_preferred: true,
    })
    const plain = await makeWish(list, 'Écharpe')
    await makeWish(list, 'Laissée')
    await makeReservation(paul.id, full, { variantId: green })
    await makeSurprise(list, zoe.id)
    const source = await described(list)

    const copied = await owner.send('post', `/lists/${list}/copy`, {
      wishIds: [plain, full],
      listId: target,
    })
    copied.assertStatus(201)
    assert.deepEqual(copied.body(), { href: `/lists/${target}`, message: '2 souhaits repris.' })

    // In the order of the List, after what was there.
    assert.deepEqual(await titles(target), ['Déjà là', 'Lanterne', 'Écharpe'])
    const [, lantern, scarf] = await described(target)
    assert.deepEqual(lantern, { ...source[0], received_at: null })
    assert.lengthOf(lantern.variants, 2)
    assert.deepEqual(scarf, source[1])
    assert.deepEqual(await described(list), source)
    assert.lengthOf(await db.from('reservations'), 1)
    assert.lengthOf(await db.from('surprises').where('list_id', target), 0)
    const ids = await db.from('wishes').where('list_id', target).select('id')
    assert.notIncludeMembers(
      ids.map(({ id }) => id),
      [full, plain]
    )
  })

  test('END-6 a new List is a Draft of the same Person, named after the old one', async ({
    assert,
    client,
  }) => {
    const { owner, giver, papy, group: shared } = await giftScene(client)
    const long = `${'🎄'.repeat(79)}!`
    for (const [actor, person, name, expected] of [
      [owner, lea.id, 'Noël', 'Noël (suite)'],
      [giver, papy, 'Noël', 'Noël (suite)'],
      [owner, lea.id, long, `${'🎄'.repeat(72)} (suite)`],
    ] as const) {
      const list = await makeList(person, [shared], { name, occasionOn: '2020-12-25' })
      const wish = await makeWish(list, 'Lanterne')
      const copied = await actor.send('post', `/lists/${list}/copy`, {
        wishIds: [wish],
        listId: null,
      })
      copied.assertStatus(201)
      assert.equal(copied.body().message, '1 souhait repris.')
      const id = copied.body().href.split('/').at(-1)
      const created = await db.from('lists').where('id', id).firstOrFail()
      assert.equal(created.person_id, person)
      assert.equal(created.name, expected)
      assert.isNull(created.occasion_on)
      assert.isNull(created.archived_at)
      assert.deepEqual(await sharedWith(id), [])
      assert.deepEqual(await titles(id), ['Lanterne'])
    }
  })

  test('END-6 only an open List of the same Person receives a copy, and only Wishes of the source leave', async ({
    assert,
    client,
  }) => {
    const { owner, papy, group: shared, list } = await giftScene(client)
    const target = await makeList(lea.id)
    const wish = await makeWish(list)
    const foreign = await makeWish(target, 'Ailleurs')
    const refusals = [
      { wishIds: [wish], listId: await makeList(papy, [shared]) },
      { wishIds: [wish], listId: await makeList(paul.id, [shared]) },
      { wishIds: [wish], listId: await makeList(paul.id) },
      { wishIds: [wish], listId: await makeList(lea.id, [shared], { archived: true }) },
      { wishIds: [wish], listId: list },
      { wishIds: [wish], listId: randomUUIDv7() },
    ]
    const count = async () => {
      const rows = [await db.from('wishes'), await db.from('lists'), await db.from('wish_variants')]
      return rows.map(({ length }) => length)
    }
    const before = await count()
    const refused = []
    for (const body of refusals) {
      const refusal = await owner.send('post', `/lists/${list}/copy`, body)
      refusal.assertStatus(422)
      refused.push(refusal.body())
    }
    // Nothing tells a List of someone else from an unknown one.
    for (const answer of refused) assert.deepEqual(answer, refused[0])
    assert.equal(refused[0].errors[0].field, 'listId')
    for (const wishIds of [
      undefined,
      null,
      [],
      [wish, wish],
      [wish, foreign],
      [randomUUIDv7()],
      ['mauvais'],
      [12],
    ])
      for (const listId of [target, null]) {
        const refusal = await owner.send('post', `/lists/${list}/copy`, { wishIds, listId })
        refusal.assertStatus(422)
        assert.equal(refusal.body().errors[0].field.split('.')[0], 'wishIds')
      }
    for (const listId of [undefined, 'mauvais', 12])
      await answers(owner.send('post', `/lists/${list}/copy`, { wishIds: [wish], listId }), 422)
    assert.deepEqual(await count(), before)
  })

  test('END-6 only the Recipient and their Managers copy, from an open List or an archived one', async ({
    assert,
    client,
  }) => {
    const { boss, owner, giver, member, papy, group: shared, list } = await giftScene(client)
    const wish = await makeWish(list)
    const old = await makeList(papy, [shared], { archived: true })
    const past = await makeWish(old, 'Ancien')
    const attempts = [
      [member, list, wish, 403],
      [giver, list, wish, 403],
      [boss, list, wish, 404],
      [member, old, past, 404],
      [boss, old, past, 404],
      [owner, randomUUIDv7(), wish, 404],
      [owner, list, wish, 200],
      [owner, old, past, 200],
      [giver, old, past, 200],
    ] as const
    for (const [actor, id, wishId, status] of attempts) {
      const page = await visit(client, actor.cookies, `/lists/${id}/copy`)
      page.assertStatus(status)
      const lists = await db.from('lists')
      const copied = await actor.send('post', `/lists/${id}/copy`, {
        wishIds: [wishId],
        listId: null,
      })
      copied.assertStatus(status === 200 ? 201 : status)
      assert.lengthOf(await db.from('lists'), lists.length + (status === 200 ? 1 : 0))
    }
    const guest = sessionCookies(await client.get('/login'))
    const anonymous = await managerApi(client, guest)('post', `/lists/${list}/copy`, {
      wishIds: [wish],
      listId: null,
    })
    anonymous.assertStatus(302)
    anonymous.assertHeader('location', '/login')
  })

  test('END-6 the page checks what was not received and offers the open Lists of the Person', async ({
    assert,
    client,
  }) => {
    const { giver, papy, group: shared } = await giftScene(client)
    const list = await makeList(papy, [shared], { name: 'Noël' })
    const image = await makeImage(lea.id)
    const waiting = await makeWish(list, 'Lanterne', { image_id: image })
    const got = await makeWish(list, 'Écharpe', { received_at: new Date().toISOString() })
    const birthday = await makeList(papy, [], { name: 'Anniversaire', occasionOn: '2040-01-02' })
    const someday = await makeList(papy, [shared], { name: 'Un jour' })
    await makeList(papy, [shared], { name: 'Archive', archived: true })
    await makeList(paul.id, [shared], { name: 'De Paul' })
    const page = await copyPage(client, giver.cookies, list)
    assert.deepEqual(page.wishes, [
      { id: waiting, title: 'Lanterne', image: `/images/${image}/400`, checked: true },
      { id: got, title: 'Écharpe', image: null, checked: false },
    ])
    assert.deepEqual(page.targets, [
      { id: birthday, name: 'Anniversaire' },
      { id: someday, name: 'Un jour' },
    ])
    assert.equal(page.storeUrl, `/lists/${list}/copy`)
  })

  test('END-7 the page and the copy say nothing of what was reserved', async ({
    assert,
    client,
  }) => {
    const { owner, giver, papy, group: shared, list } = await giftScene(client)
    const his = await makeList(papy, [shared])
    for (const [actor, listId] of [
      [owner, list],
      [giver, his],
    ] as const) {
      const wish = await makeWish(listId, 'Lanterne', { note: 'En laiton' })
      const before = await copyPage(client, actor.cookies, listId)
      /** The List and the Wish that a copy creates, whose identifiers alone are new. */
      const copy = async () => {
        const copied = await actor.send('post', `/lists/${listId}/copy`, {
          wishIds: [wish],
          listId: null,
        })
        assert.equal(copied.body().message, '1 souhait repris.')
        const created = copied.body().href.split('/').at(-1) as string
        const [{ id }] = await db.from('wishes').where('list_id', created)
        const pages = []
        for (const path of [`/lists/${created}`, `/wishes/${id}`]) {
          const text = JSON.stringify(await pageProps(client, actor.cookies, path))
          assert.include(text, 'Lanterne')
          pages.push(text.replaceAll(created, 'list').replaceAll(id, 'wish'))
        }
        return { pages, wishes: await described(created) }
      }
      const free = await copy()
      await makeReservation(zoe.id, wish, { status: 'bought' })
      await makeSurprise(listId, zoe.id, 'CANARY-kaleidoscope')
      const page = await visit(client, actor.cookies, `/lists/${listId}/copy`)
      page.assertStatus(200)
      const { wishes } = await copyPage(client, actor.cookies, listId)
      assert.deepEqual(wishes, before.wishes)
      for (const secret of ['CANARY', zoe.name, 'reserv', 'bought'])
        assert.notInclude(page.text(), secret)
      assert.deepEqual(await copy(), free)
    }
  })

  test('A picture shared by two Wishes outlives either of them and the maintenance', async ({
    assert,
    client,
  }) => {
    const { owner, member, group: shared, list } = await giftScene(client)
    const target = await makeList(lea.id, [shared])
    const [photo, swatch] = [await makeImage(lea.id), await makeImage(lea.id)]
    const wish = await makeWish(list, 'Lanterne', { image_id: photo })
    const [blue] = await makeVariants(wish, ['Bleu', 'Vert'])
    await db.from('wish_variants').where('id', blue!).update({ image_id: swatch })
    await owner.send('post', `/lists/${list}/copy`, { wishIds: [wish], listId: target })
    await owner.send('delete', `/wishes/${wish}`)
    const old = new Date(Date.now() - 40 * 86_400_000).toISOString()
    const sweep = async () => {
      await db.from('images').update({ created_at: old })
      await db.from('images').whereNotNull('unreferenced_at').update({ unreferenced_at: old })
      await deleteUnusedImages()
    }
    await sweep()
    await sweep()
    for (const image of [photo, swatch])
      assert.equal(await imageStatus(client, member.cookies, image), 200)
    const [copy] = await db.from('wishes').where('list_id', target)
    await owner.send('delete', `/wishes/${copy.id}`)
    await sweep()
    await sweep()
    assert.lengthOf(await db.from('images'), 0)
  })

  test('A neutral browser is sent back to the neutral List instead of the copy', async ({
    assert,
    client,
  }) => {
    const { giver, papy, group: shared } = await giftScene(client)
    const list = await makeList(papy, [shared])
    const neutral = `/lists/${list}?view=neutral`
    const cookies = await enterNeutralView(client, giver.cookies, `/lists/${list}`)
    for (const path of [`/lists/${list}/copy`, `/lists/${list}/copy?view=neutral`]) {
      const sent = await visit(client, cookies, path)
      sent.assertStatus(302)
      assert.equal(sent.header('location'), neutral)
    }
    const page = await pageProps(client, cookies, neutral)
    assert.isNull(page.archive)
    assert.isNull(page.copyUrl)
    assert.isNull(page.reminder)
  })
})
