import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import HttpExceptionHandler from '#exceptions/handler'
import { demoPeople } from '#services/demo_account'
import { managerApi, managerSession } from '#tests/helpers/managers'
import { appoint, joinGroup, makeGroup, makeList } from '#tests/helpers/lists'
import {
  imageStatus,
  makeImage,
  makeVariants,
  makeWish,
  uploadImage,
  variantForm,
  wishForm,
} from '#tests/helpers/wishes'
import { comparable, makeSurprise } from '#tests/helpers/surprises'
import { clearPeople, makeReservation, onlyReservation } from '#tests/helpers/reservations'

const [admin, lea, paul, zoe] = demoPeople
const unknown = '019b3f42-8500-7010-8000-00000000dead'

async function signIn(client: ApiClient, person: (typeof demoPeople)[number]) {
  const cookies = await managerSession(client, person)
  return { cookies, send: managerApi(client, cookies) }
}

async function scene(
  client: ApiClient,
  columns: () => Promise<Record<string, unknown>> = async () => ({})
) {
  const owner = await signIn(client, lea)
  const giver = await signIn(client, paul)
  const boss = await signIn(client, admin)
  const group = await makeGroup('Rives', lea.id, paul.id)
  const list = await makeList(lea.id, [group])
  const wish = await makeWish(list, 'Théière', await columns())
  return { owner, giver, boss, group, list, wish }
}

test.group('Withdrawals', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('Every deletion answers alike, reserved or not, and the giver keeps the withdrawn copy')
    .with([
      'Wish',
      'Wish by a Manager',
      'List',
      'archived List',
      'List by a Manager',
      'Recipient without an Account',
      'Recipient',
    ])
    .run(async ({ assert, client }, deletion) => {
      const answers = []
      for (const status of [null, 'reserved', 'bought']) {
        await clearPeople()
        const { owner, giver, boss, list, wish } = await scene(client)
        if (deletion.endsWith('Manager')) await appoint(admin.id, lea.id)
        if (deletion === 'archived List')
          await db.from('lists').update({ archived_at: new Date().toISOString() })
        if (deletion === 'Recipient without an Account')
          await db.from('accounts').where('person_id', lea.id).delete()
        const id = status && (await makeReservation(paul.id, wish, { status }))
        const actor = deletion.endsWith('Manager') ? boss : owner
        const answer = deletion.startsWith('Wish')
          ? await actor.send('delete', `/wishes/${wish}`)
          : deletion.startsWith('Recipient')
            ? await boss.send('delete', `/admin/people/${lea.id}`, { name: lea.name })
            : await actor.send('delete', `/lists/${list}`)
        answer.assertStatus(200)
        answers.push(answer.text().replaceAll(list, 'LIST'))
        assert.lengthOf(await db.from('wishes'), 0)
        if (!id) continue
        const kept = await onlyReservation()
        assert.containSubset(kept, { id, status, wish_id: null, giver_person_id: paul.id })
        assert.isNotNull(kept.withdrawn_at)
        assert.equal(kept.snapshot.title, 'Théière')
        assert.equal(kept.recipient_person_id, deletion.startsWith('Recipient') ? null : lea.id)
        const bought = await giver.send('put', `/reservations/${id}`, { status: 'bought' })
        bought.assertStatus(200)
        if (!deletion.startsWith('Recipient')) {
          const refused = await owner.send('delete', `/reservations/${id}`)
          refused.assertStatus(404)
        }
        const released = await giver.send('delete', `/reservations/${id}`)
        released.assertStatus(200)
      }
      assert.lengthOf(new Set(answers), 1)
    })

  test('RSV-7 a trace answers like an unknown one to all but its giver and their Managers: {gift}')
    .with([
      { gift: 'Wish', withdrawn: 'wishes' },
      { gift: 'Wish of a deleted List', withdrawn: 'lists' },
      { gift: 'Surprise', withdrawn: 'surprises' },
      { gift: 'Surprise of a deleted List', withdrawn: 'lists' },
    ])
    .run(async ({ assert, client }, { gift, withdrawn }) => {
      const { owner, giver, boss, group: rives, list, wish } = await scene(client)
      // An Admin and a Manager of the Recipient, who both see the List.
      await joinGroup(admin.id, rives)
      const manager = await signIn(client, zoe)
      await appoint(zoe.id, lea.id)
      const surprise = await makeSurprise(list, admin.id)
      const id = await makeReservation(paul.id, gift.startsWith('Wish') ? wish : surprise)
      const ids: Record<string, string> = { wishes: wish, lists: list, surprises: surprise }
      const remover = withdrawn === 'surprises' ? boss : owner
      const removed = await remover.send('delete', `/${withdrawn}/${ids[withdrawn]}`)
      removed.assertStatus(200)
      const before = await onlyReservation()
      assert.isNotNull(before.withdrawn_at)
      for (const { send } of [boss, manager, owner])
        for (const [method, body] of [
          ['put', { status: 'bought' }],
          ['put', { status: 'x' }],
          ['delete', {}],
        ] as const) {
          const refused = await send(method, `/reservations/${id}`, body)
          const missing = await send(method, `/reservations/${unknown}`, body)
          refused.assertStatus(404)
          assert.deepEqual(comparable(refused), comparable(missing))
        }
      assert.deepEqual(await onlyReservation(), before)
      await appoint(zoe.id, paul.id)
      const bought = await manager.send('put', `/reservations/${id}`, { status: 'bought' })
      bought.assertStatus(200)
      const released = await giver.send('delete', `/reservations/${id}`)
      released.assertStatus(200)
    })

  test('Losing the Group, the sharing or the giver leaves the Wish and answers alike')
    .with(['Group', 'membership', 'sharing', 'giver'])
    .run(async ({ assert, client }, change) => {
      const answers = []
      for (const status of [null, 'reserved', 'bought']) {
        await clearPeople()
        const { owner, boss, group: rives, list, wish } = await scene(client)
        if (status) await makeReservation(paul.id, wish, { status })
        const answer =
          change === 'Group'
            ? await boss.send('delete', `/admin/groups/${rives}`)
            : change === 'membership'
              ? await boss.send('delete', `/admin/groups/${rives}/people/${paul.id}`)
              : change === 'sharing'
                ? await owner.send('put', `/lists/${list}`, {
                    name: 'Noël',
                    occasionOn: null,
                    groupIds: [],
                  })
                : await boss.send('delete', `/admin/people/${paul.id}`, { name: paul.name })
        answer.assertStatus(200)
        answers.push(answer.text())
        assert.lengthOf(await db.from('wishes'), 1)
        const kept = await db.from('reservations')
        assert.lengthOf(kept, status && change !== 'giver' ? 1 : 0)
        for (const row of kept) assert.containSubset(row, { wish_id: wish, withdrawn_at: null })
      }
      assert.lengthOf(new Set(answers), 1)
    })

  test('Taking away a reserved Variant answers as for a free one and keeps its copy', async ({
    assert,
    client,
  }) => {
    const { owner, giver, list } = await scene(client)
    const answers = []
    for (const reserved of [false, true]) {
      const wish = await makeWish(list, 'Écharpe')
      const [red, blue] = await makeVariants(wish, ['Rouge', 'Bleue'])
      if (reserved) await giver.send('post', `/wishes/${wish}/reservation`, { variantId: red })
      const variants = [variantForm('Bleue', { id: blue }), variantForm('Verte')]
      const saved = await owner.send('put', `/wishes/${wish}`, wishForm({ variants }))
      saved.assertStatus(200)
      answers.push(saved.text())
    }
    assert.equal(answers[0], answers[1])
    const kept = await onlyReservation()
    assert.isNull(kept.variant_id)
    assert.equal(kept.snapshot.variant.name, 'Rouge')
  })

  test('A Reservation sent while the Recipient removes or unshares the Wish never gets in the way')
    .with(['removal', 'sharing', 'Variants'])
    .run(async ({ assert, client }, change) => {
      const { owner, giver, group: rives } = await scene(client)
      for (let round = 0; round < 4; round++) {
        const list = await makeList(lea.id, [rives])
        const wish = await makeWish(list, 'Course')
        const [variantId] =
          change === 'Variants' ? await makeVariants(wish, ['Rouge', 'Bleue']) : [null]
        const reserve = () => giver.send('post', `/wishes/${wish}/reservation`, { variantId })
        const act = () =>
          change === 'removal'
            ? owner.send('delete', `/wishes/${wish}`)
            : change === 'sharing'
              ? owner.send('put', `/lists/${list}`, { name: 'A', occasionOn: null, groupIds: [] })
              : owner.send('put', `/wishes/${wish}`, wishForm())
        const requests = round % 2 ? [act(), reserve()] : [reserve(), act()]
        const answers = await Promise.all(requests)
        const [reserved, acted] = round % 2 ? answers.toReversed() : answers
        acted.assertStatus(200)
        assert.include([201, change === 'Variants' ? 422 : 404], reserved.status())
      }
    })

  test(
    'WSH-10 the image of a removed or changed Wish is lost to the Recipient who sent it, reserved or not, and kept by the giver'
  )
    .with(['removed', 'replaced', 'cleared', 'Variant', 'List'])
    .run(async ({ assert, client }, change) => {
      const refusals = []
      for (const reserved of [false, true]) {
        await clearPeople()
        const { owner, giver, boss, group: rives, list, wish } = await scene(client)
        const member = await signIn(client, zoe)
        await db.table('group_people').insert({ group_id: rives, person_id: zoe.id })
        const imageId = await uploadImage(client, owner.cookies)
        const onVariant = change === 'Variant'
        const form = onVariant
          ? { variants: [variantForm('Rouge', { imageId }), variantForm('Bleue')] }
          : { imageId }
        const sent = await owner.send('put', `/wishes/${wish}`, wishForm(form))
        sent.assertStatus(200)
        const red = await db.from('wish_variants').where('name', 'Rouge').first()
        const variantId = onVariant ? red.id : null
        if (reserved) {
          const given = await giver.send('post', `/wishes/${wish}/reservation`, { variantId })
          given.assertStatus(201)
        }
        const next = change === 'replaced' ? await uploadImage(client, owner.cookies) : null
        const done =
          change === 'removed'
            ? await owner.send('delete', `/wishes/${wish}`)
            : change === 'List'
              ? await owner.send('delete', `/lists/${list}`)
              : await owner.send('put', `/wishes/${wish}`, wishForm({ imageId: next }))
        done.assertStatus(200)
        for (const size of [400, 1200]) {
          assert.equal(
            await imageStatus(client, giver.cookies, imageId, size),
            reserved ? 200 : 404
          )
          for (const { cookies } of [owner, member, boss])
            assert.equal(await imageStatus(client, cookies, imageId, size), 404)
        }
        const refusal = await client
          .get(`/images/${imageId}/400`)
          .cookies(owner.cookies)
          .accept('json')
        refusals.push(refusal.text())
      }
      assert.equal(refusals[0], refusals[1])
    })

  test('A Recipient who manages the giver does not read the kept image', async ({
    assert,
    client,
  }) => {
    let imageId = ''
    const { owner, giver, wish } = await scene(client, async () => {
      imageId = await makeImage(lea.id)
      return { image_id: imageId }
    })
    await appoint(lea.id, paul.id)
    await giver.send('post', `/wishes/${wish}/reservation`)
    await owner.send('delete', `/wishes/${wish}`)
    assert.equal(await imageStatus(client, owner.cookies, imageId), 404)
    assert.equal(await imageStatus(client, giver.cookies, imageId), 200)
  })

  test('A database error is logged without the values of its query', async ({ assert, client }) => {
    const { wish } = await scene(client)
    const logged: unknown[] = []
    const ctx = {
      request: { url: () => `/wishes/${wish}/reservation` },
      route: { name: 'wish_reservations.store' },
      logger: { error: (...values: unknown[]) => logged.push(values) },
    } as unknown as HttpContext
    const error = await makeReservation(lea.id, wish, {}, { note: 'CANARY-note' }).catch(
      (reason) => reason
    )
    assert.include(error.message, 'CANARY-note')
    await new HttpExceptionHandler().report(error, ctx)
    assert.lengthOf(logged, 1)
    assert.notInclude(JSON.stringify(logged), 'CANARY')
    assert.include(JSON.stringify(logged), 'SQLITE_CONSTRAINT')
  })
})
