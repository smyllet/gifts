import { randomUUIDv7 } from 'node:crypto'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { demoPeople } from '#services/demo_account'
import { sessionCookies } from '#tests/helpers/auth'
import { enterNeutralView } from '#tests/helpers/browser'
import { giftScene, onlyCard } from '#tests/helpers/gifts'
import {
  answers,
  appoint,
  homeOutline,
  leaveGroup,
  makeList,
  pageProps,
  sharedWith,
  visit,
} from '#tests/helpers/lists'
import { managerApi, managerSession } from '#tests/helpers/managers'
import { clearPeople, makeReservation, reservationOf } from '#tests/helpers/reservations'
import { makeShareLink } from '#tests/helpers/shares'
import { makeSurprise, surpriseForm, surprisesOf } from '#tests/helpers/surprises'
import {
  imageStatus,
  makeImage,
  makeVariants,
  makeWish,
  uploadImage,
  wishForm,
} from '#tests/helpers/wishes'

const [, lea, paul, zoe] = demoPeople
const readOnly = 'Archivée, en lecture seule'

/** Every row an action on a List could change. */
async function everything() {
  const tables = [
    'lists',
    'list_groups',
    'wishes',
    'wish_variants',
    'surprises',
    'reservations',
    'images',
    'share_links',
  ]
  const rows: Record<string, unknown[]> = {}
  for (const table of tables) rows[table] = await db.from(table).orderByRaw('rowid')
  return rows
}

test.group('An archived List', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('END-3 the Recipient and their Managers archive a List, nobody else', async ({
    assert,
    client,
  }) => {
    const { boss, owner, giver, member, papy, group: shared, list } = await giftScene(client)
    const his = await makeList(papy, [shared])
    const draft = await makeList(lea.id)
    for (const [actor, id, status] of [
      [member, list, 403],
      [giver, list, 403],
      [member, his, 403],
      [boss, list, 404],
      [member, draft, 404],
      [owner, randomUUIDv7(), 404],
    ] as const) {
      const refused = await actor.send('put', `/lists/${id}/archive`, { isArchived: true })
      refused.assertStatus(status)
    }
    const guest = sessionCookies(await client.get('/login'))
    const anonymous = await managerApi(client, guest)('put', `/lists/${list}/archive`, {
      isArchived: true,
    })
    anonymous.assertStatus(302)
    anonymous.assertHeader('location', '/login')
    for (const isArchived of [undefined, null, 'true'])
      await answers(owner.send('put', `/lists/${list}/archive`, { isArchived }), 422)
    assert.lengthOf(await db.from('lists').whereNotNull('archived_at'), 0)
    for (const [actor, id] of [
      [owner, list],
      [giver, his],
    ] as const) {
      const archived = await actor.send('put', `/lists/${id}/archive`, { isArchived: true })
      archived.assertStatus(200)
      assert.deepEqual(archived.body(), { message: 'Liste archivée.' })
      const { archived_at: first } = await db.from('lists').where('id', id).firstOrFail()
      assert.isNotNull(first)
      await actor.send('put', `/lists/${id}/archive`, { isArchived: true })
      const again = await db.from('lists').where('id', id).firstOrFail()
      assert.equal(again.archived_at, first)
    }
  })

  test('END-3 an archived List is gone for the members and stays readable for who owns or manages it', async ({
    assert,
    client,
  }) => {
    const { owner, giver, member, papy, group: shared } = await giftScene(client)
    const list = await makeList(papy, [shared], { name: 'Solstice' })
    const image = await makeImage(lea.id)
    const wish = await makeWish(list, 'Théière', { image_id: image })
    const surprise = await makeSurprise(list, zoe.id)
    assert.equal(await imageStatus(client, member.cookies, image), 200)
    await owner.send('put', `/lists/${list}/archive`, { isArchived: true })
    const paths = [`/lists/${list}`, `/wishes/${wish}`]
    for (const path of paths) {
      const hidden = await visit(client, member.cookies, path)
      const unknown = await visit(
        client,
        member.cookies,
        path.replace(/[^/]+$/, () => randomUUIDv7())
      )
      hidden.assertStatus(404)
      unknown.assertStatus(404)
      assert.notInclude(hidden.text(), 'Solstice')
      for (const { cookies } of [owner, giver]) await answers(visit(client, cookies, path), 200)
    }
    await answers(visit(client, member.cookies, `/surprises/${surprise}`), 404)
    assert.equal(await imageStatus(client, member.cookies, image), 404)
    assert.equal(await imageStatus(client, giver.cookies, image), 200)
    const home = await homeOutline(client, member.cookies)
    assert.notInclude(JSON.stringify(home), 'Solstice')
    const mine = await pageProps(client, giver.cookies, '/my-lists')
    assert.deepEqual(
      (mine.archived as Array<{ name: string }>).map(({ name }) => name),
      ['Solstice']
    )
    const page = await pageProps(client, giver.cookies, `/lists/${list}`)
    assert.equal(page.sharing, readOnly)
    assert.isNull(page.edit)
    assert.isNull(page.wishActions)
  })

  test('END-3 every route refuses to change an archived List, whatever it touches', async ({
    assert,
    client,
  }) => {
    const { owner, giver, papy, group: shared } = await giftScene(client)
    const list = await makeList(papy, [shared], { occasionOn: '2020-12-25' })
    const target = await makeList(papy, [], { name: 'Suite' })
    const free = await makeWish(list, 'Libre')
    const wish = await makeWish(list, 'Pris')
    const [blue, green] = await makeVariants(wish, ['Bleu', 'Vert'])
    const elsewhere = await makeWish(target, 'Ailleurs')
    const surprise = await makeSurprise(list, lea.id)
    const reservation = await makeReservation(lea.id, wish, { variantId: blue })
    const image = await uploadImage(client, owner.cookies)
    await db.from('lists').where('id', list).update({ archived_at: new Date().toISOString() })
    const before = await everything()
    const refusals = [
      ['put', `/lists/${list}`, { name: 'Neuf', occasionOn: null, groupIds: [] }, readOnly],
      ['put', `/lists/${list}/order`, { wishIds: [wish, free] }, readOnly],
      ['put', `/lists/${list}/reminder`, {}, readOnly],
      ['post', `/lists/${list}/wishes`, wishForm({ imageId: image }), readOnly],
      ['put', `/wishes/${free}`, wishForm({ title: 'Neuf', imageId: image }), readOnly],
      ['put', `/wishes/${free}/favorite`, { isFavorite: true }, readOnly],
      ['put', `/wishes/${free}/received`, { isReceived: true }, readOnly],
      ['delete', `/wishes/${free}`, {}, readOnly],
      ['post', `/lists/${list}/surprises`, surpriseForm(), null],
      ['put', `/surprises/${surprise}`, surpriseForm({ title: 'Neuf' }), null],
      ['delete', `/surprises/${surprise}`, {}, null],
      ['post', `/wishes/${free}/reservation`, {}, null],
      ['post', `/surprises/${surprise}/reservation`, {}, null],
      ['put', `/reservations/${reservation}`, { variantId: green }, null],
    ] as const
    for (const [method, path, body, message] of refusals) {
      const refused = await owner.send(method, path, body)
      assert.equal(refused.status(), 409, `${method} ${path}`)
      if (message) assert.equal(refused.body().message, message)
    }
    const copied = await giver.send('post', `/lists/${target}/copy`, {
      wishIds: [elsewhere],
      listId: list,
    })
    copied.assertStatus(422)
    assert.deepEqual(await everything(), before)
  })

  test('END-3 who offers still buys and releases, and the List can still be deleted', async ({
    assert,
    client,
  }) => {
    const { owner, giver, member, list } = await giftScene(client)
    const wish = await makeWish(list)
    const kept = await makeReservation(paul.id, wish)
    const freed = await makeReservation(zoe.id, await makeWish(list, 'Autre'))
    await owner.send('put', `/lists/${list}/archive`, { isArchived: true })
    await answers(giver.send('put', `/reservations/${kept}`, { status: 'bought' }), 200)
    await answers(member.send('delete', `/reservations/${freed}`), 200)
    const { status } = await reservationOf(wish)
    assert.equal(status, 'bought')
    await answers(owner.send('delete', `/lists/${list}`), 200)
    assert.lengthOf(await db.from('lists').where('id', list), 0)
  })

  test('END-3 an archiving and a write sent together are decided one after the other', async ({
    assert,
    client,
  }) => {
    const { owner, giver, list } = await giftScene(client)
    const wish = await makeWish(list)
    const [archived, added, reserved] = await Promise.all([
      owner.send('put', `/lists/${list}/archive`, { isArchived: true }),
      owner.send('post', `/lists/${list}/wishes`, wishForm({ title: 'Tardif' })),
      giver.send('post', `/wishes/${wish}/reservation`, {}),
    ])
    archived.assertStatus(200)
    assert.include([201, 409], added.status())
    assert.include([201, 404], reserved.status())
    const late = await db.from('wishes').where('title', 'Tardif')
    assert.equal(late.length === 1, added.status() === 201)
    assert.equal(Boolean(await reservationOf(wish)), reserved.status() === 201)
  })

  test('END-4 reopening a List brings back its Groups, its Reservations and its Surprises', async ({
    assert,
    client,
  }) => {
    const { owner, giver, member, group: shared, list } = await giftScene(client)
    const wish = await makeWish(list)
    const [blue] = await makeVariants(wish, ['Bleu', 'Vert'])
    await giver.send('post', `/wishes/${wish}/reservation`, { variantId: blue })
    await makeSurprise(list, zoe.id)
    const read = async () => ({
      rows: { ...(await everything()), lists: [] },
      page: (await pageProps(client, member.cookies, `/lists/${list}`)) as Record<string, unknown>,
      home: await homeOutline(client, member.cookies),
      card: await onlyCard(client, giver),
    })
    const before = await read()
    await owner.send('put', `/lists/${list}/archive`, { isArchived: true })
    await answers(visit(client, member.cookies, `/lists/${list}`), 404)
    const reopened = await owner.send('put', `/lists/${list}/archive`, { isArchived: false })
    reopened.assertStatus(200)
    assert.deepEqual(reopened.body(), { message: 'Liste rouverte.' })
    assert.deepEqual(await sharedWith(list), [shared])
    assert.deepEqual(await read(), before)
  })

  test('END-5 the Recipient of an archived List reads no Secret, the giver keeps their copy', async ({
    assert,
    client,
  }) => {
    const { owner, giver, list } = await giftScene(client, { name: 'Solstice' })
    const wish = await makeWish(list, 'Lanterne')
    await makeSurprise(list, zoe.id, 'CANARY-kaleidoscope')
    await giver.send('post', `/wishes/${wish}/reservation`, {})
    await owner.send('put', `/lists/${list}/archive`, { isArchived: true })
    for (const path of [`/lists/${list}`, `/wishes/${wish}`, '/my-lists', '/gifts?tab=past']) {
      const page = await visit(client, owner.cookies, path)
      page.assertStatus(200)
      assert.notInclude(page.text(), 'CANARY')
      assert.notInclude(page.text(), paul.name)
    }
    assert.isNull(await surprisesOf(client, owner, list))
    const card = await onlyCard(client, giver, '?tab=past')
    assert.equal(card.title, 'Lanterne')
    assert.equal(card.archived, 'Liste archivée')
    assert.isNull(card.origin)
  })

  test('A Manager of the Recipient who offers keeps reading the archived List', async ({
    assert,
    client,
  }) => {
    const { owner, giver, list } = await giftScene(client, { name: 'Solstice' })
    await appoint(paul.id, lea.id)
    const [sharedGroup] = await sharedWith(list)
    await leaveGroup(paul.id, sharedGroup!)
    const wish = await makeWish(list)
    await giver.send('post', `/wishes/${wish}/reservation`, {})
    await db.from('lists').where('id', list).update({ name: 'Équinoxe' })
    await owner.send('put', `/lists/${list}/archive`, { isArchived: true })
    const past = await pageProps(client, giver.cookies, '/gifts?tab=past')
    const [first] = past.groups as Array<{ list: string; gifts: Array<{ origin: unknown }> }>
    assert.equal(first!.list, 'Équinoxe')
    assert.isNotNull(first!.gifts[0]!.origin)
  })

  test('A Variant refused on an archived List never says that the Wish was received', async ({
    assert,
    client,
  }) => {
    const { owner, giver, papy, group: shared } = await giftScene(client)
    const list = await makeList(papy, [shared])
    const wish = await makeWish(list)
    const [blue, green] = await makeVariants(wish, ['Bleu', 'Vert'])
    const managed = await makeReservation(paul.id, wish, { variantId: blue })
    await owner.send('put', `/lists/${list}/archive`, { isArchived: true })
    // A Manager of the Recipient still sees the List, so the refusal says why.
    const refused = await giver.send('put', `/reservations/${managed}`, { variantId: green })
    refused.assertStatus(409)
    assert.deepEqual(refused.body(), {
      message: 'Tu ne peux plus changer de version : la liste est archivée.',
    })
    // Another giver no longer sees it: as for any Wish out of reach.
    await db.from('reservations').where('id', managed).update({ giver_person_id: zoe.id })
    const zoeCookies = await managerSession(client, zoe)
    const hidden = await managerApi(client, zoeCookies)('put', `/reservations/${managed}`, {
      variantId: green,
    })
    hidden.assertStatus(422)
    const { variant_id: variantId } = await reservationOf(wish)
    assert.equal(variantId, blue)
  })
})

test.group('Changing a List from the neutral view', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('A Manager in the neutral view changes neither a List nor its Wishes, until they leave it', async ({
    assert,
    client,
  }) => {
    const { owner, giver, member, papy, group: shared, list: hers } = await giftScene(client)
    const list = await makeList(papy, [shared], { occasionOn: '2020-12-25' })
    const old = await makeList(papy, [shared], { archived: true })
    const target = await makeList(papy, [], { name: 'Suite' })
    const wish = await makeWish(list, 'Lanterne')
    const got = await makeWish(list, 'Écharpe', { received_at: new Date().toISOString() })
    const past = await makeWish(old, 'Ancien')
    for (const id of [target, old]) await makeShareLink(id)
    const cookies = await enterNeutralView(client, giver.cookies, `/lists/${list}`)
    const send = managerApi(client, cookies)
    const writes = [
      ['put', `/wishes/${wish}/received`, { isReceived: true }],
      ['put', `/wishes/${got}/received`, { isReceived: false }],
      ['put', `/lists/${list}/reminder`, {}],
      ['put', `/lists/${old}/archive`, { isArchived: false }],
      ['post', `/lists/${list}/copy`, { wishIds: [wish], listId: null }],
      ['post', `/lists/${list}/copy`, { wishIds: [wish], listId: target }],
      ['post', `/lists/${old}/copy`, { wishIds: [past], listId: target }],
      ['put', `/lists/${list}`, { name: 'Neuf', occasionOn: null, groupIds: [shared] }],
      ['put', `/lists/${list}/order`, { wishIds: [got, wish] }],
      ['post', `/lists/${list}/wishes`, wishForm()],
      ['put', `/wishes/${wish}`, wishForm({ title: 'Neuf' })],
      ['put', `/wishes/${wish}/favorite`, { isFavorite: true }],
      ['post', `/lists/${list}/share-link`, {}],
      ['delete', `/lists/${target}/share-link`, {}],
      // Refused before the state of an archived List is told.
      ['post', `/lists/${old}/share-link`, {}],
      ['delete', `/lists/${old}/share-link`, {}],
      ['put', `/wishes/${past}/received`, { isReceived: true }],
      ['put', `/lists/${old}/reminder`, {}],
      ['delete', `/wishes/${wish}`, {}],
      ['put', `/lists/${list}/archive`, { isArchived: true }],
      ['delete', `/lists/${list}`, {}],
    ] as const
    const before = await everything()
    for (const [method, path, body] of writes) {
      const refused = await send(method, path, body)
      assert.equal(refused.status(), 409, `${method} ${path}`)
      assert.deepEqual(refused.body(), {
        message: 'La vue neutre est activée dans ce navigateur : rien n’a changé.',
      })
    }
    assert.deepEqual(await everything(), before)

    // The access comes first: the refusal says nothing of a List out of reach.
    const zoeCookies = await enterNeutralView(client, member.cookies, `/lists/${list}`)
    const other = managerApi(client, zoeCookies)
    await answers(other('put', `/wishes/${wish}/received`, { isReceived: true }), 403)
    await answers(other('put', `/lists/${old}/archive`, { isArchived: false }), 404)
    await answers(send('put', `/lists/${randomUUIDv7()}/reminder`), 404)

    // The Recipient has no neutral view, even after entering the one of someone else.
    const own = await makeWish(hers, 'Boussole')
    const leaCookies = await enterNeutralView(client, owner.cookies, `/lists/${list}`)
    const recipient = managerApi(client, leaCookies)
    await answers(recipient('put', `/wishes/${own}/received`, { isReceived: true }), 200)
    await answers(recipient('post', `/lists/${hers}/copy`, { wishIds: [own], listId: null }), 201)
    await answers(recipient('put', `/lists/${hers}/archive`, { isArchived: true }), 200)

    await answers(send('delete', '/neutral-view', { page: `/lists/${list}` }), 303)
    await answers(send('put', `/wishes/${wish}/received`, { isReceived: true }), 200)
  })
})
