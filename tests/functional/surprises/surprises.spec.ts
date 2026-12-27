import { randomUUID, randomUUIDv7 } from 'node:crypto'
import { mock } from 'node:test'
import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import emitter from '@adonisjs/core/services/emitter'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { SecrecyService } from '#secrecy/secrecy_service'
import { personViewer } from '#secrecy/viewer'
import { demoPeople } from '#services/demo_account'
import { enterNeutralView } from '#tests/helpers/browser'
import { managerApi } from '#tests/helpers/managers'
import {
  appoint,
  joinGroup,
  leaveGroup,
  makeGroup,
  makeList,
  openAccount,
  pageProps,
  visit,
} from '#tests/helpers/lists'
import { imageStatus, makeImage, makeWish, uploadImage } from '#tests/helpers/wishes'
import {
  clearPeople,
  makeReservation,
  onlyReservation,
  reservationOfSurprise,
} from '#tests/helpers/reservations'
import {
  comparable,
  makeSurprise,
  surpriseForm,
  surpriseRow,
  surpriseScene,
  surprisesOf,
  type Member,
} from '#tests/helpers/surprises'

const [admin, lea, paul, zoe] = demoPeople
const unknown = '019b3f42-8500-7010-8000-00000000dead'
const onlyEditors = 'Seuls la Personne qui la propose et ses Managers peuvent la modifier.'
const onlyRemovers =
  'Seuls la Personne qui la propose, ses Managers et un Admin peuvent la retirer.'
const refusedAuthor = 'Choisis une des Personnes proposées.'

const everySurprise = () =>
  db.from('surprises').orderBy(['created_at', 'id']).select('title', 'author_person_id')

function propose({ send }: Member, list: string, body: object = { title: 'Kaléidoscope' }) {
  return send('post', `/lists/${list}/surprises`, body)
}

/** What a reader learns of the Surprises of a List: title, who proposes it, and its state. */
async function read(client: ApiClient, member: Member, list: string) {
  const surprises = await surprisesOf(client, member, list)
  return surprises?.items.map(({ title, proposer, gift }) => [
    title,
    proposer.text,
    gift.reservation?.label ?? null,
  ])
}

test.group('Surprises', (surprises) => {
  surprises.each.setup(async () => {
    await clearPeople()
    await limiter.clear()
    return clearPeople
  })

  test('SUR-1 a member proposes a Surprise: the other members and the Managers of the Recipient see it with its author', async ({
    assert,
    client,
  }) => {
    const { boss, author, member, list } = await surpriseScene(client)
    await appoint(admin.id, lea.id)
    const empty = await surprisesOf(client, member, list)
    assert.deepEqual(
      [empty?.title, empty?.help, empty?.items, empty?.propose?.url],
      ['Surprises', `${lea.name} ne les voit pas`, [], `/lists/${list}/surprises`]
    )
    const sent = await propose(author, list, {
      title: '  Kaléidoscope ',
      note: 'Celui de la vitrine',
      url: 'exemple.fr/kaleidoscope',
      price: '49,90',
      authorId: paul.id,
    })
    sent.assertStatus(201)
    assert.equal(sent.body().message, 'Surprise proposée.')
    const row = await db.from('surprises').firstOrFail()
    assert.containSubset(row, {
      list_id: list,
      author_person_id: paul.id,
      title: 'Kaléidoscope',
      note: 'Celui de la vitrine',
      url: 'https://exemple.fr/kaleidoscope',
      price_cents: 4990,
      image_id: null,
    })
    assert.deepEqual(await read(client, author, list), [['Kaléidoscope', 'Proposée par toi', null]])
    for (const reader of [member, boss]) {
      assert.deepEqual(await read(client, reader, list), [
        ['Kaléidoscope', `Proposée par ${paul.name}`, null],
      ])
      const page = await pageProps(client, reader.cookies, `/surprises/${row.id}`)
      assert.containSubset(page, {
        title: 'Kaléidoscope',
        note: 'Celui de la vitrine',
        link: { url: 'https://exemple.fr/kaleidoscope', domain: 'exemple.fr' },
        proposer: {
          text: `Proposée par ${paul.name}. ${lea.name} ne la voit pas.`,
          person: { name: paul.name },
        },
        edit: null,
      })
    }
  })

  test('SUR-1 a Manager proposes for a Person who sees the List, and the others read that name', async ({
    assert,
    client,
  }) => {
    const { author, member, papy, list } = await surpriseScene(client)
    const shown = await surprisesOf(client, author, list)
    assert.deepEqual(
      shown?.propose?.authors.map(({ id, name }) => [id, name]),
      [
        [paul.id, 'Moi'],
        [papy, 'Papy'],
      ]
    )
    const sent = await propose(author, list, { title: 'Kaléidoscope', authorId: papy })
    sent.assertStatus(201)
    for (const reader of [author, member])
      assert.deepEqual(await read(client, reader, list), [
        ['Kaléidoscope', 'Proposée par Papy', null],
      ])
    const theirs = await surprisesOf(client, member, list)
    assert.deepEqual(
      theirs?.propose?.authors.map(({ id }) => id),
      [zoe.id]
    )
  })

  test('A Person who does not see the List, a stranger and an unknown one are refused alike as author', async ({
    assert,
    client,
  }) => {
    const { author, group, papy, list } = await surpriseScene(client)
    await leaveGroup(papy, group)
    const answers = []
    for (const authorId of [papy, zoe.id, lea.id, admin.id, unknown]) {
      const refused = await propose(author, list, { title: 'Kaléidoscope', authorId })
      refused.assertStatus(422)
      answers.push(refused.text())
    }
    assert.lengthOf(new Set(answers), 1)
    assert.deepEqual(JSON.parse(answers[0]!), {
      errors: [{ field: 'authorId', message: refusedAuthor }],
    })
    assert.deepEqual(await everySurprise(), [])
  })

  test('A Manager who only sees the List through someone must name them', async ({
    assert,
    client,
  }) => {
    const { boss, papy, list } = await surpriseScene(client)
    await appoint(admin.id, papy)
    const refused = await propose(boss, list)
    refused.assertStatus(422)
    refused.assertBody({ errors: [{ field: 'authorId', message: refusedAuthor }] })
    const sent = await propose(boss, list, { title: 'Kaléidoscope', authorId: papy })
    sent.assertStatus(201)
    assert.deepEqual(await everySurprise(), [{ title: 'Kaléidoscope', author_person_id: papy }])
  })

  test('Surprises are read oldest first, apart from the Wishes, and a deleted author is someone', async ({
    assert,
    client,
  }) => {
    const { member, papy, list } = await surpriseScene(client)
    await makeWish(list, 'Théière')
    await makeSurprise(list, paul.id, 'Seconde', { created_at: '2026-02-02T00:00:00.000Z' })
    await makeSurprise(list, papy, 'Première', { created_at: '2026-01-01T00:00:00.000Z' })
    await db.from('people').where('id', papy).delete()
    assert.deepEqual(await read(client, member, list), [
      ['Première', 'Proposée par quelqu’un', null],
      ['Seconde', `Proposée par ${paul.name}`, null],
    ])
    const { wishes } = await pageProps(client, member.cookies, `/lists/${list}`)
    assert.deepEqual(
      wishes.map(({ title }: { title: string }) => title),
      ['Théière']
    )
  })

  test('A Surprise has the limits of a Wish, and a refusal keeps nothing', async ({
    assert,
    client,
  }) => {
    const { author, list } = await surpriseScene(client)
    const id = await makeSurprise(list, paul.id, 'Boussole')
    const imageId = await uploadImage(client, author.cookies)
    const attempts = [
      ['title', { title: ' ' }],
      ['title', { title: 'a'.repeat(141) }],
      ['note', { note: 'a'.repeat(1001) }],
      ['url', { url: 'http://exemple.fr' }],
      ['price', { price: '100001' }],
      ['imageId', { imageId: unknown }],
    ] as const
    for (const [field, changes] of attempts) {
      const body = surpriseForm({ imageId, ...changes })
      for (const answer of [
        await propose(author, list, body),
        await author.send('put', `/surprises/${id}`, body),
      ]) {
        answer.assertStatus(422)
        assert.deepEqual(
          answer.body().errors.map((error: { field: string }) => error.field),
          [field]
        )
      }
    }
    for (const body of [
      { title: 'A', authorId: 12 },
      { title: 'A', giving: 'oui' },
    ]) {
      const answer = await propose(author, list, body)
      answer.assertStatus(422)
    }
    const partial = await author.send('put', `/surprises/${id}`, { title: 'Boussole' })
    partial.assertStatus(422)
    assert.deepEqual(await everySurprise(), [{ title: 'Boussole', author_person_id: paul.id }])
    const image = await db.from('images').where('id', imageId).firstOrFail()
    assert.isNull(image.attached_at)
  })

  test('SUR-2 the Recipient, even an Admin or a Manager of the author, gets on every route the 404 of an unknown Surprise', async ({
    assert,
    client,
  }) => {
    const { owner, author, papy, list } = await surpriseScene(client)
    await appoint(lea.id, paul.id)
    await db.from('accounts').where('person_id', lea.id).update({ is_admin: true })
    const archived = await makeList(lea.id, [], { archived: true })
    const [free, reserved, bought, own, old] = [
      await makeSurprise(list, paul.id, 'CANARY-Libre'),
      await makeSurprise(list, papy, 'CANARY-Réservée'),
      await makeSurprise(list, zoe.id, 'CANARY-Achetée'),
      await makeSurprise(list, null, 'CANARY-Orpheline'),
      await makeSurprise(archived, paul.id, 'CANARY-Archivée'),
    ]
    await makeReservation(zoe.id, reserved)
    await makeReservation(paul.id, bought, { status: 'bought' })
    const before = await Promise.all([db.from('surprises'), db.from('reservations')])
    const bodies = [{}, surpriseForm(), surpriseForm({ title: '' }), { giverId: paul.id, title: 4 }]
    const requests = [
      ['put', ''],
      ['delete', ''],
      ['post', '/reservation'],
    ] as const
    for (const body of bodies)
      for (const [method, suffix] of requests) {
        const missing = comparable(await owner.send(method, `/surprises/${unknown}${suffix}`, body))
        assert.equal(missing.status, 404)
        for (const id of [free, reserved, bought, own, old, 'mauvais'])
          assert.deepEqual(
            comparable(await owner.send(method, `/surprises/${id}${suffix}`, body)),
            missing
          )
      }
    const missingPage = comparable(await visit(client, owner.cookies, `/surprises/${unknown}`))
    assert.equal(missingPage.status, 404)
    for (const id of [free, reserved, bought, own, old])
      for (const query of ['', '?view=neutral'])
        assert.deepEqual(
          comparable(await visit(client, owner.cookies, `/surprises/${id}${query}`)).status,
          404
        )
    const page = await visit(client, owner.cookies, `/surprises/${reserved}`)
    assert.equal(page.text().replaceAll(reserved, 'ID'), missingPage.body.replaceAll(unknown, 'ID'))
    assert.deepEqual(await Promise.all([db.from('surprises'), db.from('reservations')]), before)
    // Nothing on their List says that this exists.
    const props = await pageProps(client, owner.cookies, `/lists/${list}`)
    assert.isNull(props.secrets)
    assert.notInclude(JSON.stringify(props), 'CANARY-')
    assert.notMatch(JSON.stringify(props), /surprise/i)
    assert.isNotNull(await surprisesOf(client, author, list))
  })

  test('SUR-2 proposing on their own List is the 404 of an unknown List, whatever is sent, and keeps nothing', async ({
    assert,
    client,
  }) => {
    const { owner, list } = await surpriseScene(client)
    const archived = await makeList(lea.id, [], { archived: true })
    const draft = await makeList(lea.id)
    const imageId = await uploadImage(client, owner.cookies)
    for (const body of [
      {},
      surpriseForm(),
      surpriseForm({ imageId }),
      surpriseForm({ imageId: unknown }),
      { title: '', authorId: 12 },
      { title: 'A', giving: true, authorId: lea.id },
      { title: 'A', giving: true, authorId: paul.id },
    ]) {
      const missing = comparable(await propose(owner, unknown, body))
      assert.equal(missing.status, 404)
      for (const id of [list, archived, draft, 'mauvais'])
        assert.deepEqual(comparable(await propose(owner, id, body)), missing)
    }
    assert.deepEqual(await everySurprise(), [])
    const image = await db.from('images').where('id', imageId).firstOrFail()
    assert.isNull(image.attached_at)
    assert.lengthOf(await db.from('reservations'), 0)
  })

  test('SUR-3 a Manager neither proposes for someone on their own List nor sees what that Person proposed there', async ({
    assert,
    client,
  }) => {
    const { author: marie, member, group, papy } = await surpriseScene(client)
    await openAccount(papy)
    const own = await makeList(paul.id, [group])
    const [proposed, given] = [
      await makeSurprise(own, papy, 'CANARY-Proposée', { created_at: '2026-01-01T00:00:00.000Z' }),
      await makeSurprise(own, zoe.id, 'CANARY-Offerte'),
    ]
    const id = await makeReservation(papy, given)
    const before = await db.from('surprises')
    for (const authorId of [papy, paul.id, unknown]) {
      const refused = await propose(marie, own, { title: 'Kaléidoscope', authorId })
      refused.assertStatus(404)
    }
    const props = await pageProps(client, marie.cookies, `/lists/${own}`)
    assert.isNull(props.secrets)
    for (const path of ['/', '/me/lists', `/lists/${own}`]) {
      const page = await visit(client, marie.cookies, path)
      assert.notInclude(page.text(), 'CANARY-')
    }
    for (const surprise of [proposed, given]) {
      const page = await visit(client, marie.cookies, `/surprises/${surprise}`)
      page.assertStatus(404)
      for (const [method, path, body] of [
        ['put', `/surprises/${surprise}`, surpriseForm()],
        ['delete', `/surprises/${surprise}`, {}],
        ['post', `/surprises/${surprise}/reservation`, { giverId: papy }],
        ['put', `/reservations/${id}`, { status: 'bought' }],
        ['delete', `/reservations/${id}`, {}],
      ] as const) {
        const refused = await marie.send(method, path, body)
        refused.assertStatus(404)
      }
    }
    assert.deepEqual(await db.from('surprises'), before)
    assert.lengthOf(await db.from('reservations').where('status', 'reserved'), 1)
    assert.deepEqual(await read(client, member, own), [
      ['CANARY-Proposée', 'Proposée par Papy', null],
      ['CANARY-Offerte', 'Proposée par toi', 'Réservé par Papy'],
    ])
  })

  test('SUR-3 naming the Person of the List, whom one manages, is a 404 whatever the state', async ({
    assert,
    client,
  }) => {
    const { author, member, group, papy } = await surpriseScene(client)
    const list = await makeList(papy, [group])
    const archived = await makeList(papy, [group], { archived: true })
    const [free, taken, old] = [
      await makeSurprise(list, zoe.id, 'Libre'),
      await makeSurprise(list, zoe.id, 'Prise'),
      await makeSurprise(archived, zoe.id, 'Ancienne'),
    ]
    await makeReservation(zoe.id, taken)
    const missing = comparable(await propose(author, unknown))
    for (const authorId of [papy, papy.toUpperCase()])
      for (const target of [list, archived])
        for (const body of [
          { title: 'A', authorId },
          { title: '', authorId },
        ])
          assert.deepEqual(comparable(await propose(author, target, body)), missing)
    for (const surprise of [free, taken, old])
      for (const body of [{ giverId: papy }, { giverId: papy.toUpperCase(), variantId: 12 }]) {
        const refused = await author.send('post', `/surprises/${surprise}/reservation`, body)
        assert.deepEqual(comparable(refused), missing)
      }
    // Who does not manage that Person learns nothing by naming them.
    const answers = []
    for (const id of [papy, unknown])
      answers.push(
        comparable(await propose(member, list, { title: 'A', authorId: id })),
        comparable(await member.send('post', `/surprises/${free}/reservation`, { giverId: id }))
      )
    assert.deepEqual(answers.slice(0, 2), answers.slice(2))
    assert.deepEqual([answers[0]!.status, answers[1]!.status], [422, 422])
    assert.lengthOf(await db.from('surprises'), 3)
    assert.lengthOf(await db.from('reservations'), 1)
  })

  test('SUR-4 a free Surprise becomes reserved, then bought, then free again, as in RSV-1, and members see who gives it', async ({
    assert,
    client,
  }) => {
    const { author, member, list } = await surpriseScene(client)
    const surprise = await makeSurprise(list, paul.id, 'Kaléidoscope', { price_cents: 4990 })
    const given = await member.send('post', `/surprises/${surprise}/reservation`)
    given.assertStatus(201)
    assert.equal(given.body().message, `Réservé. ${lea.name} ne le voit pas.`)
    const saved = await onlyReservation()
    assert.containSubset(saved, {
      giver_person_id: zoe.id,
      recipient_person_id: lea.id,
      list_id: list,
      surprise_id: surprise,
      wish_id: null,
      status: 'reserved',
    })
    assert.containSubset(saved.snapshot, {
      recipientName: lea.name,
      recipientColor: 'sky',
      recipientShape: 'arch',
      title: 'Kaléidoscope',
      priceCents: 4990,
      variants: [],
    })
    const path = `/reservations/${saved.id}`
    const labels = async (label: string | null) => {
      assert.deepEqual(await read(client, author, list), [
        ['Kaléidoscope', 'Proposée par toi', label],
      ])
      const { gift } = await pageProps(client, author.cookies, `/surprises/${surprise}`)
      assert.equal(gift.reservation?.label ?? null, label)
    }
    await labels(`Réservé par ${zoe.name}`)
    const bought = await member.send('put', path, { status: 'bought' })
    bought.assertStatus(200)
    await labels(`Acheté par ${zoe.name}`)
    const unbought = await member.send('put', path, { status: 'reserved' })
    unbought.assertStatus(200)
    await labels(`Réservé par ${zoe.name}`)
    const variant = await member.send('put', path, { variantId: unknown })
    variant.assertStatus(422)
    const released = await member.send('delete', path)
    released.assertStatus(200)
    await labels(null)
  })

  test('SUR-4 two Reservations of a Surprise sent together leave one, as in RSV-5', async ({
    assert,
    client,
  }) => {
    const { author, member, list } = await surpriseScene(client)
    for (let round = 0; round < 5; round++) {
      const surprise = await makeSurprise(list, paul.id, `Course ${round}`)
      const answers = await Promise.all([
        author.send('post', `/surprises/${surprise}/reservation`),
        member.send('post', `/surprises/${surprise}/reservation`),
      ])
      assert.deepEqual(answers.map((answer) => answer.status()).sort(), [201, 409])
      const rows = await db.from('reservations').where('surprise_id', surprise)
      assert.lengthOf(rows, 1)
      const winner = rows[0].giver_person_id === paul.id ? paul : zoe
      const refused = answers.find((answer) => answer.status() === 409)!
      assert.equal(refused.body().message, `${winner.name} vient de le réserver.`)
    }
  })

  test('SUR-4 only the giver, their Managers and, to release, an Admin who sees the List change it, as in RSV-7', async ({
    assert,
    client,
  }) => {
    const { boss, owner, author, member, group, papy, list } = await surpriseScene(client)
    await joinGroup(admin.id, group)
    const surprise = await makeSurprise(list, zoe.id)
    const given = await author.send('post', `/surprises/${surprise}/reservation`, { giverId: papy })
    given.assertStatus(201)
    const { id } = await onlyReservation()
    const path = `/reservations/${id}`
    for (const [actor, method, status] of [
      [member, 'put', 403],
      [member, 'delete', 403],
      [boss, 'put', 403],
      [owner, 'put', 404],
      [owner, 'delete', 404],
    ] as const) {
      const refused = await actor.send(method, path, { status: 'bought' })
      refused.assertStatus(status)
    }
    assert.deepEqual(await read(client, member, list), [
      ['Kaléidoscope', 'Proposée par toi', 'Réservé par Papy'],
    ])
    const [seen] = (await surprisesOf(client, boss, list))!.items
    assert.isNull(seen!.gift.change!.buy)
    assert.equal(seen!.gift.change!.release.text, 'Papy ne l’offre plus')
    const bought = await author.send('put', path, { status: 'bought' })
    bought.assertStatus(200)
    const released = await boss.send('delete', path)
    released.assertStatus(200)
    assert.isNull(await reservationOfSurprise(surprise))
  })

  test('Nobody reserves a Surprise they do not see, for someone who does not, or on an archived List', async ({
    assert,
    client,
  }) => {
    const { boss, author, member, group, papy, list } = await surpriseScene(client)
    const surprise = await makeSurprise(list, paul.id)
    const path = `/surprises/${surprise}/reservation`
    const hidden = await boss.send('post', path)
    hidden.assertStatus(404)
    for (const body of [{ giverId: papy }, { giverId: unknown }, { giverId: 12 }]) {
      const refused = await member.send('post', path, body)
      refused.assertStatus(422)
      assert.equal(refused.body().errors[0].field, 'giverId')
    }
    const variant = await member.send('post', path, { variantId: unknown })
    variant.assertStatus(422)
    await leaveGroup(papy, group)
    const outside = await author.send('post', path, { giverId: papy })
    outside.assertStatus(422)
    await appoint(admin.id, lea.id)
    await db.from('lists').update({ archived_at: new Date().toISOString() })
    const closed = await boss.send('post', path)
    closed.assertStatus(409)
    assert.equal(closed.body().message, 'Cette surprise ne peut plus être réservée.')
    const gone = await member.send('post', path)
    gone.assertStatus(404)
    assert.lengthOf(await db.from('reservations'), 0)
  })

  test('SUR-5 « Je l’offre moi-même » creates the Surprise and its Reservation together', async ({
    assert,
    client,
  }) => {
    const { author, member, papy, list } = await surpriseScene(client)
    const free = await propose(author, list, { title: 'Libre', authorId: papy, giving: false })
    free.assertStatus(201)
    assert.lengthOf(await db.from('reservations'), 0)
    const own = await propose(author, list, { title: 'Offerte', giving: true })
    own.assertStatus(201)
    assert.equal(own.body().message, 'Surprise proposée.')
    const behalf = await propose(author, list, { title: 'De Papy', giving: true, authorId: papy })
    behalf.assertStatus(201)
    assert.deepEqual(await read(client, member, list), [
      ['Libre', 'Proposée par Papy', null],
      ['Offerte', `Proposée par ${paul.name}`, `Réservé par ${paul.name}`],
      ['De Papy', 'Proposée par Papy', 'Réservé par Papy'],
    ])
    const copies = await db.from('reservations').orderBy('id').select('snapshot', 'status')
    assert.deepEqual(
      copies.map(({ snapshot, status }) => [JSON.parse(snapshot).title, status]),
      [
        ['Offerte', 'reserved'],
        ['De Papy', 'reserved'],
      ]
    )
  })

  test('SUR-5 a Reservation that fails takes the Surprise and its image back', async ({
    assert,
    client,
  }) => {
    const { author, list } = await surpriseScene(client)
    const imageId = await uploadImage(client, author.cookies)
    // An error of the database, then a Reservation refused because someone else already has it.
    for (const refusal of [
      "BEFORE INSERT ON reservations BEGIN SELECT RAISE(ABORT, 'refused')",
      `AFTER INSERT ON surprises BEGIN
        INSERT INTO reservations (id, giver_person_id, recipient_person_id, list_id, surprise_id, snapshot)
        VALUES ('faster', '${zoe.id}', '${lea.id}', '${list}', new.id, '{}')`,
    ]) {
      await db.rawQuery(`CREATE TRIGGER refuse_gifts ${refusal}; END`)
      try {
        const failed = await propose(author, list, { title: 'Offerte', imageId, giving: true })
        failed.assertStatus(500)
        assert.deepEqual(await everySurprise(), [])
        const image = await db.from('images').where('id', imageId).firstOrFail()
        assert.isNull(image.attached_at)
      } finally {
        await db.rawQuery('DROP TRIGGER refuse_gifts')
      }
    }
    const sent = await propose(author, list, { title: 'Offerte', imageId, giving: true })
    sent.assertStatus(201)
    assert.containSubset(await onlyReservation(), { snapshot: { imageId } })
  })

  test('SUR-6 the author and their Managers change and remove, an Admin who sees the List only removes, others get 403 or 404', async ({
    assert,
    client,
  }) => {
    const { boss, owner, author, member, group, papy, list } = await surpriseScene(client)
    const attempt = async (actor: Member, authorId: string | null, expected: [number, number]) => {
      const id = await makeSurprise(list, authorId, 'Boussole')
      const changed = await actor.send('put', `/surprises/${id}`, surpriseForm())
      assert.equal(changed.status(), expected[0])
      const row = await surpriseRow(id)
      assert.equal(row.title, expected[0] === 200 ? 'Kaléidoscope' : 'Boussole')
      assert.equal(row.author_person_id, authorId)
      const invalid = await actor.send('put', `/surprises/${id}`, { title: '' })
      assert.equal(invalid.status(), expected[0] === 200 ? 422 : expected[0])
      const removed = await actor.send('delete', `/surprises/${id}`)
      assert.equal(removed.status(), expected[1])
      assert.equal((await surpriseRow(id)) === null, expected[1] === 200)
      const page = await visit(client, actor.cookies, `/surprises/${id}`)
      assert.equal(page.status(), expected[1] === 403 ? 200 : 404)
      return [changed.body().message, removed.body().message]
    }
    assert.deepEqual(await attempt(author, paul.id, [200, 200]), [
      'Modifications enregistrées.',
      'Surprise retirée.',
    ])
    await attempt(author, papy, [200, 200])
    assert.deepEqual(await attempt(member, paul.id, [403, 403]), [onlyEditors, onlyRemovers])
    await attempt(member, null, [403, 403])
    // A Manager of the Recipient proposes nothing here: a mere reader.
    await appoint(zoe.id, lea.id)
    await attempt(member, paul.id, [403, 403])
    await attempt(boss, paul.id, [404, 404])
    await joinGroup(admin.id, group)
    await attempt(boss, paul.id, [403, 200])
    await attempt(boss, null, [403, 200])
    await attempt(owner, paul.id, [404, 404])
  })

  test('SUR-6 the page offers to each reader only what they may do', async ({ assert, client }) => {
    const { boss, author, member, group, papy, list } = await surpriseScene(client)
    await joinGroup(admin.id, group)
    const id = await makeSurprise(list, papy, 'Boussole', { price_cents: 1250 })
    for (const [reader, edits, removes] of [
      [author, true, true],
      [member, false, false],
      [boss, false, true],
    ] as const) {
      const [item] = (await surprisesOf(client, reader, list))!.items
      const page = await pageProps(client, reader.cookies, `/surprises/${id}`)
      for (const { edit, removal } of [item!, page]) {
        assert.equal(edit !== null, edits)
        assert.equal(removal !== null, removes)
        if (edits) assert.containSubset(edit.values, { title: 'Boussole', price: '12,50' })
        if (removes) assert.equal(removal.title, 'Retirer «\u00a0Boussole\u00a0» ?')
      }
    }
  })

  test('SUR-6 an author who lost the List gets 404, while a Manager of theirs who still sees it goes on', async ({
    assert,
    client,
  }) => {
    const { author, member, group, papy, list } = await surpriseScene(client)
    const [mine, theirs] = [
      await makeSurprise(list, zoe.id, 'Boussole'),
      await makeSurprise(list, papy, 'Longue-vue'),
    ]
    await leaveGroup(zoe.id, group)
    await leaveGroup(papy, group)
    const page = await visit(client, member.cookies, `/surprises/${mine}`)
    page.assertStatus(404)
    for (const method of ['put', 'delete'] as const) {
      const refused = await member.send(method, `/surprises/${mine}`, surpriseForm())
      refused.assertStatus(404)
    }
    assert.isNotNull(await surpriseRow(mine))
    const changed = await author.send('put', `/surprises/${theirs}`, surpriseForm())
    changed.assertStatus(200)
    const removed = await author.send('delete', `/surprises/${theirs}`)
    removed.assertStatus(200)
  })

  test('An archived List keeps its Surprises for the Managers of the Recipient, and refuses every change', async ({
    assert,
    client,
  }) => {
    const { boss, author, list } = await surpriseScene(client)
    await appoint(admin.id, lea.id)
    await appoint(admin.id, paul.id)
    const id = await makeSurprise(list, paul.id, 'Boussole')
    await db.from('lists').update({ archived_at: new Date().toISOString() })
    const shown = await surprisesOf(client, boss, list)
    assert.isNull(shown!.propose)
    assert.containSubset(shown!.items, [
      { title: 'Boussole', edit: null, removal: null, gift: { give: null } },
    ])
    for (const answer of [
      await propose(boss, list),
      await boss.send('put', `/surprises/${id}`, surpriseForm()),
      await boss.send('delete', `/surprises/${id}`),
    ]) {
      answer.assertStatus(409)
      assert.equal(answer.body().message, 'Archivée, en lecture seule')
    }
    for (const answer of [
      await propose(author, list),
      await author.send('put', `/surprises/${id}`, surpriseForm()),
      await author.send('delete', `/surprises/${id}`),
    ])
      answer.assertStatus(404)
    assert.deepEqual(await everySurprise(), [{ title: 'Boussole', author_person_id: paul.id }])
    await db.from('surprises').delete()
    assert.isNull(await surprisesOf(client, boss, list))
  })

  test('A stranger gets the 404 of an unknown List or Surprise, and a visitor is sent to the login', async ({
    assert,
    client,
  }) => {
    const { boss, author, list } = await surpriseScene(client)
    const id = await makeSurprise(list, paul.id, 'Boussole')
    const draft = await makeList(lea.id)
    const other = await makeGroup('Dunes', admin.id)
    await joinGroup(lea.id, other)
    const attempts = (listId: string, surprise: string): Array<Parameters<Member['send']>> => [
      ['post', `/lists/${listId}/surprises`, {}],
      ['put', `/surprises/${surprise}`, surpriseForm()],
      ['delete', `/surprises/${surprise}`, {}],
      ['post', `/surprises/${surprise}/reservation`, {}],
    ]
    const missing = []
    for (const attempt of attempts(unknown, unknown))
      missing.push(comparable(await boss.send(...attempt)))
    for (const [index, attempt] of attempts(list, id).entries())
      assert.deepEqual(comparable(await boss.send(...attempt)), missing[index])
    assert.deepEqual(
      missing.map(({ status }) => status),
      [404, 404, 404, 404]
    )
    // A Draft belongs to the Recipient and their Managers, even once a Surprise exists.
    const hidden = await makeSurprise(draft, paul.id, 'Longue-vue')
    for (const attempt of attempts(draft, hidden)) {
      const refused = await author.send(...attempt)
      refused.assertStatus(404)
    }
    const visitor = await client.get('/login')
    const cookies = Object.fromEntries(
      Object.entries(visitor.cookies()).map(([name, { value }]) => [name, value])
    )
    for (const attempt of attempts(list, id)) {
      const refused = await managerApi(client, cookies)(...attempt)
      refused.assertHeader('location', '/login')
    }
    const page = await client.get(`/surprises/${id}`).redirects(0)
    page.assertHeader('location', '/login')
    assert.lengthOf(await db.from('surprises'), 2)
    assert.lengthOf(await db.from('reservations'), 0)
  })

  test('A Manager who has just lost the author no longer acts for them', async ({
    assert,
    client,
  }) => {
    const { author, papy, list } = await surpriseScene(client)
    const id = await makeSurprise(list, papy, 'Boussole')
    await db.from('managers').where('managed_person_id', papy).delete()
    for (const method of ['put', 'delete'] as const) {
      const refused = await author.send(method, `/surprises/${id}`, surpriseForm())
      refused.assertStatus(403)
    }
    const refused = await propose(author, list, { title: 'A', authorId: papy })
    refused.assertStatus(422)
    assert.deepEqual(await everySurprise(), [{ title: 'Boussole', author_person_id: papy }])
  })

  test('SUR-7 the image of a Surprise answers 404 to the Recipient in every size, like an unknown one', async ({
    assert,
    client,
  }) => {
    const { boss, owner, author, member, list } = await surpriseScene(client)
    await appoint(lea.id, paul.id)
    await db.from('accounts').where('person_id', lea.id).update({ is_admin: true })
    const imageId = await uploadImage(client, author.cookies)
    const sent = await propose(author, list, { title: 'Kaléidoscope', imageId })
    sent.assertStatus(201)
    const { id } = await db.from('surprises').firstOrFail()
    const readImage = async (image: string, size: number) =>
      comparable(
        await client
          .get(`/images/${image}/${size}`)
          .cookies(owner.cookies)
          .accept('json')
          .redirects(0)
      )
    const refused = async () => {
      for (const size of [400, 1200]) {
        const missing = await readImage(randomUUIDv7(), size)
        assert.equal(missing.status, 404)
        assert.deepEqual(await readImage(imageId, size), missing)
      }
    }
    await refused()
    for (const size of [400, 1200]) {
      for (const { cookies } of [author, member])
        assert.equal(await imageStatus(client, cookies, imageId, size), 200)
      assert.equal(await imageStatus(client, boss.cookies, imageId, size), 404)
    }
    const shown = await client.get(`/images/${imageId}/400`).cookies(member.cookies)
    shown.assertHeader('cache-control', 'private, no-store')
    const [item] = (await surprisesOf(client, member, list))!.items
    assert.equal(item!.image, `/images/${imageId}/400`)
    // Then only the copy of the giver holds it: its sender, their Manager and the others lose it.
    const given = await member.send('post', `/surprises/${id}/reservation`)
    given.assertStatus(201)
    await appoint(lea.id, zoe.id)
    await refused()
    const removed = await author.send('delete', `/surprises/${id}`)
    removed.assertStatus(200)
    await refused()
    assert.equal(await imageStatus(client, member.cookies, imageId), 200)
    assert.equal(await imageStatus(client, author.cookies, imageId), 404)
  })

  test('SUR-7 a Surprise only takes an image its editor sent and nothing else holds', async ({
    assert,
    client,
  }) => {
    const { owner, author, member, papy, list } = await surpriseScene(client)
    const [own, theirs, recipients] = [
      await uploadImage(client, author.cookies),
      await uploadImage(client, member.cookies),
      await uploadImage(client, owner.cookies),
    ]
    const onWish = await makeImage(paul.id)
    await makeWish(list, 'Théière', { image_id: onWish })
    for (const imageId of [theirs, recipients, onWish]) {
      const refused = await propose(author, list, { title: 'A', imageId })
      refused.assertStatus(422)
      refused.assertBody({
        errors: [
          {
            field: 'imageId',
            message: 'Cette photo n’est plus disponible. Choisis-la à nouveau.',
          },
        ],
      })
    }
    const sent = await propose(author, list, { title: 'A', imageId: own, authorId: papy })
    sent.assertStatus(201)
    const { id } = await db.from('surprises').firstOrFail()
    const again = await propose(author, list, { title: 'B', imageId: own })
    again.assertStatus(422)
    // Another Manager of the author saves it without sending the image again.
    await appoint(zoe.id, papy)
    const kept = await member.send('put', `/surprises/${id}`, surpriseForm({ imageId: own }))
    kept.assertStatus(200)
    assert.containSubset(await surpriseRow(id), { image_id: own })
    const cleared = await member.send('put', `/surprises/${id}`, surpriseForm())
    cleared.assertStatus(200)
    for (const { cookies } of [owner, author, member])
      assert.equal(await imageStatus(client, cookies, own), 404)
  })

  test('The neutral view shows no Surprise and opens none', async ({ assert, client }) => {
    const { author, papy, list } = await surpriseScene(client)
    const id = await makeSurprise(list, papy, 'CANARY-Kaléidoscope')
    await makeReservation(paul.id, id)
    // The address alone, before this browser enters by the List.
    const [opened, missing] = [
      await visit(client, author.cookies, `/surprises/${id}?view=neutral`),
      await visit(client, author.cookies, `/surprises/${unknown}?view=neutral`),
    ]
    assert.equal(opened.status(), 404)
    assert.equal(opened.text().replaceAll(id, 'ID'), missing.text().replaceAll(unknown, 'ID'))
    const props = await pageProps(client, author.cookies, `/lists/${list}?view=neutral`)
    assert.isNull(props.secrets)
    assert.notInclude(JSON.stringify(props), 'CANARY-')
  })

  test('The neutral view answers for a Surprise without reading it', async ({ assert, client }) => {
    const { author, papy, list } = await surpriseScene(client)
    const id = await makeSurprise(list, papy)
    const { config } = db.getRawConnection('sqlite')!.connection!
    const originalDebug = config.debug
    const statements: string[] = []
    const capture = ({ sql }: { sql: string }) => void statements.push(sql)
    const reads = async (cookies: Record<string, string>, query = '') => {
      statements.length = 0
      const answer = await visit(client, cookies, `/surprises/${id}${query}`)
      return [answer.status(), statements.some((sql) => sql.includes('surprises'))]
    }
    config.debug = true
    const unsubscribe = emitter.on('db:query', capture)
    try {
      assert.deepEqual(await reads(author.cookies), [200, true])
      assert.deepEqual(await reads(author.cookies, '?view=neutral'), [404, false])
      const browser = await enterNeutralView(client, author.cookies, `/lists/${list}`)
      assert.deepEqual(await reads(browser), [404, false])
    } finally {
      unsubscribe()
      config.debug = originalDebug
    }
  })

  test('SUR-2 a reader who loses the List while its Surprise is being read gets the 404 of an unknown one', async ({
    assert,
    client,
  }) => {
    const { member, group, list } = await surpriseScene(client)
    const id = await makeSurprise(list, paul.id)
    const original = SecrecyService.surprise
    const reading = mock.method(
      SecrecyService,
      'surprise',
      async (...args: Parameters<typeof original>) => {
        const found = await original.apply(SecrecyService, args)
        // By the client of the page: its transaction holds the only connection.
        const [trx] = args
        await trx.from('group_people').where({ group_id: group, person_id: zoe.id }).delete()
        return found
      }
    )
    const open = (surprise: string) => visit(client, member.cookies, `/surprises/${surprise}`)
    try {
      const opened = await open(id)
      const found = await reading.mock.calls[0].result
      assert.equal(found?.surprise.id, id)
      const missing = await open(unknown)
      opened.assertStatus(404)
      assert.equal(opened.text().replaceAll(id, 'ID'), missing.text().replaceAll(unknown, 'ID'))
    } finally {
      reading.mock.restore()
    }
  })

  test('A browser in the neutral view opens, changes and gives no Surprise, nor its picture', async ({
    assert,
    client,
  }) => {
    const { owner, author, member, group, papy, list } = await surpriseScene(client)
    const picture = await makeImage(papy)
    const [shown, kept] = [await makeImage(papy), await makeImage(papy)]
    await makeWish(list, 'Théière', { image_id: picture })
    const id = await makeSurprise(list, papy, 'CANARY-Kaléidoscope', { image_id: shown })
    const gift = await makeReservation(paul.id, id, {}, { imageId: kept })
    const free = await makeSurprise(list, paul.id, 'Boussole')
    // The Recipient never enters by their own List, only by someone else's.
    const elsewhere = await makeList(zoe.id, [group])
    const enter = ({ cookies }: Member, through = list) =>
      enterNeutralView(client, cookies, `/lists/${through}`)
    for (const image of [shown, kept])
      assert.equal(await imageStatus(client, author.cookies, image), 200)
    const [browser, other] = [await enter(author), await enter(member)]
    const recipient = await enter(owner, elsewhere)

    for (const query of ['', '?page=2', '?view=neutral']) {
      const [opened, missing] = [
        await visit(client, browser, `/surprises/${id}${query}`),
        await visit(client, browser, `/surprises/${unknown}${query}`),
      ]
      assert.equal(opened.status(), 404)
      assert.equal(opened.text().replaceAll(id, 'ID'), missing.text().replaceAll(unknown, 'ID'))
    }
    // The address of a picture kept by the browser shows it no more than the page.
    for (const image of [shown, kept]) assert.equal(await imageStatus(client, browser, image), 404)
    assert.equal(await imageStatus(client, browser, picture), 200)

    const rows = () =>
      Promise.all(['surprises', 'reservations'].map((table) => db.from(table).orderBy('id')))
    const before = await rows()
    const send = managerApi(client, browser)
    // The session decides: a browser that lost its copy of the cookie is refused all the same.
    const lost = managerApi(client, author.cookies)
    for (const answer of [
      await lost('post', `/lists/${list}/surprises`, { title: 'Longue-vue' }),
      await lost('put', `/surprises/${id}`, surpriseForm()),
      await lost('post', `/surprises/${free}/reservation`),
      await lost('delete', `/surprises/${id}`),
      await send('post', `/lists/${list}/surprises`, { title: 'Longue-vue' }),
      await send('post', `/lists/${list}/surprises`, {}),
      await send('put', `/surprises/${id}`, surpriseForm()),
      await send('put', `/surprises/${free}`, {}),
      await send('post', `/surprises/${id}/reservation`),
      await send('post', `/surprises/${free}/reservation`, { giverId: 12 }),
      await send('put', `/reservations/${gift}`, { status: 'bought' }),
      await send('delete', `/reservations/${gift}`),
      await send('delete', `/surprises/${free}`),
      // Refused alike to who may not change it: nothing tells whose it is.
      await managerApi(client, other)('delete', `/surprises/${free}`),
    ]) {
      answer.assertStatus(409)
      answer.assertBody({
        message: 'La vue neutre est activée dans ce navigateur : rien n’a changé.',
      })
    }
    assert.deepEqual(await rows(), before)

    // A List is no Secret: its Recipient, and whoever acts in their name, get the 404 of an unknown one.
    const asOwner = managerApi(client, recipient)
    await appoint(paul.id, lea.id)
    const missing = await send('post', `/lists/${unknown}/surprises`, { title: 'A' })
    missing.assertStatus(404)
    for (const answer of [
      await asOwner('post', `/lists/${list}/surprises`, { title: 'A' }),
      await send('post', `/lists/${list}/surprises`, { title: 'A', authorId: lea.id }),
    ]) {
      answer.assertStatus(404)
      assert.equal(answer.text(), missing.text())
    }
    assert.deepEqual(await rows(), before)
  })

  test(
    'LST-9 in the neutral view, every action on a Surprise or a Reservation answers alike, known or not: {$self}'
  )
    .with(['its author', 'the Recipient', 'the Manager of the Recipient', 'who sees nothing of it'])
    .run(async ({ assert, client }, who) => {
      const { boss, owner, author, group, papy, list } = await surpriseScene(client)
      const surprise = await makeSurprise(list, papy)
      const gift = await makeReservation(paul.id, surprise)
      const free = await makeSurprise(list, papy, 'Loupe')
      const gone = await makeSurprise(list, papy, 'Boussole')
      const trace = await makeReservation(paul.id, gone)
      const removed = await author.send('delete', `/surprises/${gone}`)
      removed.assertStatus(200)
      // Entered by the List of someone else, in a Group which the Admin shares too.
      const elsewhere = await makeList(zoe.id, [group, await makeGroup('Cimes', admin.id, zoe.id)])
      // Naming Léa as the giver is then acting in her name.
      if (who === 'the Manager of the Recipient') await appoint(paul.id, lea.id)
      const { cookies } =
        who === 'the Recipient' ? owner : who === 'who sees nothing of it' ? boss : author
      const send = managerApi(
        client,
        await enterNeutralView(client, cookies, `/lists/${elsewhere}`)
      )
      const rows = () =>
        Promise.all(['surprises', 'reservations'].map((table) => db.from(table).orderBy('id')))
      const before = await rows()
      const { config } = db.getRawConnection('sqlite')!.connection!
      const originalDebug = config.debug
      const statements: string[] = []
      config.debug = true
      const unsubscribe = emitter.on('db:query', ({ sql }: { sql: string }) => {
        statements.push(sql)
      })
      const answers = []
      try {
        for (const id of [surprise, free, gone, gift, trace, unknown, 'malformed'])
          for (const body of [{}, surpriseForm(), { giverId: lea.id }, { status: 'x' }]) {
            answers.push(await send('put', `/surprises/${id}`, body))
            answers.push(await send('delete', `/surprises/${id}`, body))
            answers.push(await send('post', `/surprises/${id}/reservation`, body))
            answers.push(await send('put', `/reservations/${id}`, body))
            answers.push(await send('delete', `/reservations/${id}`, body))
          }
      } finally {
        unsubscribe()
        config.debug = originalDebug
      }
      const [first] = answers
      first.assertStatus(409)
      first.assertBody({
        message: 'La vue neutre est activée dans ce navigateur : rien n’a changé.',
      })
      for (const answer of answers) assert.deepEqual(comparable(answer), comparable(first))
      assert.isNotEmpty(statements)
      assert.isEmpty(statements.filter((sql) => /surprises|reservations/.test(sql)))
      assert.deepEqual(await rows(), before)
    })

  test('Proposing, changing, reserving and removing a Surprise touch neither the List nor its Wishes', async ({
    assert,
    client,
  }) => {
    const { author, member, group, papy, list } = await surpriseScene(client)
    await makeWish(list, 'Théière')
    const other = await makeList(lea.id, [group], { name: 'Autre' })
    const past = '2026-01-01T00:00:00.000Z'
    for (const table of ['lists', 'wishes']) await db.from(table).update({ updated_at: past })
    const rows = () =>
      Promise.all(['lists', 'wishes', 'list_groups', 'people'].map((table) => db.from(table)))
    const before = await rows()
    const home = await visit(client, member.cookies, '/')
    const sent = await propose(author, other, { title: 'A', authorId: papy, giving: true })
    sent.assertStatus(201)
    const { id } = await db.from('surprises').firstOrFail()
    const changed = await author.send('put', `/surprises/${id}`, surpriseForm())
    changed.assertStatus(200)
    assert.deepEqual(await rows(), before)
    const after = await visit(client, member.cookies, '/')
    assert.deepEqual(after.body().props.groups, home.body().props.groups)
    const removed = await author.send('delete', `/surprises/${id}`)
    removed.assertStatus(200)
    assert.deepEqual(await rows(), before)
  })

  test('the service itself gives the Surprises of a List only to a member who sees it', async ({
    assert,
    client,
  }) => {
    const { papy, list } = await surpriseScene(client)
    const id = await makeSurprise(list, paul.id)
    const readers: Array<[string, boolean]> = [
      [lea.id, false],
      [admin.id, false],
      [paul.id, true],
      [zoe.id, true],
      [papy, true],
    ]
    for (const [person, sees] of readers) {
      const viewer = personViewer(person)
      assert.equal((await SecrecyService.surprises(db.connection(), viewer, list)) !== null, sees)
      assert.equal((await SecrecyService.surprise(db.connection(), viewer, id)) !== null, sees)
    }
  })

  test('A Surprise sent again is proposed once, with one Reservation: {how}')
    .with([{ how: 'one after the other' as const }, { how: 'at the same time' as const }])
    .run(async ({ assert, client }, { how }) => {
      const { owner, author, list } = await surpriseScene(client)
      const form = { title: 'Kaléidoscope', giving: true, sendId: randomUUID() }
      const wrong = await propose(author, list, { ...form, authorId: zoe.id })
      wrong.assertStatus(422)
      assert.lengthOf(await everySurprise(), 0)
      // A refusal leaves nothing behind: the corrected form is accepted.
      const save = () => propose(author, list, form).then((answer) => answer)
      const answers =
        how === 'at the same time'
          ? await Promise.all([save(), save(), save()])
          : [await save(), await save()]
      for (const answer of answers) {
        answer.assertStatus(201)
        assert.deepEqual(answer.body(), { message: 'Surprise proposée.' })
      }
      assert.lengthOf(await everySurprise(), 1)
      assert.lengthOf(await db.from('reservations'), 1)
      const recipient = await propose(owner, list, form)
      const unknownList = await propose(owner, unknown, form)
      recipient.assertStatus(404)
      assert.deepEqual(comparable(recipient), comparable(unknownList))
    })

  test('A Surprise sent again once a right is lost is refused like a new one: {lost}')
    .with([
      { lost: 'the Person named left the Group' as const },
      { lost: 'the Person named has another Manager' as const },
      { lost: 'the List is hidden' as const },
    ])
    .run(async ({ assert, client }, { lost }) => {
      const { author, group, papy, list } = await surpriseScene(client)
      const form = { title: 'Kaléidoscope', authorId: papy, giving: true, sendId: randomUUID() }
      const accepted = await propose(author, list, form)
      accepted.assertStatus(201)
      if (lost === 'the Person named left the Group') await leaveGroup(papy, group)
      else await db.from('managers').where('managed_person_id', papy).delete()
      if (lost === 'the List is hidden') await leaveGroup(paul.id, group)
      const again = await propose(author, list, form)
      const fresh = await propose(author, list, { ...form, sendId: randomUUID() })
      again.assertStatus(lost === 'the List is hidden' ? 404 : 422)
      assert.deepEqual(comparable(again), comparable(fresh))
      assert.lengthOf(await everySurprise(), 1)
    })
})
