import { randomUUIDv7 } from 'node:crypto'
import emitter from '@adonisjs/core/services/emitter'
import limiter from '@adonisjs/limiter/services/main'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import { SecrecyService } from '#secrecy/secrecy_service'
import { personViewer } from '#secrecy/viewer'
import { demoPeople } from '#services/demo_account'
import { runMaintenance } from '#services/maintenance'
import { enterNeutralView } from '#tests/helpers/browser'
import { giftScene } from '#tests/helpers/gifts'
import {
  appoint,
  leaveGroup,
  makeList,
  makePerson,
  openAccount,
  pageProps,
  visit,
} from '#tests/helpers/lists'
import {
  accountOf,
  answers,
  bell,
  center,
  itemsOf,
  makeNotification,
  quoted,
  rows,
  told,
} from '#tests/helpers/notifications'
import { managerApi } from '#tests/helpers/managers'
import { clearPeople, makeReservation } from '#tests/helpers/reservations'
import { makeSurprise, surpriseForm } from '#tests/helpers/surprises'
import { makeVariants, makeWish, variantForm, wishForm } from '#tests/helpers/wishes'

const [admin, lea, paul, zoe] = demoPeople

const texts = async (client: ApiClient, member: Parameters<typeof center>[1], query = '') => {
  const items = await itemsOf(client, member, query)
  return items.map(({ text }) => text)
}

test.group('Notifications', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('NTF-1 changing, withdrawing or receiving a reserved Wish tells its giver, and no one else', async ({
    assert,
    client,
  }) => {
    const { owner, giver, member, list } = await giftScene(client)
    const [scarf, teapot, book] = await Promise.all(
      ['Écharpe', 'Théière', 'Le Petit Prince'].map((title) => makeWish(list, title))
    )
    for (const id of [scarf!, teapot!, book!]) await makeReservation(paul.id, id)
    const free = await makeWish(list, 'Libre')
    await owner.send('put', `/wishes/${free}`, wishForm({ title: 'Libre et changé' }))
    await owner.send('put', `/wishes/${free}/received`, { isReceived: true })
    assert.isEmpty(await rows())

    const changed = wishForm({ title: 'Écharpe rouge' })
    await answers(200, owner.send('put', `/wishes/${scarf}`, changed))
    await answers(200, owner.send('put', `/wishes/${teapot}/received`, { isReceived: true }))
    await answers(200, owner.send('delete', `/wishes/${book}`))

    assert.sameMembers(await told(), [
      `${paul.name}: wish_changed`,
      `${paul.name}: wish_received`,
      `${paul.name}: wish_withdrawn`,
    ])
    assert.sameMembers(await texts(client, giver), [
      `${lea.name} a modifié ${quoted('Écharpe')}`,
      `${lea.name} a noté ${quoted('Théière')} comme reçu`,
      `${lea.name} a retiré ${quoted('Le Petit Prince')}`,
    ])
    assert.equal(await bell(client, giver), 3)
    for (const other of [owner, member]) {
      assert.isEmpty(await itemsOf(client, other))
      assert.equal(await bell(client, other), 0)
    }
  })

  test('A Surprise tells its giver too, but nothing is said of what does not change the gift', async ({
    assert,
    client,
  }) => {
    const { boss, owner, member, list } = await giftScene(client)
    const surprise = await makeSurprise(list, zoe.id, 'Concert')
    await makeReservation(paul.id, surprise)
    const wish = await makeWish(list, 'Théière')
    const [red, blue] = await makeVariants(wish, ['Rouge', 'Bleue'])
    const kept = [variantForm('Rouge', { id: red }), variantForm('Bleue', { id: blue })]
    await makeReservation(paul.id, wish, { variantId: red })

    await owner.send('put', `/wishes/${wish}`, wishForm({ variants: kept, isFavorite: true }))
    await owner.send('put', `/wishes/${wish}/favorite`, { isFavorite: false })
    await owner.send('put', `/wishes/${wish}/received`, { isReceived: false })
    await member.send('put', `/surprises/${surprise}`, surpriseForm({ title: 'Concert' }))
    assert.isEmpty(await told())

    await member.send('put', `/surprises/${surprise}`, surpriseForm({ title: 'Opéra' }))
    assert.sameMembers(await told(), [`${paul.name}: wish_changed`])
    await member.send('delete', `/surprises/${surprise}`)
    assert.sameMembers(await told(), [`${paul.name}: wish_changed`, `${paul.name}: wish_withdrawn`])
    assert.isEmpty(await itemsOf(client, owner))
    assert.isEmpty(await itemsOf(client, boss))
  })

  test('NTF-2 without an Account, each Manager of the giver is told, but the Recipient', async ({
    assert,
    client,
  }) => {
    const { owner, giver, papy, list } = await giftScene(client)
    await appoint(zoe.id, papy)
    const wish = await makeWish(list, 'Loupe')
    const reservation = await makeReservation(papy, wish)
    await owner.send('put', `/wishes/${wish}`, wishForm({ title: 'Grande loupe' }))

    // Léa manages Papy too, and the gift is for her.
    assert.sameMembers(await told(), [`${paul.name}: wish_changed`, `${zoe.name}: wish_changed`])
    const [item] = await itemsOf(client, giver)
    assert.equal(item!.text, `${lea.name} a modifié ${quoted('Loupe')}`)
    assert.equal(item!.about, 'Réservé par Papy')
    const opened = await giver.send('post', item!.openUrl)
    opened.assertBodyContains({ href: `/gifts/${reservation}` })

    // Whoever stops managing Papy no longer reads what concerns him.
    await db.from('managers').where({ manager_person_id: zoe.id, managed_person_id: papy }).delete()
    const member = await db
      .from('notifications')
      .where('account_id', await accountOf(zoe.id))
      .first()
    assert.isNull(member.read_at)
    assert.equal(await unreadOf(zoe.id), 0)
  })

  test('With an Account, the giver alone is told, not who manages them', async ({
    assert,
    client,
  }) => {
    const { owner, group: rives, list } = await giftScene(client)
    const mamie = await makePerson('Mamie', [rives])
    await openAccount(mamie)
    await appoint(zoe.id, mamie)
    const wish = await makeWish(list, 'Loupe')
    await makeReservation(mamie, wish)
    await owner.send('put', `/wishes/${wish}`, wishForm({ title: 'Grande loupe' }))
    assert.sameMembers(await told(), ['Mamie: wish_changed'])
  })

  test('NTF-3 the only Manager of the giver changes her own reserved Wish: no trace, and her bell stays the same', async ({
    assert,
    client,
  }) => {
    const { owner, group: rives, list } = await giftScene(client)
    const mamie = await makePerson('Mamie', [rives])
    await appoint(lea.id, mamie)
    const ids = await Promise.all(['Loupe', 'Tasse', 'Vase'].map((title) => makeWish(list, title)))
    for (const id of ids) await makeReservation(mamie, id)
    const before = await pageProps(client, owner.cookies, '/notifications')

    await owner.send('put', `/wishes/${ids[0]}`, wishForm({ title: 'Grande loupe' }))
    await owner.send('put', `/wishes/${ids[1]}/received`, { isReceived: true })
    await owner.send('delete', `/wishes/${ids[2]}`)
    await owner.send('delete', `/lists/${list}`)

    assert.isEmpty(await rows())
    assert.deepEqual(await pageProps(client, owner.cookies, '/notifications'), before)
    assert.equal(await bell(client, owner), 0)
  })

  test('The Recipient who manages the giver is not told of what someone else does to their gifts', async ({
    assert,
    client,
  }) => {
    const { giver, owner, papy, list } = await giftScene(client)
    await appoint(paul.id, lea.id)
    await appoint(zoe.id, papy)
    const ids = await Promise.all(['Loupe', 'Tasse', 'Vase'].map((title) => makeWish(list, title)))
    for (const id of ids) await makeReservation(papy, id)

    // Paul acts for Léa. They both manage Papy, with Zoé.
    await giver.send('put', `/wishes/${ids[0]}`, wishForm({ title: 'Grande loupe' }))
    await giver.send('put', `/wishes/${ids[1]}/received`, { isReceived: true })
    await giver.send('delete', `/wishes/${ids[2]}`)

    const types = ['wish_changed', 'wish_received', 'wish_withdrawn']
    assert.sameMembers(
      await told(),
      types.map((type) => `${zoe.name}: ${type}`)
    )
    assert.equal(await bell(client, owner), 0)
  })

  test('The author of an action is not told of it, whoever they act for', async ({
    assert,
    client,
  }) => {
    const { giver, papy, group: rives } = await giftScene(client)
    const list = await makeList(papy, [rives])
    const [mine, his] = [await makeWish(list, 'Loupe'), await makeWish(list, 'Pipe')]
    await makeReservation(paul.id, mine)
    await makeReservation(zoe.id, his)
    // Paul manages Papy, and offers him the first one himself.
    await giver.send('put', `/wishes/${mine}`, wishForm({ title: 'Grande loupe' }))
    await giver.send('put', `/wishes/${his}`, wishForm({ title: 'Grande pipe' }))
    assert.sameMembers(await told(), [`${zoe.name}: wish_changed`])
  })

  test('NTF-4 unread changes of a Wish are one notification, put back on top; once read, the next one is new', async ({
    assert,
    client,
  }) => {
    const { owner, giver, list } = await giftScene(client)
    const [scarf, teapot] = [await makeWish(list, 'Écharpe'), await makeWish(list, 'Théière')]
    await makeReservation(paul.id, scarf)
    await makeReservation(paul.id, teapot)
    const change = async (id: string, title: string) =>
      await answers(200, owner.send('put', `/wishes/${id}`, wishForm({ title })))

    await change(scarf, 'Écharpe 1')
    await change(teapot, 'Théière 1')
    assert.deepEqual(await texts(client, giver), [
      `${lea.name} a modifié ${quoted('Théière')}`,
      `${lea.name} a modifié ${quoted('Écharpe')}`,
    ])
    await change(scarf, 'Écharpe 2')
    await change(scarf, 'Écharpe 3')
    const { items } = await center(client, giver)
    assert.deepEqual(
      items.map(({ text }) => text),
      [`${lea.name} a modifié ${quoted('Écharpe')}`, `${lea.name} a modifié ${quoted('Théière')}`]
    )
    assert.equal(await bell(client, giver), 2)

    await giver.send('post', items[0]!.openUrl)
    assert.equal(await bell(client, giver), 1)
    await change(scarf, 'Écharpe 4')
    assert.lengthOf(await itemsOf(client, giver), 3)
    assert.equal(await bell(client, giver), 2)
  })

  test(
    'NTF-4 a gift given back then reserved again keeps one unread notification, which leads to the new Reservation: {what}'
  )
    .with([{ what: 'a Wish' }, { what: 'a Surprise' }])
    .run(async ({ assert, client }, { what }) => {
      const { owner, giver, member, list } = await giftScene(client)
      const isWish = what === 'a Wish'
      const gift = await (isWish
        ? makeWish(list, 'Écharpe')
        : makeSurprise(list, zoe.id, 'Écharpe'))
      const change = async (title: string) => {
        const [author, path, form] = isWish
          ? [owner, 'wishes', wishForm({ title })]
          : [member, 'surprises', surpriseForm({ title })]
        await answers(200, author.send('put', `/${path}/${gift}`, form))
      }
      const first = await makeReservation(paul.id, gift)
      await change('Écharpe 1')
      await answers(200, giver.send('delete', `/reservations/${first}`))
      const second = await makeReservation(paul.id, gift)
      await change('Écharpe 2')
      await change('Écharpe 3')

      assert.lengthOf(await rows(), 1)
      assert.equal(await bell(client, giver), 1)
      const [item] = await itemsOf(client, giver)
      const opened = await giver.send('post', item!.openUrl)
      opened.assertBody({ href: `/gifts/${second}` })

      // Nothing has changed since the next one: what was already told still leads to it.
      await change('Écharpe 4')
      await answers(200, giver.send('delete', `/reservations/${second}`))
      const third = await makeReservation(paul.id, gift)
      const [last] = await itemsOf(client, giver)
      const reopened = await giver.send('post', last!.openUrl)
      reopened.assertBody({ href: `/gifts/${third}` })
    })

  test('The same gift reserved by a reader, then by each Person they manage, is told for each of them', async ({
    assert,
    client,
  }) => {
    const { owner, giver, group: rives, papy, list } = await giftScene(client)
    const mamie = await makePerson('Mamie', [rives])
    await appoint(paul.id, mamie)
    const wish = await makeWish(list, 'Loupe')
    for (const giverId of [paul.id, papy, mamie]) {
      const id = await makeReservation(giverId, wish)
      await answers(200, owner.send('put', `/wishes/${wish}`, wishForm({ title: giverId })))
      await db.from('reservations').where({ id }).delete()
    }
    const items = await itemsOf(client, giver)
    assert.deepEqual(
      items.map(({ about }) => about),
      ['Réservé par Mamie', 'Réservé par Papy', null]
    )
  })

  test('A change is looked into the same way whether someone is to be told, no one, or the Recipient only', async ({
    assert,
    client,
  }) => {
    const { owner, papy, group: rives, list } = await giftScene(client)
    const mamie = await makePerson('Mamie', [rives])
    await appoint(lea.id, mamie)
    const givers = { nobody: null, an_account: paul.id, managers: papy, recipient_only: mamie }
    const actions = {
      changed: (id: string) => owner.send('put', `/wishes/${id}`, wishForm({ title: 'Rouge' })),
      received: (id: string) => owner.send('put', `/wishes/${id}/received`, { isReceived: true }),
      withdrawn: (id: string) => owner.send('delete', `/wishes/${id}`),
    }
    for (const [action, act] of Object.entries(actions)) {
      const seen: Record<string, string[]> = {}
      for (const [giver, giverId] of Object.entries(givers)) {
        const wish = await makeWish(list, 'Écharpe')
        if (giverId) await makeReservation(giverId, wish)
        seen[giver] = await statementsOf(() => answers(200, act(wish)))
      }
      assert.isTrue(seen.nobody!.some((sql) => sql.includes('INSERT INTO notifications')))
      for (const giver of Object.keys(givers))
        assert.deepEqual(seen[giver], seen.nobody, `${action}: ${giver}`)
    }
    assert.isNotEmpty(await rows())
  })

  test('Saving a Wish as it was tells no one, even when an older change is still to be seen', async ({
    assert,
    client,
  }) => {
    const { owner, list } = await giftScene(client)
    const wish = await makeWish(list, 'Écharpe')
    await makeReservation(paul.id, wish)
    await owner.send('put', `/wishes/${wish}`, wishForm({ title: 'Écharpe rouge' }))
    await db.from('notifications').delete()
    await owner.send('put', `/wishes/${wish}`, wishForm({ title: 'Écharpe rouge' }))
    await owner.send(
      'put',
      `/wishes/${wish}`,
      wishForm({ title: 'Écharpe rouge', isFavorite: true })
    )
    assert.isEmpty(await rows())
  })

  test('A refused action leaves no notification', async ({ assert, client }) => {
    const { owner, member, list } = await giftScene(client)
    const wish = await makeWish(list, 'Écharpe')
    await makeReservation(paul.id, wish)
    const refused = wishForm({ title: 'Autre', imageId: randomUUIDv7() })
    await answers(422, owner.send('put', `/wishes/${wish}`, refused))
    await answers(403, member.send('put', `/wishes/${wish}`, wishForm({ title: 'Autre' })))
    await answers(403, member.send('delete', `/wishes/${wish}`))
    assert.isEmpty(await rows())
  })

  test('A Reservation released by an Admin tells who was giving, and stays readable', async ({
    assert,
    client,
  }) => {
    const { boss, owner, giver, member, group: rives, list } = await giftScene(client)
    await db.table('group_people').insert({ group_id: rives, person_id: admin.id })
    const wish = await makeWish(list, 'Écharpe')
    const reservation = await makeReservation(paul.id, wish)
    await answers(200, boss.send('delete', `/reservations/${reservation}`))

    assert.sameMembers(await told(), [`${paul.name}: reservation_released`])
    const [item] = await itemsOf(client, giver)
    assert.equal(item!.text, `${admin.name} a libéré ta réservation de ${quoted('Écharpe')}`)
    const opened = await giver.send('post', item!.openUrl)
    opened.assertStatus(200)
    opened.assertBody({ href: `/lists/${list}` })

    // Who releases their own gift knows it already.
    await makeReservation(zoe.id, wish)
    const own = await db.from('reservations').where('wish_id', wish).firstOrFail()
    await answers(200, member.send('delete', `/reservations/${own.id}`))
    assert.lengthOf(await rows(), 1)
    assert.isEmpty(await itemsOf(client, owner))
  })

  test('A released Reservation taken again leads to the gift, then to the center once the List is out of reach', async ({
    assert,
    client,
  }) => {
    const { boss, giver, group: rives, papy, list } = await giftScene(client)
    await db.table('group_people').insert({ group_id: rives, person_id: admin.id })
    const wish = await makeWish(list, 'Écharpe')
    const released = await makeReservation(paul.id, wish)
    await answers(200, boss.send('delete', `/reservations/${released}`))
    const taken = await makeReservation(paul.id, wish)
    const [item] = await itemsOf(client, giver)
    const seen = await giver.send('post', item!.openUrl)
    seen.assertBody({ href: `/gifts/${taken}` })

    // Papy, whom Paul manages, gave access too.
    await leaveGroup(paul.id, rives)
    await leaveGroup(papy, rives)
    const [kept] = await itemsOf(client, giver)
    assert.equal(kept!.text, item!.text)
    const opened = await giver.send('post', item!.openUrl)
    opened.assertStatus(200)
    opened.assertBody({ href: '/notifications' })
  })

  test('An appointment tells the managed Person and the new Manager, but who made it', async ({
    assert,
    client,
  }) => {
    const { boss, giver, member, papy } = await giftScene(client)
    await boss.send('post', `/admin/people/${papy}/managers`, { personIds: [zoe.id] })
    assert.sameMembers(await told(), [`${zoe.name}: manager_added`])
    const [toZoe] = await itemsOf(client, member)
    assert.equal(toZoe!.text, 'Tu es maintenant Manager de « Papy »')
    const opened = await member.send('post', toZoe!.openUrl)
    opened.assertBody({ href: '/me' })

    // Whoever stops managing Papy no longer reads that they did.
    await db.from('notifications').update({ read_at: null })
    assert.equal(await bell(client, member), 1)
    const left = await member.send('delete', `/me/managed/${papy}`)
    left.assertStatus(200)
    assert.isEmpty(await itemsOf(client, member))
    assert.equal(await bell(client, member), 0)
    await answers(404, member.send('post', toZoe!.openUrl))
    await answers(200, member.send('post', '/notifications/read'))
    const [unseen] = await rows()
    assert.isNull(unseen!.read_at)

    await db.from('notifications').delete()
    await boss.send('post', `/admin/people/${lea.id}/managers`, { personIds: [paul.id, admin.id] })
    assert.sameMembers(await told(), [
      `${lea.name}: manager_added`,
      `${lea.name}: manager_added`,
      `${paul.name}: manager_added`,
    ])

    await db.from('notifications').delete()
    const chosen = await giver.send('post', '/me/managers', { personIds: [zoe.id] })
    chosen.assertStatus(200)
    assert.sameMembers(await told(), [`${zoe.name}: manager_added`])
  })

  test('NTF-8 the notification of another Account is neither read nor opened', async ({
    assert,
    client,
  }) => {
    const { boss, giver, member, list } = await giftScene(client)
    const wish = await makeWish(list, 'Écharpe')
    const reservationId = await makeReservation(paul.id, wish)
    const id = await makeNotification(paul.id, {
      reservation_id: reservationId,
      recipient_person_id: lea.id,
    })
    for (const other of [boss, member]) {
      const [taken, unknown] = [
        await other.send('post', `/notifications/${id}/open`),
        await other.send('post', `/notifications/${randomUUIDv7()}/open`),
      ]
      taken.assertStatus(404)
      assert.deepEqual(taken.body(), unknown.body())
      await other.send('post', '/notifications/read')
      assert.isEmpty(await itemsOf(client, other))
      assert.equal(await bell(client, other), 0)
    }
    const [row] = await rows()
    assert.isNull(row!.read_at)
    assert.equal(await bell(client, giver), 1)

    const guest = await client.get('/notifications').redirects(0)
    guest.assertStatus(302)
    guest.assertHeader('location', '/login')
  })

  test('NTF-9 a notification put by hand at the Recipient is neither shown, counted, opened nor marked as read', async ({
    assert,
    client,
  }) => {
    const { owner, papy, list } = await giftScene(client)
    const before = await pageProps(client, owner.cookies, '/notifications')
    const wish = await makeWish(list, 'Écharpe')
    const reservationId = await makeReservation(papy, wish)
    // Each reference is enough by itself.
    for (const reference of [
      { reservation_id: reservationId, recipient_person_id: lea.id },
      { reservation_id: reservationId },
      { recipient_person_id: lea.id },
    ]) {
      await db.from('notifications').delete()
      const id = await makeNotification(lea.id, { ...reference, about_person_id: papy })
      const names = Object.keys(reference).join()
      assert.deepEqual(await pageProps(client, owner.cookies, '/notifications'), before, names)
      assert.equal(await bell(client, owner), 0, names)
      await answers(404, owner.send('post', `/notifications/${id}/open`))
      await answers(200, owner.send('post', '/notifications/read'))
      const [row] = await rows()
      assert.isNull(row!.read_at, names)
    }
  })

  test('NTF-13 deleting a List or a Person tells who had reserved, and their notification stays readable', async ({
    assert,
    client,
  }) => {
    const { boss, owner, giver, member, group: rives, list } = await giftScene(client)
    const scarf = await makeWish(list, 'Écharpe')
    const concert = await makeSurprise(list, zoe.id, 'Concert')
    await makeReservation(paul.id, scarf)
    await makeReservation(zoe.id, concert)
    await answers(200, owner.send('delete', `/lists/${list}`))
    assert.sameMembers(await told(), [
      `${paul.name}: wish_withdrawn`,
      `${zoe.name}: wish_withdrawn`,
    ])

    const mamie = await makePerson('Mamie', [rives])
    const hers = await makeList(mamie, [rives])
    const reservation = await makeReservation(paul.id, await makeWish(hers, 'Loupe'))
    const gone = await boss.send('delete', `/admin/people/${mamie}`, { name: 'Mamie' })
    gone.assertStatus(200)

    const { items } = await center(client, giver)
    assert.deepEqual(
      items.map(({ text }) => text),
      [`${admin.name} a retiré ${quoted('Loupe')}`, `${lea.name} a retiré ${quoted('Écharpe')}`]
    )
    const opened = await giver.send('post', items[0]!.openUrl)
    opened.assertBody({ href: `/gifts/${reservation}` })
    assert.deepEqual(await texts(client, member), [`${lea.name} a retiré ${quoted('Concert')}`])
    assert.isEmpty(await itemsOf(client, owner))
  })

  test('NTF-14 a giver who lost the List is not told of a change, but is of a withdrawal', async ({
    assert,
    client,
  }) => {
    const { owner, group: rives, list } = await giftScene(client)
    const mamie = await makePerson('Mamie', [rives])
    // Paul still sees the List himself: what counts is the Person who gives.
    await appoint(paul.id, mamie)
    const wish = await makeWish(list, 'Écharpe')
    await makeReservation(zoe.id, wish)
    const other = await makeWish(list, 'Théière')
    await makeReservation(mamie, other)
    await leaveGroup(zoe.id, rives)
    await leaveGroup(mamie, rives)

    for (const id of [wish, other]) {
      await owner.send('put', `/wishes/${id}`, wishForm({ title: 'Secret récent' }))
      await owner.send('put', `/wishes/${id}/received`, { isReceived: true })
    }
    assert.isEmpty(await rows())
    for (const id of [wish, other]) await owner.send('delete', `/wishes/${id}`)
    assert.sameMembers(await told(), [
      `${paul.name}: wish_withdrawn`,
      `${zoe.name}: wish_withdrawn`,
    ])
    // The title they reserved, not the one written since.
    for (const { data } of await rows()) assert.notInclude(data, 'Secret récent')
  })

  test('The center shows 30 notifications a page, and « Tout marquer comme lu » empties the bell', async ({
    assert,
    client,
  }) => {
    const { giver } = await giftScene(client)
    for (let rank = 0; rank < 32; rank++)
      await makeNotification(paul.id, {
        data: JSON.stringify({ author: lea.name, title: `Souhait ${rank}` }),
        updated_at: new Date(Date.UTC(2026, 0, 1, 0, rank)).toISOString(),
      })
    const first = await center(client, giver)
    assert.lengthOf(first.items, 30)
    assert.equal(first.items[0]!.text, `${lea.name} a modifié ${quoted('Souhait 31')}`)
    assert.isTrue(first.items[0]!.isNew)
    assert.isNull(first.newerUrl)
    assert.equal(first.unread!.count, 32)
    const second = await center(client, giver, '?page=2')
    assert.deepEqual(
      second.items.map(({ text }) => text),
      [
        `${lea.name} a modifié ${quoted('Souhait 1')}`,
        `${lea.name} a modifié ${quoted('Souhait 0')}`,
      ]
    )
    assert.isNull(second.olderUrl)
    assert.equal(first.olderUrl, '/notifications?page=2')
    assert.equal(second.newerUrl, '/notifications?page=1')
    for (const page of ['0', '-1', 'x', '1.5'])
      assert.lengthOf(await itemsOf(client, giver, `?page=${page}`), 30)

    await answers(200, giver.send('post', '/notifications/read'))
    const read = await center(client, giver)
    assert.notProperty(read, 'unread')
    assert.isTrue(read.items.every(({ isNew }) => !isNew))
    assert.isNull(read.readAll)
  })

  test('A browser in the neutral view gets no number and no notification, and every action is refused the same', async ({
    assert,
    client,
  }) => {
    const { giver, list } = await giftScene(client)
    const id = await makeNotification(paul.id, { recipient_person_id: lea.id })
    assert.equal(await bell(client, giver), 1)
    const cookies = await enterNeutralView(client, giver.cookies, `/lists/${list}`)
    const browser = { cookies, send: managerApi(client, cookies) }
    const entry = await visit(client, cookies, `/lists/${list}?view=neutral`)
    const entered = entry.body()
    assert.notProperty(entered.props, 'unread')

    const strayed = await visit(client, cookies, '/notifications').redirects(0)
    strayed.assertStatus(302)
    strayed.assertHeader('location', '/notifications?view=neutral')
    const neutral = await visit(client, cookies, '/notifications?view=neutral')
    const { props } = neutral.body()
    for (const name of ['unread', 'items', 'readAll', 'push']) assert.notProperty(props, name)
    // Pages without a neutral screen of their own say no more.
    for (const path of ['/my-lists', '/me']) assert.equal(await bell(client, browser, path), 0)

    const [open, unknown, readAll] = [
      await browser.send('post', `/notifications/${id}/open`),
      await browser.send('post', `/notifications/${randomUUIDv7()}/open`),
      await browser.send('post', '/notifications/read'),
    ]
    for (const response of [open, unknown, readAll]) {
      response.assertStatus(409)
      assert.deepEqual(response.body(), open.body())
    }
    const [row] = await rows()
    assert.isNull(row!.read_at)
  })

  test('The maintenance removes the notifications read more than 90 days ago, and no other', async ({
    assert,
    client,
  }) => {
    await giftScene(client)
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
    await makeNotification(paul.id, { read_at: ago(91) })
    const kept = [
      await makeNotification(paul.id, { read_at: ago(89) }),
      await makeNotification(paul.id, { read_at: null }),
    ]
    await db
      .from('notifications')
      .where('id', kept[1]!)
      .update({ created_at: ago(400) })
    await runMaintenance()
    const left = await rows()
    assert.sameMembers(
      left.map(({ id }) => id),
      kept
    )
  })
})

/** Every statement sent to the database while `run` lasts. */
async function statementsOf(run: () => Promise<unknown>) {
  const { config } = db.getRawConnection('sqlite')!.connection!
  const originalDebug = config.debug
  const statements: string[] = []
  config.debug = true
  const unsubscribe = emitter.on('db:query', ({ sql }: { sql: string }) => {
    statements.push(sql)
  })
  try {
    await run()
  } finally {
    unsubscribe()
    config.debug = originalDebug
  }
  return statements
}

/** What the bell of an Account says, straight from the rule. */
function unreadOf(personId: string) {
  return SecrecyService.unreadNotifications(db.connection(), personViewer(personId))
}
