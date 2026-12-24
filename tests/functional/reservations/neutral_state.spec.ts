import { mock } from 'node:test'
import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import limiter from '@adonisjs/limiter/services/main'
import { demoPeople } from '#services/demo_account'
import { cookieJar } from '#tests/helpers/browser'
import { managerSession } from '#tests/helpers/managers'
import { makeGroup, makeList, makePerson } from '#tests/helpers/lists'
import { makeWish } from '#tests/helpers/wishes'
import { clearPeople, makeReservation } from '#tests/helpers/reservations'

const [admin, lea, , zoe] = demoPeople
const day = 24 * 60 * 60 * 1000

/** Zoé reads the List of Léa, where Papy gives. */
async function scene(client: ApiClient) {
  await managerSession(client, admin)
  await managerSession(client, lea)
  const browser = cookieJar(client, await managerSession(client, zoe))
  const group = await makeGroup('Rives', lea.id, zoe.id)
  const papy = await makePerson('Papy', [group])
  const list = await makeList(lea.id, [group])
  const wish = await makeWish(list, 'Théière')
  await makeReservation(papy, wish)
  return { browser, list: `/lists/${list}`, wish: `/wishes/${wish}` }
}

const copies = (cookies: Record<string, string>) =>
  Object.keys(cookies).filter((name) => name.startsWith('gifts-neutral-view'))

test.group('The neutral view of a session', (group) => {
  group.each.setup(async () => {
    await clearPeople()
    await limiter.clear()
    return async () => {
      mock.timers.reset()
      await clearPeople()
    }
  })

  test('LST-9 the neutral view lasts as long as the session, however long no List is read', async ({
    assert,
    client,
  }) => {
    mock.timers.enable({ apis: ['Date'], now: new Date() })
    const { browser, list, wish } = await scene(client)
    const ordinary = await browser.open(list)
    assert.include(ordinary.page.text(), 'Papy')
    await browser.open(`${list}?view=neutral`)
    for (let month = 0; month < 14; month++) {
      mock.timers.tick(30 * day)
      const { path, page } = await browser.open('/me')
      page.assertStatus(200)
      assert.equal(path, '/me')
    }
    for (const address of [list, wish]) {
      const { path, page } = await browser.open(address)
      page.assertStatus(200)
      assert.equal(path, `${address}?view=neutral`)
      assert.notInclude(page.text(), 'Papy')
    }
  })

  test('LST-9 a neutral answer received after « Quitter » does not bring the neutral view back', async ({
    assert,
    client,
  }) => {
    const { browser, list } = await scene(client)
    await browser.open(`${list}?view=neutral`)
    const late = await browser.ask('get', `${list}?view=neutral`)
    late.assertStatus(200)
    const left = await browser.send('delete', '/neutral-view', { page: list })
    left.assertStatus(303)
    browser.receive(late)
    const { path, page } = await browser.open(list)
    assert.equal(path, list)
    assert.include(page.text(), 'Papy')
    assert.isEmpty(copies(browser.cookies()))
  })
})
