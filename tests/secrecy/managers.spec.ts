import { randomUUIDv7 } from 'node:crypto'
import { mock } from 'node:test'
import { test } from '@japa/runner'
import limiter from '@adonisjs/limiter/services/main'
import db from '@adonisjs/lucid/services/db'
import {
  adminPerson,
  memberPerson,
  managerApi,
  managerGroup,
  managerRows,
  managerSession,
} from '#tests/helpers/managers'
import { makeList } from '#tests/helpers/lists'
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
