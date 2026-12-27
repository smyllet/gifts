import { randomUUIDv7 } from 'node:crypto'
import { mock } from 'node:test'
import { test } from '@japa/runner'
import limiter from '@adonisjs/limiter/services/main'
import db from '@adonisjs/lucid/services/db'
import { demoPeople } from '#services/demo_account'
import {
  adminPerson,
  memberPerson,
  managerApi,
  managerGroup,
  managerRows,
  managerSession,
} from '#tests/helpers/managers'
import { makeList, visit } from '#tests/helpers/lists'
import { makeReservation } from '#tests/helpers/reservations'
import { makeWish } from '#tests/helpers/wishes'
import { observer, observeTwoWorlds } from './two_worlds.js'

test('Manager writes and subsequent protected pages expose only relationship data', async ({
  assert,
  client,
}) => {
  await limiter.clear()
  const adminCookies = await managerSession(client)
  const memberCookies = await managerSession(client, memberPerson)
  const admin = managerApi(client, adminCookies)
  const member = managerApi(client, memberCookies)
  const groupId = await managerGroup(adminPerson.id, memberPerson.id)
  const listIds = [randomUUIDv7(), randomUUIDv7()]
  const wishIds = [randomUUIDv7(), randomUUIDv7()]
  const personPage = `/admin/people/${memberPerson.id}`
  const groupPage = `/admin/groups/${groupId}`
  mock.timers.enable({ apis: ['Date'], now: new Date() })
  try {
    const worlds = await observeTwoWorlds(
      async (world) => {
        // Each of the two gives to the other, so that both read pages about their own secrets.
        const witnesses = { title: 'CANARY-TITLE', variant: { name: 'CANARY-VARIANT' } }
        for (const [index, [recipient, giver]] of [
          [memberPerson, adminPerson],
          [adminPerson, memberPerson],
        ].entries()) {
          await makeList(recipient.id, [groupId], { id: listIds[index] })
          const wishId = await makeWish(listIds[index], 'Théière', { id: wishIds[index] })
          const status = index ? 'bought' : 'reserved'
          if (world === 'B') await makeReservation(giver.id, wishId, { status }, witnesses)
        }
        return async () => {
          await db.from('reservations').delete()
          await db.from('lists').whereIn('id', listIds).delete()
          await managerRows(memberPerson.id).delete()
          // The writes under test tell the new Manager: the next world starts without it.
          await db.from('notifications').delete()
        }
      },
      async () => {
        const { observations, inspect } = observer(assert)
        for (const [write, method, path, body, exists] of [
          [admin, 'post', `${personPage}/managers`, { personIds: [adminPerson.id] }, true],
          [admin, 'delete', `${personPage}/managers/${adminPerson.id}`, {}, false],
          [member, 'post', '/me/managers', { personIds: [adminPerson.id] }, true],
          [member, 'delete', `/me/managers/${adminPerson.id}`, {}, false],
          [member, 'post', '/me/managers', { personIds: [adminPerson.id] }, true],
          [admin, 'delete', `/me/managed/${memberPerson.id}`, {}, false],
        ] as const) {
          inspect(await write(method, path, body), 200)
          const rows = await managerRows(memberPerson.id)
          assert.lengthOf(rows, Number(exists))
          for (const page of [
            '/',
            '/me',
            '/my-lists',
            `/lists/${listIds[1]}`,
            '/admin/people',
            '/admin/groups',
            personPage,
            groupPage,
          ]) {
            inspect(await client.get(page).cookies(adminCookies).accept('html'), 200)
          }
          for (const page of ['/', '/me', '/my-lists', `/lists/${listIds[0]}`]) {
            inspect(await client.get(page).cookies(memberCookies).accept('html'), 200)
          }
        }
        return observations
      }
    )
    assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
  } finally {
    mock.timers.reset()
    await db.from('groups').where('id', groupId).delete()
  }
})

// Whoever reads chooses from their page « Moi », and an Admin from the page of a Person.
test('MGR-10 the People offered and the texts are the same, whether {who} or not')
  .with([
    { who: 'they gave to the reader', reader: 1, giver: 2 },
    { who: 'the reader gave to them', reader: 2, giver: 2 },
    { who: 'they gave to a reader who is an Admin', reader: 0, giver: 2 },
    { who: 'a reader who is an Admin gave to them', reader: 0, giver: 0 },
  ])
  .run(async ({ assert, client }, { reader, giver }) => {
    await limiter.clear()
    const me = demoPeople[reader]!
    const other = demoPeople[reader === 2 ? 1 : 2]!
    const from = giver === reader ? me : other
    const to = from === me ? other : me
    const cookies = await managerSession(client, me)
    await managerSession(client, other)
    const send = managerApi(client, cookies)
    const groupId = await managerGroup(me.id, other.id)
    const [listId, wishId, second] = [randomUUIDv7(), randomUUIDv7(), randomUUIDv7()]
    const admin = reader === 0
    mock.timers.enable({ apis: ['Date'], now: new Date() })
    try {
      const worlds = await observeTwoWorlds(
        async (world) => {
          await makeList(to.id, [groupId], { id: listId })
          await makeWish(listId, 'Théière', { id: wishId })
          await makeWish(listId, 'Bouilloire', { id: second })
          if (world === 'B') {
            await makeReservation(from.id, wishId, {}, { title: 'CANARY-TITLE' })
            await makeReservation(from.id, second, { status: 'bought' }, { title: 'CANARY-TITLE' })
          }
          return async () => {
            await db.from('reservations').delete()
            await db.from('lists').where('id', listId).delete()
            await managerRows(me.id).delete()
            await managerRows(other.id).delete()
          }
        },
        async () => {
          const { observations, inspect } = observer(assert)
          const pages = [
            '/me',
            ...(admin ? [me, other].map(({ id }) => `/admin/people/${id}`) : []),
          ]
          const read = async () => {
            const answers = []
            for (const page of pages) {
              inspect(await client.get(page).cookies(cookies).accept('html'), 200)
              const answer = await visit(client, cookies, page)
              inspect(answer, 200)
              answers.push(answer.body().props)
            }
            return answers
          }
          const [before] = await read()
          const offered = before.managerChoices.map(({ id }: { id: string }) => id)
          assert.deepEqual(offered, [other.id])
          assert.include(before.managerLabels.add_help, 'Un Manager peut modifier tes listes')
          inspect(await send('post', '/me/managers', { personIds: [other.id] }), 200)
          const [appointed] = await read()
          assert.lengthOf(appointed.managers, 1)
          assert.isEmpty(appointed.managerChoices)
          inspect(await send('delete', `/me/managers/${other.id}`), 200)
          if (admin) {
            const path = `/admin/people/${other.id}/managers`
            inspect(await send('post', path, { personIds: [me.id] }), 200)
            await read()
            inspect(await send('delete', `${path}/${me.id}`), 200)
          }
          await read()
          return observations
        }
      )
      assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
    } finally {
      mock.timers.reset()
      await db.from('groups').where('id', groupId).delete()
    }
  })
