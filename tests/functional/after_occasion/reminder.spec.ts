import { mock } from 'node:test'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { sessionCookies } from '#tests/helpers/auth'
import { giftScene } from '#tests/helpers/gifts'
import { answers, makeList, pageProps } from '#tests/helpers/lists'
import { managerApi } from '#tests/helpers/managers'
import { clearPeople } from '#tests/helpers/reservations'

type Reminder = { title: string; text: string; url: string } | null

test.group('The reminder after an occasion', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      mock.timers.reset()
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('END-8 appears when the day after begins in the time zone of the instance')
    .with([
      { day: '2026-12-25', before: '2026-12-25T22:59:59Z', after: '2026-12-25T23:00:00Z' },
      { day: '2026-07-14', before: '2026-07-14T21:59:59Z', after: '2026-07-14T22:00:00Z' },
      // A day of 23 hours, then one of 25.
      { day: '2026-03-29', before: '2026-03-29T21:59:59Z', after: '2026-03-29T22:00:00Z' },
      { day: '2026-10-25', before: '2026-10-25T22:59:59Z', after: '2026-10-25T23:00:00Z' },
      { day: '2026-12-31', before: '2026-12-31T22:59:59Z', after: '2026-12-31T23:00:00Z' },
    ])
    .run(async ({ assert, client }, { day, before, after }) => {
      mock.timers.enable({ apis: ['Date'], now: new Date(before) })
      const { owner, list } = await giftScene(client, { name: 'Noël', occasionOn: day })
      const reminder = async () => {
        const page = await pageProps(client, owner.cookies, `/lists/${list}`)
        return page.reminder as Reminder
      }
      assert.isNull(await reminder())
      mock.timers.setTime(Date.parse(after))
      const shown = await reminder()
      assert.equal(shown!.title, 'Noël est passé.')
      assert.equal(shown!.text, 'Note ce que tu as reçu, puis range la liste.')
      assert.equal(shown!.url, `/lists/${list}/reminder`)
    })

  test('END-8 shows to the Recipient and their Managers only, until one of them dismisses it', async ({
    assert,
    client,
  }) => {
    const { boss, owner, giver, member, papy, group: shared } = await giftScene(client)
    const list = await makeList(papy, [shared], { name: 'Noël', occasionOn: '2020-12-25' })
    const reminder = async ({ cookies }: typeof owner) => {
      const page = await pageProps(client, cookies, `/lists/${list}`)
      return page.reminder as Reminder
    }
    assert.isNull(await reminder(member))
    for (const actor of [owner, giver])
      assert.equal((await reminder(actor))!.text, 'Note ce que Papy a reçu, puis range la liste.')

    await answers(member.send('put', `/lists/${list}/reminder`), 403)
    await answers(boss.send('put', `/lists/${list}/reminder`), 404)
    const guest = sessionCookies(await client.get('/login'))
    const anonymous = await managerApi(client, guest)('put', `/lists/${list}/reminder`)
    anonymous.assertStatus(302)
    anonymous.assertHeader('location', '/login')
    assert.isNotNull(await reminder(owner))

    const dismissed = await giver.send('put', `/lists/${list}/reminder`)
    dismissed.assertStatus(200)
    assert.deepEqual(dismissed.body(), { message: 'Rappel écarté.' })
    for (const actor of [owner, giver]) assert.isNull(await reminder(actor))
    const { reminder_dismissed_at: first } = await db.from('lists').where('id', list).firstOrFail()
    assert.isNotNull(first)
    await answers(owner.send('put', `/lists/${list}/reminder`), 200)
    const again = await db.from('lists').where('id', list).firstOrFail()
    assert.equal(again.reminder_dismissed_at, first)
    await owner.send('put', `/lists/${list}/archive`, { isArchived: true })
    await owner.send('put', `/lists/${list}/archive`, { isArchived: false })
    assert.isNull(await reminder(owner))
  })

  test('END-8 an undated, coming or archived List has no reminder, and none is dismissed early', async ({
    assert,
    client,
  }) => {
    const { owner, papy } = await giftScene(client)
    const shown = []
    for (const options of [
      { occasionOn: null },
      { occasionOn: '2999-01-01' },
      { occasionOn: '2020-01-01', archived: true },
      { occasionOn: '2020-01-01' },
    ]) {
      const list = await makeList(papy, [], options)
      const { reminder } = await pageProps(client, owner.cookies, `/lists/${list}`)
      shown.push(reminder !== null)
      if (options.occasionOn !== '2999-01-01') continue
      await answers(owner.send('put', `/lists/${list}/reminder`), 200)
      const row = await db.from('lists').where('id', list).firstOrFail()
      assert.isNull(row.reminder_dismissed_at)
    }
    assert.deepEqual(shown, [false, false, false, true])
  })
})
