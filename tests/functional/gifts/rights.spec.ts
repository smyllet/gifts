import { randomUUIDv7 } from 'node:crypto'
import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { SecrecyService } from '#secrecy/secrecy_service'
import { personViewer } from '#secrecy/viewer'
import { demoPeople } from '#services/demo_account'
import { enterNeutralView } from '#tests/helpers/browser'
import { acknowledge, giftCards, giftScene, giftsPage, onlyCard } from '#tests/helpers/gifts'
import { appoint, leaveGroup, makeList, makePerson, visit } from '#tests/helpers/lists'
import { managerApi } from '#tests/helpers/managers'
import { clearPeople, makeReservation, reservationOf } from '#tests/helpers/reservations'
import { comparable, makeSurprise, type Member } from '#tests/helpers/surprises'
import { imageStatus, makeImage, makeWish } from '#tests/helpers/wishes'

const [admin, lea, paul, zoe] = demoPeople

/** Every address of a gift answers this Account as an unknown one does. */
async function hidden(client: ApiClient, reader: Member, id: string) {
  const calls = (gift: string) => [
    visit(client, reader.cookies, `/gifts/${gift}`),
    reader.send('post', `/gifts/${gift}/acknowledge`, { seen: 'withdrawn' }),
  ]
  const before = await db.from('reservations').where('id', id).first()
  const answers = await Promise.all(calls(id))
  const unknown = await Promise.all(calls(randomUUIDv7()))
  const same = answers.every(
    (answer, index) =>
      JSON.stringify(comparable(answer)).replaceAll(id, 'ID') ===
      JSON.stringify(comparable(unknown[index]!)).replaceAll(/[\da-f]{8}-[\da-f-]{27}/g, 'ID')
  )
  const after = await db.from('reservations').where('id', id).first()
  return {
    statuses: answers.map((answer) => answer.status()),
    same,
    untouched: JSON.stringify(before) === JSON.stringify(after),
  }
}

/** Once the gift is withdrawn, its two other actions tell this Account nothing either. */
async function untraced({ send }: Member, id: string) {
  const answers = [
    await send('put', `/reservations/${id}`, { status: 'bought' }),
    await send('delete', `/reservations/${id}`),
    await send('delete', `/reservations/${randomUUIDv7()}`),
  ]
  return {
    statuses: [...new Set(answers.map((answer) => answer.status()))],
    texts: new Set(answers.map((answer) => answer.text())).size,
  }
}
const nothing = { statuses: [404, 404], same: true, untouched: true }

test.group('Rights on my gifts', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('GFT-6 Marie, Manager of Papy, never learns what he gives her, even once it is withdrawn')
    .with(['reserved', 'Wish removed', 'List removed', 'List archived', 'received'])
    .run(async ({ assert, client }, state) => {
      const { owner, papy, list, group: rives } = await giftScene(client)
      const image = await makeImage(lea.id)
      const other = await makeList(paul.id, [rives])
      const known = await makeWish(other, 'Rabot', { price_cents: 100 })
      await makeReservation(papy, known)
      const query = `?person=${papy}`
      const past = `${query}&tab=past`
      const read = async () => [
        await giftsPage(client, owner, query),
        await giftsPage(client, owner, past),
      ]
      const without = await read()
      const wish = await makeWish(list, 'Théière', { price_cents: 5000, image_id: image })
      const id = await makeReservation(papy, wish)
      if (state === 'Wish removed') await owner.send('delete', `/wishes/${wish}`)
      if (state === 'List removed') await owner.send('delete', `/lists/${list}`)
      const now = new Date().toISOString()
      if (state === 'List archived')
        await db.from('lists').where('id', list).update({ archived_at: now })
      if (state === 'received')
        await db.from('wishes').where('id', wish).update({ received_at: now })
      assert.deepEqual(await read(), without)
      assert.notInclude(JSON.stringify(await read()), id)
      assert.notInclude(JSON.stringify(await read()), 'Théière')
      assert.deepEqual(await hidden(client, owner, id), nothing)
      for (const [method, body] of [
        ['put', { status: 'bought' }],
        ['delete', {}],
      ] as const) {
        const refused = await owner.send(method, `/reservations/${id}`, body)
        refused.assertStatus(404)
      }
      if (state.endsWith('removed'))
        assert.equal(await imageStatus(client, owner.cookies, image), 404)
    })

  test('GFT-7 the second Manager of Papy sees it, with its picture and its actions')
    .with([false, true])
    .run(async ({ assert, client }, removed) => {
      const { owner, giver, papy, list } = await giftScene(client)
      const image = await makeImage(lea.id)
      const wish = await makeWish(list, 'Théière', { price_cents: 5000, image_id: image })
      const id = await makeReservation(papy, wish, {}, { recipientName: lea.name })
      if (removed) await owner.send('delete', `/lists/${list}`)
      const card = await onlyCard(client, giver, `?person=${papy}`)
      assert.equal(card.title, 'Théière')
      assert.equal(await imageStatus(client, giver.cookies, image), 200)
      const detail = await visit(client, giver.cookies, `/gifts/${id}`)
      detail.assertStatus(200)
      if (removed) {
        assert.equal(card.alerts[0]!.help, `${lea.name} ne sait pas que Papy l’avait réservé.`)
        const kept = await acknowledge(giver, card, 'withdrawn')
        kept.assertStatus(200)
      }
      const bought = await giver.send('put', card.gift.change!.url, { status: 'bought' })
      bought.assertStatus(200)
    })

  test('GFT-9 the copy answers 404 to anyone but its giver and their Managers')
    .with([
      'member',
      'other Group',
      'Admin',
      'Recipient',
      'indirect Manager',
      'former Manager',
      'Manager of the Recipient',
    ])
    .run(async ({ assert, client }, reader) => {
      const { boss, owner, giver, member, group: rives, papy, list } = await giftScene(client)
      const wish = await makeWish(list, 'Théière')
      const byPapy = ['indirect Manager', 'former Manager'].includes(reader)
      const id = await makeReservation(byPapy ? papy : paul.id, wish)
      if (reader === 'other Group') await leaveGroup(zoe.id, rives)
      if (reader === 'indirect Manager') await appoint(admin.id, paul.id)
      if (reader === 'former Manager')
        await db.from('managers').where('manager_person_id', paul.id).delete()
      if (reader === 'Manager of the Recipient') await appoint(zoe.id, lea.id)
      const who = {
        'member': member,
        'other Group': member,
        'Admin': boss,
        'Recipient': owner,
        'indirect Manager': boss,
        'former Manager': giver,
        'Manager of the Recipient': member,
      }[reader]!
      for (const withdrawn of [false, true]) {
        if (withdrawn) await owner.send('delete', `/wishes/${wish}`)
        assert.deepEqual(await hidden(client, who, id), nothing)
        assert.lengthOf(await giftCards(client, who), 0)
        if (withdrawn) assert.deepEqual(await untraced(who, id), { statuses: [404], texts: 1 })
      }
    })

  test('a Recipient who is an Admin has no more right than another', async ({ assert, client }) => {
    const { owner, papy, list } = await giftScene(client)
    await db.from('accounts').where('person_id', lea.id).update({ is_admin: true })
    const id = await makeReservation(papy, await makeWish(list, 'Théière'))
    assert.deepEqual(await hidden(client, owner, id), nothing)
    assert.lengthOf(await giftCards(client, owner, `?person=${papy}`), 0)
  })

  test('the Manager of a giver sees nothing of a Recipient they do not see', async ({
    assert,
    client,
  }) => {
    const { boss, owner, list } = await giftScene(client)
    await appoint(admin.id, paul.id)
    const wish = await makeWish(list, 'Théière')
    await makeReservation(paul.id, wish)
    const before = await onlyCard(client, boss, `?person=${paul.id}`)
    assert.isNull(before.access)
    await db.from('list_groups').delete()
    const without = await onlyCard(client, boss, `?person=${paul.id}`)
    assert.isNotNull(without.access)
    await owner.send('put', `/wishes/${wish}`, { title: 'Bouilloire' })
    assert.deepEqual(await onlyCard(client, boss, `?person=${paul.id}`), without)
  })

  test('MGR-3 managing Papy, who manages Mamie, gives neither her Drafts nor her gifts', async ({
    assert,
    client,
  }) => {
    const { boss, member, group: rives, list } = await giftScene(client)
    // Admin manages Zoé, who manages Mamie.
    await appoint(admin.id, zoe.id)
    const mamie = await makePerson('Mamie', [rives])
    await appoint(zoe.id, mamie)
    const draft = await makeList(mamie)
    const secret = await makeWish(draft, 'Châle')
    const id = await makeReservation(mamie, await makeWish(list, 'Théière'))
    const direct = await visit(client, member.cookies, `/gifts?person=${mamie}`)
    direct.assertStatus(200)
    const indirect = await visit(client, boss.cookies, `/gifts?person=${mamie}`)
    const unknown = await visit(client, boss.cookies, `/gifts?person=${randomUUIDv7()}`)
    indirect.assertStatus(404)
    assert.equal(
      JSON.stringify(comparable(indirect)).replaceAll(/[\da-f]{8}-[\da-f-]{27}/g, 'ID'),
      JSON.stringify(comparable(unknown)).replaceAll(/[\da-f]{8}-[\da-f-]{27}/g, 'ID')
    )
    assert.deepEqual(await hidden(client, boss, id), nothing)
    const { people } = await giftsPage(client, boss)
    assert.deepEqual(
      people.map(({ name }) => name),
      ['Moi', zoe.name]
    )
    for (const path of [`/lists/${draft}`, `/wishes/${secret}`]) {
      const refused = await visit(client, boss.cookies, path)
      refused.assertStatus(404)
    }
  })

  test('the Manager of a giver only reads the copy of what they do not see themselves', async ({
    assert,
    client,
  }) => {
    const { giver, papy } = await giftScene(client)
    const tom = await makePerson('Tom')
    await appoint(papy, tom)
    // Papy sees it as the Manager of Tom, Paul has nothing to do with it.
    const list = await makeList(tom, [], { name: 'Brouillon' })
    const wish = await makeWish(list, 'Théière')
    const surprise = await makeSurprise(list, papy, 'Kaléidoscope')
    const ids = [await makeReservation(papy, wish), await makeReservation(papy, surprise)]
    await db.from('wishes').where('id', wish).update({ title: 'CANARY-Bouilloire' })
    await db.from('surprises').where('id', surprise).update({ title: 'CANARY-Boussole' })
    await db.from('lists').where('id', list).update({ name: 'CANARY-Solstice' })
    const cards = await giftCards(client, giver, `?person=${papy}`)
    assert.sameDeepMembers(
      cards.map(({ title, access, origin, alerts }) => ({ title, access, origin, alerts })),
      ['Théière', 'Kaléidoscope'].map((title) => ({
        title,
        access: 'Cette liste n’est plus accessible. Voici ce que Papy avait réservé.',
        origin: null,
        alerts: [],
      }))
    )
    for (const path of [`/gifts?person=${papy}`, ...ids.map((id) => `/gifts/${id}`)]) {
      const page = await visit(client, giver.cookies, path)
      page.assertStatus(200)
      assert.notInclude(page.text(), 'CANARY-')
    }
  })

  test('only a Person I manage has a tab of gifts: anyone else is unknown', async ({
    assert,
    client,
  }) => {
    const { boss, giver, member, papy } = await giftScene(client)
    const unknown = await visit(client, member.cookies, `/gifts?person=${randomUUIDv7()}`)
    unknown.assertStatus(404)
    for (const [reader, person] of [
      [member, papy],
      [member, lea.id],
      [boss, papy],
      [giver, lea.id],
      [member, 'papy'],
    ] as const) {
      const refused = await visit(client, reader.cookies, `/gifts?person=${person}`)
      refused.assertStatus(404)
    }
    // Refused where Secrets are read, not only by the page.
    const read = (person: string) =>
      SecrecyService.gifts(db.connection(), personViewer(paul.id), person)
    assert.deepEqual([await read(papy), await read(lea.id)], [[], null])
    await db.from('managers').where('manager_person_id', paul.id).delete()
    assert.isNull(await read(papy))
    const former = await visit(client, giver.cookies, `/gifts?person=${papy}`)
    former.assertStatus(404)
    const { people } = await giftsPage(client, giver)
    assert.deepEqual(
      people.map(({ name }) => name),
      ['Moi']
    )
  })

  test('without a session nothing can be acknowledged', async ({ assert, client }) => {
    const { list } = await giftScene(client)
    const wish = await makeWish(list, 'Théière')
    const id = await makeReservation(paul.id, wish)
    const answer = await client
      .post(`/gifts/${id}/acknowledge`)
      .accept('json')
      .redirects(0)
      .json({ seen: 'withdrawn' })
    assert.notEqual(answer.status(), 200)
    const row = await reservationOf(wish)
    assert.isNull(row.acknowledged_at)
  })
})

test.group('My gifts in the neutral view', (group) => {
  group.each.setup(async () => {
    await clearPeople()
    return clearPeople
  })

  test('no address of a gift shows one, and the page is the same with or without gifts', async ({
    assert,
    client,
  }) => {
    const { giver, papy, list } = await giftScene(client)
    const cookies = await enterNeutralView(client, giver.cookies, '/gifts')
    const read = async () => {
      const page = await visit(client, cookies, '/gifts?view=neutral')
      page.assertStatus(200)
      return page.body()
    }
    const without = await read()
    const id = await makeReservation(paul.id, await makeWish(list, 'Théière'))
    await makeReservation(papy, await makeSurprise(list, zoe.id))
    assert.deepEqual(await read(), without)
    assert.isTrue(without.props.neutral.active)
    assert.isUndefined(without.props.groups)
    for (const path of [
      '/gifts',
      '/gifts?tab=past',
      `/gifts?person=${papy}`,
      `/gifts/${id}`,
      `/gifts/${id}?view=neutral`,
      `/gifts/${randomUUIDv7()}`,
    ]) {
      const answer = await visit(client, cookies, path)
      answer.assertStatus(302)
      answer.assertHeader('location', '/gifts?view=neutral')
    }
  })

  test('its actions are refused, and the way out leads back to the gifts', async ({
    assert,
    client,
  }) => {
    const { giver, owner, list } = await giftScene(client)
    const wish = await makeWish(list, 'Théière')
    const id = await makeReservation(paul.id, wish)
    await owner.send('delete', `/wishes/${wish}`)
    const card = await onlyCard(client, giver)
    const browser = await enterNeutralView(client, giver.cookies, '/gifts')
    const send = managerApi(client, browser)
    const { body } = card.alerts[0]!.acknowledge!
    const refused = await send('post', card.acknowledgeUrl, body)
    refused.assertStatus(409)
    assert.deepEqual(refused.body(), {
      message: 'La vue neutre est activée dans ce navigateur : rien n’a changé.',
    })
    const row = await db.from('reservations').where('id', id).firstOrFail()
    assert.isNull(row.acknowledged_at)
    const left = await send('delete', '/neutral-view', { page: '/gifts' })
    left.assertStatus(303)
    left.assertHeader('location', '/gifts')
  })

  test('its actions answer the same to any identifier and any body', async ({ assert, client }) => {
    const { giver, owner, papy, list } = await giftScene(client)
    const wish = await makeWish(list, 'Théière')
    const own = await makeReservation(paul.id, wish)
    const forPapy = await makeReservation(papy, await makeSurprise(list, zoe.id))
    const others = await makeReservation(zoe.id, await makeWish(list, 'Loupe'))
    const removed = await makeWish(list, 'Panier')
    const withdrawn = await makeReservation(paul.id, removed)
    await owner.send('delete', `/wishes/${removed}`)
    const mine = await makeReservation(zoe.id, await makeWish(await makeList(paul.id), 'Rabot'))
    const cards = await giftCards(client, giver)
    const { gift, alerts, acknowledgeUrl } = cards.find(({ id }) => id === withdrawn)!
    assert.equal(acknowledgeUrl, `/gifts/${withdrawn}/acknowledge`)
    assert.equal(gift.change!.url, `/reservations/${withdrawn}`)
    const browser = await enterNeutralView(client, giver.cookies, '/gifts')
    const send = managerApi(client, browser)
    const before = await db.from('reservations').orderBy('id')
    const answers = new Set<string>()
    for (const id of [own, forPapy, others, withdrawn, mine, randomUUIDv7(), 'malformed'])
      for (const body of [
        {},
        alerts[0]!.acknowledge!.body,
        { seen: ['x'], keepVariant: 'yes' },
        { status: 'bought' },
        { status: 12, variantId: randomUUIDv7() },
      ])
        for (const [method, path] of [
          ['post', `/gifts/${id}/acknowledge`],
          ['put', `/reservations/${id}`],
          ['delete', `/reservations/${id}`],
        ] as const) {
          const { status, body: text } = comparable(await send(method, path, body))
          answers.add(`${status} ${text}`)
        }
    assert.deepEqual(
      [...answers],
      [
        `409 ${JSON.stringify({
          message: 'La vue neutre est activée dans ce navigateur : rien n’a changé.',
        })}`,
      ]
    )
    assert.deepEqual(await db.from('reservations').orderBy('id'), before)
  })

  test('an ordinary page tells the guard of the browser that it holds Secrets', async ({
    assert,
    client,
  }) => {
    const { giver, list } = await giftScene(client)
    const id = await makeReservation(paul.id, await makeWish(list, 'Théière'))
    for (const path of ['/gifts', `/gifts/${id}`]) {
      const page = await visit(client, giver.cookies, path)
      assert.deepEqual(page.body().props.neutral, { active: false })
      page.assertHeader('cache-control', 'private, no-store')
    }
  })
})
