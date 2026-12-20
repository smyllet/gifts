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
import { observeTwoWorlds } from './two_worlds.js'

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
  const personPage = `/admin/people/${memberPerson.id}`
  const groupPage = `/admin/groups/${groupId}`
  mock.timers.enable({ apis: ['Date'], now: new Date() })
  try {
    const worlds = await observeTwoWorlds(
      async () => {
        // There are no persisted gift Secrets until the Lists and Reservations lots.
        return async () => {
          await managerRows(memberPerson.id).delete()
        }
      },
      async () => {
        const observations: Array<{
          status: number
          headers: Record<string, string>
          body: string
        }> = []
        const inspect = (response: Awaited<ReturnType<typeof admin>>, status: number) => {
          response.assertStatus(status)
          response.assertHeader('cache-control', 'private, no-store')
          assert.notInclude(response.text(), 'CANARY-')
          observations.push({ status, headers: response.headers(), body: response.text() })
        }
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
            '/admin/people',
            '/admin/groups',
            personPage,
            groupPage,
          ]) {
            inspect(await client.get(page).cookies(adminCookies).accept('html'), 200)
          }
          for (const page of ['/', '/me']) {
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
