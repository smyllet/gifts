import { mock } from 'node:test'
import { randomUUIDv7 } from 'node:crypto'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { demoPeople } from '#services/demo_account'
import { cookieJar } from '#tests/helpers/browser'
import { giftScene } from '#tests/helpers/gifts'
import { answers, makeList, pageProps } from '#tests/helpers/lists'
import { clearPeople, makeReservation } from '#tests/helpers/reservations'
import {
  makeShareLink,
  receivedCookies,
  reply,
  secretsOf,
  sharedPage,
  sharingOf,
} from '#tests/helpers/shares'
import { comparable, makeSurprise } from '#tests/helpers/surprises'
import { makeImage, makeWish } from '#tests/helpers/wishes'

const [, lea, , zoe] = demoPeople
const noLink = `/p/${'A'.repeat(43)}`
const links = () => db.from('share_links').orderBy('id')

test.group('The sharing link after the occasion', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      mock.timers.reset()
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('END-3 the link of an archived List answers {who} like one that never was')
    .with([
      { who: 'a Guest', signed: null, said: null },
      { who: 'a Guest who said « Non »', signed: null, said: 'no' },
      { who: 'a Guest who said « Oui »', signed: null, said: 'yes' },
      { who: 'the Recipient', signed: 'owner' as const, said: null },
      { who: 'a Manager of the Recipient', signed: 'giver' as const, said: null },
      { who: 'a member', signed: 'member' as const, said: null },
      { who: 'an Admin', signed: 'boss' as const, said: null },
    ])
    .run(async ({ assert, client }, { signed, said }) => {
      const scene = await giftScene(client)
      const list = await makeList(scene.papy, [scene.group], { name: 'Solstice' })
      if (signed === 'owner') await db.from('lists').where('id', list).update({ person_id: lea.id })
      const image = await makeImage(lea.id)
      const wish = await makeWish(list, 'Lanterne', { image_id: image })
      await makeReservation(zoe.id, wish)
      const path = await makeShareLink(list)
      const guest = cookieJar(client)
      if (said) await reply(guest, path, said)
      const browser = signed ? cookieJar(client, scene[signed].cookies) : guest
      await browser.send('get', '/login')
      await answers(browser.send('get', path), signed && signed !== 'boss' ? 302 : 200)
      await answers(scene.owner.send('put', `/lists/${list}/archive`, { isArchived: true }), 200)

      // Each address is asked for by the same browser, with the same cookies, at the same instant.
      mock.timers.enable({ apis: ['Date'], now: Date.now() })
      const cookies = browser.cookies()
      const ask = async (link: string, wishId: string) => {
        const same = cookieJar(client, cookies)
        const dead = [
          await same.ask('post', `${link}/answer`, { answer: 'no' }),
          await same.ask('post', `${link}/answer`, { answer: 'yes' }),
          await same.ask('get', `${link}/images/${image}/400`),
          await same.ask('get', `${link}/images/${image}/1200`),
          await same.ask('get', link),
          await same.ask('get', `${link}?view=neutral`),
        ]
        for (const response of dead) {
          response.assertStatus(404)
          response.assertHeader('referrer-policy', 'no-referrer')
          response.assertHeader('cache-control', 'private, no-store')
          response.assertHeader('x-robots-tag', 'noindex, nofollow')
          assert.notMatch(response.text(), /Solstice|Lanterne|Papy|réservé/i)
        }
        // A Guest reserves nothing, whether the Wish exists or not.
        if (!signed) {
          const reserved = await same.send('post', `/wishes/${wishId}/reservation`, {})
          reserved.assertStatus(302)
          reserved.assertHeader('location', '/login')
          dead.push(reserved)
        }
        return dead.map((response) => {
          const { headers, ...rest } = comparable(response)
          // The count of requests of this browser goes down whatever it asks.
          delete headers['x-ratelimit-remaining']
          return { ...rest, headers, cookies: receivedCookies(response) }
        })
      }
      const never = await ask(noLink, randomUUIDv7())
      assert.deepEqual(await ask(path, wish), never)
      assert.lengthOf(await db.from('reservations'), 1)
    })

  test('END-4 reopening a List brings back the same link, and the answer it had', async ({
    assert,
    client,
  }) => {
    const { owner, list } = await giftScene(client, { name: 'Solstice' })
    const image = await makeImage(lea.id)
    const wish = await makeWish(list, 'Lanterne', { image_id: image })
    await makeReservation(zoe.id, wish)
    const path = await makeShareLink(list)
    const before = await links()
    const [asked, told] = [cookieJar(client), cookieJar(client)]
    mock.timers.enable({ apis: ['Date'], now: Date.now() })
    await reply(told, path, 'no')
    const read = async () => {
      const picture = await asked.send('get', `${path}/images/${image}/400`)
      return {
        asked: await sharedPage(client, asked, path),
        told: await sharedPage(client, told, path),
        picture: picture.status(),
        sharing: await sharingOf(client, owner, list),
      }
    }
    const open = await read()
    assert.isNull(open.asked.secrets)
    assert.deepEqual(open.told.secrets, { taken: [wish] })
    assert.equal(open.picture, 200)

    await owner.send('put', `/lists/${list}/archive`, { isArchived: true })
    for (const browser of [asked, told]) await answers(browser.send('get', path), 404)
    assert.deepEqual(await links(), before)
    await owner.send('put', `/lists/${list}/archive`, { isArchived: false })
    assert.deepEqual(await links(), before)
    assert.deepEqual(await read(), open)

    // The hour runs from the answer: the time spent archived counts.
    mock.timers.tick(60 * 60 * 1000)
    assert.isNull(await secretsOf(client, told, path))
  })

  test('A received Wish says so on the link, whether it was reserved or not, and nothing more', async ({
    assert,
    client,
  }) => {
    const { owner, list } = await giftScene(client, { occasionOn: '2020-12-25' })
    const [taken, free] = [await makeWish(list, 'Lanterne'), await makeWish(list, 'Écharpe')]
    const path = await makeShareLink(list)
    await makeReservation(zoe.id, taken)
    await makeSurprise(list, zoe.id, 'Kaléidoscope')
    const received = async (answer?: string) => {
      const browser = cookieJar(client)
      if (answer) await reply(browser, path, answer)
      const { wishes } = await sharedPage(client, browser, path)
      return (wishes as Array<{ received: boolean }>).map((wish) => wish.received)
    }
    assert.deepEqual(await received(), [false, false])
    for (const id of [taken, free])
      await answers(owner.send('put', `/wishes/${id}/received`, { isReceived: true }), 200)
    for (const answer of [undefined, 'yes', 'no'])
      assert.deepEqual(await received(answer), [true, true])
    await owner.send('put', `/wishes/${free}/received`, { isReceived: false })
    assert.deepEqual(await received('no'), [true, false])

    // Nothing of what the Recipient can do after the occasion is on the page.
    for (const answer of ['yes', 'no']) {
      const browser = cookieJar(client)
      await reply(browser, path, answer)
      const response = await browser.send('get', path)
      const page = response.text()
      assert.include(page, 'Lanterne')
      assert.notInclude(page, 'Kaléidoscope')
      assert.notMatch(page, /Archiver|Reprendre|est passé|Noter|Annuler/)
      assert.notMatch(page, /\/lists\/|\/wishes\/|\/reminder|\/copy|\/archive|\/received/)
    }
  })

  test('After « Non », nothing tells a received Wish that was reserved from one that was free', async ({
    assert,
    client,
  }) => {
    const { list } = await giftScene(client)
    const [reserved, free, still] = [
      await makeWish(list, 'Lanterne'),
      await makeWish(list, 'Lanterne'),
      await makeWish(list, 'Bougie'),
    ]
    const receive = (at: string | null) =>
      db.from('wishes').whereIn('id', [reserved, free]).update({ received_at: at })
    await receive('2026-01-02 03:04:05')
    await makeReservation(zoe.id, still)
    const path = await makeShareLink(list)
    const browser = cookieJar(client)
    mock.timers.enable({ apis: ['Date'], now: Date.now() })
    await reply(browser, path, 'no')
    const without = await sharedPage(client, browser, path)
    await makeReservation(zoe.id, reserved)
    const page = await sharedPage(client, browser, path)

    const { taken } = page.secrets
    assert.equal(taken.includes(reserved), taken.includes(free))
    assert.deepEqual(taken, [still])
    // The whole answer is the same as before the Reservation, and so are the two Wishes in it.
    assert.deepEqual(page, without)
    const [first, second] = page.wishes
    assert.equal(first.id, reserved)
    assert.isTrue(first.received)
    assert.deepEqual({ ...first, id: free }, second)

    // Taking « Reçu » back makes it taken again.
    await receive(null)
    assert.deepEqual(await secretsOf(client, browser, path), { taken: [reserved, still] })
  })

  test('The Recipient or a Manager who opens the link learns nothing of the gifts', async ({
    assert,
    client,
  }) => {
    const { owner, giver, papy, list: hers, group: shared } = await giftScene(client)
    const his = await makeList(papy, [shared])
    for (const [actor, list] of [
      [owner, hers],
      [giver, his],
    ] as const) {
      const wish = await makeWish(list, 'Lanterne')
      const image = await makeImage(lea.id)
      await db.from('wishes').where('id', wish).update({ image_id: image })
      const path = await makeShareLink(list)
      const read = async () => {
        const browser = cookieJar(client, actor.cookies)
        const rows = []
        for (const url of [path, `${path}/images/${image}/400`]) {
          const response = await browser.send('get', url)
          response.assertStatus(302)
          assert.notMatch(response.text(), /réservé|Lanterne|Kaléidoscope/i)
          const { headers, ...rest } = comparable(response)
          delete headers['x-ratelimit-remaining']
          rows.push({ ...rest, headers })
        }
        assert.equal(rows[0]!.headers.location, `/lists/${list}`)
        return rows
      }
      const before = await read()
      await makeReservation(zoe.id, wish)
      await makeSurprise(list, zoe.id, 'Kaléidoscope')
      assert.deepEqual(await read(), before)
      await owner.send('put', `/wishes/${wish}/received`, { isReceived: true })
      assert.deepEqual(await read(), before)
    }
  })

  test('Taking Wishes again leaves the link to the List it opens', async ({ assert, client }) => {
    const { owner, list } = await giftScene(client)
    const wish = await makeWish(list, 'Lanterne')
    const target = await makeList(lea.id, [], { name: 'Suite' })
    const path = await makeShareLink(list)
    const before = await links()
    for (const listId of [target, null])
      await answers(owner.send('post', `/lists/${list}/copy`, { wishIds: [wish], listId }), 201)
    assert.deepEqual(await links(), before)
    const lists = await db.from('lists').where('person_id', lea.id).whereNot('id', list)
    assert.lengthOf(lists, 2)
    for (const { id } of lists) {
      const sharing = await sharingOf(client, owner, id)
      assert.isNull(sharing!.link)
    }
    const copy = await pageProps(client, owner.cookies, `/lists/${list}/copy`)
    assert.notInclude(JSON.stringify(copy), path)
  })
})
