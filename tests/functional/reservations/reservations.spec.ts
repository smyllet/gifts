import { randomUUIDv7 } from 'node:crypto'
import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { demoPeople } from '#services/demo_account'
import { SecrecyService } from '#secrecy/secrecy_service'
import { personViewer } from '#secrecy/viewer'
import { managerApi, managerSession } from '#tests/helpers/managers'
import { appoint, leaveGroup, makeGroup, makeList, pageProps } from '#tests/helpers/lists'
import { makeImage, makeVariants, makeWish, variantForm, wishForm } from '#tests/helpers/wishes'
import {
  clearPeople,
  makeReservation,
  onlyReservation,
  reservationOf,
} from '#tests/helpers/reservations'

const [admin, lea, paul, zoe] = demoPeople

async function signIn(client: ApiClient, person: (typeof demoPeople)[number]) {
  const cookies = await managerSession(client, person)
  return { cookies, send: managerApi(client, cookies) }
}
type Member = Awaited<ReturnType<typeof signIn>>

async function shared(client: ApiClient, columns = {}, options = {}) {
  const [owner, giver, member] = [
    await signIn(client, lea),
    await signIn(client, paul),
    await signIn(client, zoe),
  ]
  const group = await makeGroup('Rives', lea.id, paul.id, zoe.id)
  const list = await makeList(lea.id, [group], options)
  const wish = await makeWish(list, 'Théière', columns)
  return { owner, giver, member, group, list, wish }
}

async function seen(client: ApiClient, { cookies }: Member, listId: string, wishId: string) {
  const { secrets } = await pageProps(client, cookies, `/lists/${listId}`)
  const page = await pageProps(client, cookies, `/wishes/${wishId}`)
  return [secrets?.wishes[wishId].reservation, page.secrets?.wishes[wishId].reservation]
}

test.group('Reservations', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('RSV-1 a free Wish becomes reserved, then bought, then reserved again, and members see who gives it', async ({
    assert,
    client,
  }) => {
    const { list, wish, giver, member } = await shared(client)
    assert.deepEqual(await seen(client, member, list, wish), [null, null])

    const given = await giver.send('post', `/wishes/${wish}/reservation`)
    given.assertStatus(201)
    assert.equal(given.body().message, `Réservé. ${lea.name} ne le voit pas.`)
    const { id } = await reservationOf(wish)
    for (const shown of await seen(client, member, list, wish))
      assert.containSubset(shown, {
        label: `Réservé par ${paul.name}`,
        bought: false,
        mine: false,
        giver: { name: paul.name },
      })
    for (const shown of await seen(client, giver, list, wish))
      assert.containSubset(shown, { label: 'Tu l’offres · Réservé', mine: true })

    const bought = await giver.send('put', `/reservations/${id}`, { status: 'bought' })
    bought.assertStatus(200)
    assert.equal(bought.body().message, 'Noté comme acheté.')
    for (const shown of await seen(client, member, list, wish))
      assert.containSubset(shown, { label: `Acheté par ${paul.name}`, bought: true })

    const back = await giver.send('put', `/reservations/${id}`, { status: 'reserved' })
    back.assertStatus(200)
    assert.equal(back.body().message, 'De nouveau réservé.')
    for (const shown of await seen(client, member, list, wish))
      assert.containSubset(shown, { label: `Réservé par ${paul.name}`, bought: false })

    const released = await giver.send('delete', `/reservations/${id}`)
    released.assertStatus(200)
    assert.equal(released.body().message, 'Réservation libérée.')
    assert.deepEqual(await seen(client, member, list, wish), [null, null])
    const next = await member.send('post', `/wishes/${wish}/reservation`)
    next.assertStatus(201)
  })

  test('RSV-2 the Recipient gets the same 404 whether the Wish is free, reserved, received, archived or unknown', async ({
    assert,
    client,
  }) => {
    const { list, owner } = await shared(client)
    const archived = await makeList(lea.id, [], { archived: true })
    const free = await makeWish(list, 'Libre')
    const taken = await makeWish(list, 'Pris')
    const received = await makeWish(list, 'Reçu', { received_at: new Date().toISOString() })
    const old = await makeWish(archived, 'Ancien')
    const several = await makeWish(list, 'Variantes')
    await makeVariants(several, ['Rouge', 'Bleue'])
    const secret = await makeReservation(paul.id, taken)
    const answers = []
    for (const id of [free, taken, received, old, several, randomUUIDv7(), 'nothing'])
      for (const body of [{}, { variantId: 'broken' }, { variantId: randomUUIDv7() }])
        answers.push(await owner.send('post', `/wishes/${id}/reservation`, body))
    for (const id of [secret, randomUUIDv7(), 'nothing']) {
      for (const body of [{}, { status: 'bought' }, { status: 'lost' }, { variantId: 'broken' }])
        answers.push(await owner.send('put', `/reservations/${id}`, body))
      answers.push(await owner.send('delete', `/reservations/${id}`))
    }
    for (const answer of answers) {
      answer.assertStatus(404)
      assert.equal(answer.text(), answers[0].text())
    }
    const statusSaved = await onlyReservation()
    assert.equal(statusSaved.status, 'reserved')
  })

  test('RSV-5 two Reservations sent together leave one, and the other is told who made it', async ({
    assert,
    client,
  }) => {
    const { giver, member, list } = await shared(client)
    for (let round = 0; round < 5; round++) {
      const wish = await makeWish(list, `Course ${round}`)
      const answers = await Promise.all([
        giver.send('post', `/wishes/${wish}/reservation`),
        member.send('post', `/wishes/${wish}/reservation`),
      ])
      assert.deepEqual(answers.map((answer) => answer.status()).sort(), [201, 409])
      const rows = await db.from('reservations').where('wish_id', wish)
      assert.lengthOf(rows, 1)
      const winner = rows[0].giver_person_id === paul.id ? paul : zoe
      const refused = answers.find((answer) => answer.status() === 409)!
      assert.equal(refused.body().message, `${winner.name} vient de le réserver.`)
    }
  })

  test('Reserving twice says that the Wish is already mine', async ({ assert, client }) => {
    const { wish, giver } = await shared(client)
    const { send } = giver
    await send('post', `/wishes/${wish}/reservation`)
    const again = await send('post', `/wishes/${wish}/reservation`)
    again.assertStatus(409)
    assert.equal(again.body().message, 'Tu l’offres déjà.')
  })

  test('RSV-6 a Wish with Variants needs one of its own, which the other members see', async ({
    assert,
    client,
  }) => {
    const { list, wish, giver, member } = await shared(client)
    const [red, blue] = await makeVariants(wish, ['Rouge', 'Bleue'])
    const other = await makeWish(list, 'Autre')
    const [foreign] = await makeVariants(other, ['Verte', 'Jaune'])
    const refused = async (method: 'post' | 'put', path: string, bodies: object[]) => {
      for (const body of bodies) {
        const answer = await giver.send(method, path, body)
        answer.assertStatus(422)
        assert.deepEqual(answer.body().errors[0].field, 'variantId')
        assert.equal(answer.body().errors[0].message, 'Choisis une des versions proposées.')
      }
    }
    const wrong = [{ variantId: foreign }, { variantId: randomUUIDv7() }, { variantId: 'broken' }]
    await refused('post', `/wishes/${wish}/reservation`, [{}, { variantId: null }, ...wrong])
    assert.isNull(await reservationOf(wish))

    const given = await giver.send('post', `/wishes/${wish}/reservation`, { variantId: red })
    given.assertStatus(201)
    for (const shown of await seen(client, member, list, wish)) assert.equal(shown.variant, 'Rouge')

    const { id } = await onlyReservation()
    await refused('put', `/reservations/${id}`, wrong)
    const changed = await giver.send('put', `/reservations/${id}`, { variantId: blue })
    changed.assertStatus(200)
    assert.equal(changed.body().message, 'Version changée.')
    for (const shown of await seen(client, member, list, wish)) assert.equal(shown.variant, 'Bleue')
    const snapshotSaved = await onlyReservation()
    assert.equal(snapshotSaved.snapshot.variant.name, 'Bleue')

    const plain = await makeWish(list, 'Sans version')
    await refused('post', `/wishes/${plain}/reservation`, [{ variantId: red }])
  })

  test('RSV-10 a received Wish and an archived List refuse the members', async ({
    assert,
    client,
  }) => {
    const { giver: member, wish } = await shared(client, { received_at: new Date().toISOString() })
    const old = await makeList(lea.id, [await makeGroup('Dunes', lea.id, paul.id)], {
      archived: true,
    })
    const archived = await makeWish(old, 'Ancien')
    const received = await member.send('post', `/wishes/${wish}/reservation`)
    received.assertStatus(409)
    assert.equal(received.body().message, 'Ce souhait ne peut plus être réservé.')
    const { secrets } = await pageProps(client, member.cookies, `/wishes/${wish}`)
    assert.isNull(secrets.wishes[wish].give)
    const hidden = await member.send('post', `/wishes/${archived}/reservation`)
    hidden.assertStatus(404)
    // A Manager still reads the archived List.
    await appoint(paul.id, lea.id)
    const read = await member.send('post', `/wishes/${archived}/reservation`)
    read.assertStatus(409)
    assert.equal(read.body().message, 'Ce souhait ne peut plus être réservé.')
    const page = await pageProps(client, member.cookies, `/wishes/${archived}`)
    assert.isNull(page.secrets.wishes[archived].give)
    assert.lengthOf(await db.from('reservations'), 0)
  })

  test('RSV-11 reserving, buying, choosing again and releasing change no List, Wish or Variant', async ({
    assert,
    client,
  }) => {
    const { wish, giver } = await shared(client)
    const [red, blue] = await makeVariants(wish, ['Rouge', 'Bleue'])
    const past = '2020-01-01T00:00:00.000Z'
    const tables = ['lists', 'wishes', 'wish_variants']
    for (const table of tables) await db.from(table).update({ updated_at: past })
    const rows = () =>
      Promise.all([...tables, 'list_groups'].map((table) => db.from(table).orderBy('created_at')))
    const before = await rows()
    const { send } = giver
    const step = async (answer: ReturnType<typeof send>) => {
      const response = await answer
      assert.include([200, 201], response.status())
      assert.deepEqual(await rows(), before)
    }
    await step(send('post', `/wishes/${wish}/reservation`, { variantId: red }))
    const { id } = await onlyReservation()
    await step(send('put', `/reservations/${id}`, { status: 'bought' }))
    await step(send('put', `/reservations/${id}`, { variantId: blue }))
    await step(send('put', `/reservations/${id}`, { status: 'reserved' }))
    await step(send('delete', `/reservations/${id}`))
    assert.deepEqual(await rows(), before)
  })

  test('The copy holds the whole description, and a later change of the Wish leaves it alone', async ({
    assert,
    client,
  }) => {
    await signIn(client, lea)
    const [photo, small] = [await makeImage(lea.id), await makeImage(lea.id)]
    const { wish, owner, giver } = await shared(
      client,
      { note: 'En fonte', url: 'https://example.com/a', price_cents: 4200, image_id: photo },
      { name: 'Noël', occasionOn: '2030-12-24' }
    )
    const [red, blue] = await makeVariants(wish, ['Rouge', 'Bleue'], {
      price_cents: 3900,
      url: 'https://example.com/v',
    })
    await db.from('wish_variants').where('id', red).update({ image_id: small })
    const { send } = giver
    await send('post', `/wishes/${wish}/reservation`, { variantId: red })
    const variant = { name: 'Rouge', priceCents: 3900, url: 'https://example.com/v' }
    const copy = {
      recipientName: lea.name,
      recipientColor: 'sky',
      recipientShape: 'arch',
      listName: 'Noël',
      occasionOn: '2030-12-24',
      title: 'Théière',
      note: 'En fonte',
      url: 'https://example.com/a',
      priceCents: 4200,
      imageId: photo,
      variant: { ...variant, id: red, imageId: small },
      variantKept: false,
      variants: [
        { ...variant, id: red, imageId: small },
        { ...variant, id: blue, name: 'Bleue', imageId: null },
      ],
    }
    const snapshotSaved = await onlyReservation()
    assert.deepEqual(snapshotSaved.snapshot, copy)
    const saved = await owner.send('put', `/wishes/${wish}`, wishForm({ title: 'Bouilloire' }))
    saved.assertStatus(200)
    const kept = await onlyReservation()
    assert.deepEqual(kept.snapshot, copy)
    assert.isNull(kept.variant_id)
  })

  test('A chosen Variant that is taken away stays the one the members read', async ({
    assert,
    client,
  }) => {
    const { list, wish, owner, giver, member } = await shared(client)
    const [red, blue] = await makeVariants(wish, ['Rouge', 'Bleue'])
    await giver.send('post', `/wishes/${wish}/reservation`, { variantId: red })
    const variants = [variantForm('Bleue', { id: blue }), variantForm('Verte')]
    const saved = await owner.send('put', `/wishes/${wish}`, wishForm({ variants }))
    saved.assertStatus(200)
    for (const shown of await seen(client, member, list, wish)) assert.equal(shown.variant, 'Rouge')
  })

  test('Only the giver changes or releases: 403 for whoever reads the List, 404 for anyone else', async ({
    assert,
    client,
  }) => {
    const { wish, member } = await shared(client)
    const guest = await signIn(client, admin)
    const id = await makeReservation(paul.id, wish)
    const attempts = [
      ['put', `/reservations/${id}`, { status: 'bought' }],
      ['put', `/reservations/${id}`, { status: 'broken' }],
      ['delete', `/reservations/${id}`, {}],
    ] as const
    const expect = async ({ send }: Member, status: number, message: string) => {
      for (const [method, path, body] of attempts) {
        const answer = await send(method, path, body)
        answer.assertStatus(status)
        assert.equal(answer.body().message, message)
      }
    }
    const forbidden =
      'Seuls la Personne qui l’offre et ses Managers peuvent changer cette réservation.'
    // An Admin without a link to the List, in another Group.
    await makeGroup('Dunes', admin.id, paul.id)
    await expect(guest, 404, 'Page introuvable')
    const reserve = await guest.send('post', `/wishes/${wish}/reservation`)
    reserve.assertStatus(404)
    await expect(member, 403, forbidden)
    // A Manager of the Recipient, as any other reader: an Admin releases, and changes nothing.
    await appoint(admin.id, lea.id)
    const seenByAdmin = await guest.send('put', `/reservations/${id}`, { status: 'bought' })
    seenByAdmin.assertStatus(403)
    assert.equal(seenByAdmin.body().message, forbidden)
    const { secrets } = await pageProps(client, guest.cookies, `/wishes/${wish}`)
    assert.equal(secrets.wishes[wish].reservation.label, `Réservé par ${paul.name}`)
    assert.isNull(secrets.wishes[wish].change.buy)
    const statusSaved = await onlyReservation()
    assert.equal(statusSaved.status, 'reserved')
    const released = await guest.send('delete', `/reservations/${id}`)
    released.assertStatus(200)
    await db.from('accounts').where('person_id', admin.id).update({ is_admin: false })
    const again = await makeReservation(paul.id, wish)
    const refused = await guest.send('delete', `/reservations/${again}`)
    refused.assertStatus(403)
    assert.equal(refused.body().message, forbidden)
  })

  test('A Manager of the Recipient reserves for themselves', async ({ client }) => {
    const { wish } = await shared(client)
    const { send } = await signIn(client, admin)
    await appoint(admin.id, lea.id)
    const given = await send('post', `/wishes/${wish}/reservation`)
    given.assertStatus(201)
  })

  test('Without a session, every Reservation route refuses', async ({ assert, client }) => {
    const { wish } = await shared(client)
    const id = await makeReservation(paul.id, wish)
    const visitor = await client.get('/login')
    const cookies = Object.fromEntries(
      Object.entries(visitor.cookies()).map(([name, { value }]) => [name, value])
    )
    const send = managerApi(client, cookies)
    const attempts = [
      ['post', `/wishes/${wish}/reservation`],
      ['put', `/reservations/${id}`],
      ['delete', `/reservations/${id}`],
    ] as const
    for (const [method, path] of attempts) {
      const refused = await send(method, path, { status: 'bought' })
      refused.assertHeader('location', '/login')
    }
    const statusSaved = await onlyReservation()
    assert.equal(statusSaved.status, 'reserved')
  })

  test('A giver who no longer sees the List keeps the Reservation but cannot follow the Wish', async ({
    assert,
    client,
  }) => {
    const { group: rives, list, wish, giver, member } = await shared(client)
    const [red, blue] = await makeVariants(wish, ['Rouge', 'Bleue'])
    await giver.send('post', `/wishes/${wish}/reservation`, { variantId: red })
    await leaveGroup(paul.id, rives)
    const { id } = await onlyReservation()
    const followed = await giver.send('put', `/reservations/${id}`, { variantId: blue })
    followed.assertStatus(422)
    const bought = await giver.send('put', `/reservations/${id}`, { status: 'bought' })
    bought.assertStatus(200)
    for (const shown of await seen(client, member, list, wish))
      assert.equal(shown.label, `Acheté par ${paul.name}`)
    const released = await giver.send('delete', `/reservations/${id}`)
    released.assertStatus(200)
  })

  test('The database refuses a second Reservation, an own gift and a Reservation without a Wish', async ({
    assert,
    client,
  }) => {
    const { wish } = await shared(client)
    await makeReservation(paul.id, wish)
    await assert.rejects(() => makeReservation(zoe.id, wish), /UNIQUE/)
    await db.from('reservations').delete()
    await assert.rejects(() => makeReservation(lea.id, wish), /CHECK/)
    const id = await makeReservation(paul.id, wish)
    const row = db.from('reservations').where({ id })
    await assert.rejects(() => row.clone().update({ wish_id: null }), /CHECK/)
    await assert.rejects(() => row.clone().update({ surprise_id: randomUUIDv7() }), /CHECK/)
    await assert.rejects(() => row.clone().update({ status: 'lost' }), /CHECK/)
  })

  test('the service itself gives the Secrets of a List only to a member who sees it', async ({
    assert,
    client,
  }) => {
    const { list, wish } = await shared(client)
    await makeReservation(paul.id, wish)
    const read = (viewer: Parameters<typeof SecrecyService.forList>[1]) =>
      SecrecyService.forList(db.connection(), viewer, list)

    const seenByMember = await read(personViewer(zoe.id))
    assert.equal(seenByMember?.size, 1)
    assert.isNull(await read(personViewer(lea.id)))
    // This account manages the instance, but belongs to no Group of this List.
    assert.isNull(await read(personViewer(admin.id)))
    assert.isNull(await read({ kind: 'guest', confirmedNotRecipient: true }))
  })
})
