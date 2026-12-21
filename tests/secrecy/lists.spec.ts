import { randomUUIDv7 } from 'node:crypto'
import { mock } from 'node:test'
import { test } from '@japa/runner'
import limiter from '@adonisjs/limiter/services/main'
import db from '@adonisjs/lucid/services/db'
import { makeGroup, makeList, makePerson } from '#tests/helpers/lists'
import { adminPerson, memberPerson, managerApi, managerSession } from '#tests/helpers/managers'
import { observeTwoWorlds } from './two_worlds.js'

test('Hidden Lists change neither the home nor any List route for a member')
  .with([adminPerson, memberPerson])
  .run(async ({ assert, client }, reader) => {
    await limiter.clear()
    const cookies = await managerSession(client, reader)
    const send = managerApi(client, cookies)
    const recipient = await makePerson('Rosétoile')
    const shared = await makeGroup('Rives', reader.id, recipient)
    const elsewhere = await makeGroup('Ailleurs', recipient)
    const visible = await makeList(recipient, [shared], { name: 'Visible' })
    const own = randomUUIDv7()
    const hidden = {
      draft: randomUUIDv7(),
      archived: randomUUIDv7(),
      elsewhere: randomUUIDv7(),
    }
    mock.timers.enable({ apis: ['Date'], now: new Date() })
    try {
      const worlds = await observeTwoWorlds(
        async (world) => {
          await makeList(reader.id, [shared], { id: own, name: 'À moi' })
          if (world === 'B') {
            await makeList(recipient, [], { id: hidden.draft, name: 'CANARY-DRAFT' })
            await makeList(recipient, [shared], {
              id: hidden.archived,
              name: 'CANARY-ARCHIVED',
              archived: true,
            })
            await makeList(recipient, [elsewhere], {
              id: hidden.elsewhere,
              name: 'CANARY-ELSEWHERE',
              occasionOn: '2027-01-01',
            })
          }
          return async () => {
            await db.from('lists').whereNot('id', visible).delete()
          }
        },
        async () => {
          const observations: Array<{
            status: number
            headers: Record<string, string>
            body: string
          }> = []
          const inspect = (
            response: Awaited<ReturnType<typeof send>>,
            status: number,
            createdId = ''
          ) => {
            response.assertStatus(status)
            response.assertHeader('cache-control', 'private, no-store')
            assert.notInclude(response.text(), 'CANARY-')
            const body = createdId
              ? response.text().replaceAll(createdId, 'created-list')
              : response.text()
            observations.push({ status, headers: response.headers(), body })
          }
          const change = { name: 'Changée', occasionOn: null, groupIds: [shared] }
          for (const page of ['/', '/my-lists', `/lists/${visible}`, `/lists/${own}`])
            inspect(await client.get(page).cookies(cookies).accept('html'), 200)
          for (const id of Object.values(hidden)) {
            inspect(await client.get(`/lists/${id}`).cookies(cookies).accept('html'), 404)
            inspect(await send('put', `/lists/${id}`, change), 404)
            inspect(await send('delete', `/lists/${id}`), 404)
          }
          inspect(await send('put', `/lists/${visible}`, change), 403)
          inspect(await send('delete', `/lists/${visible}`), 403)
          inspect(await send('put', `/lists/${own}`, change), 200)
          inspect(await send('delete', `/lists/${own}`), 200)
          inspect(await send('post', '/lists', { ...change, personId: recipient }), 404)
          const created = await send('post', '/lists', { ...change, personId: reader.id })
          const createdId = created.body().href.split('/').at(-1)
          inspect(created, 201, createdId)
          inspect(await client.get('/').cookies(cookies).accept('html'), 200)
          inspect(await client.get('/my-lists').cookies(cookies).accept('html'), 200, createdId)
          return observations
        }
      )
      assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
    } finally {
      mock.timers.reset()
      await db.from('groups').whereIn('id', [shared, elsewhere]).delete()
      await db.from('people').where('id', recipient).delete()
    }
  })
