import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { demoPeople } from '#services/demo_account'
import { giftCards, giftScene, giftsPage, onlyCard } from '#tests/helpers/gifts'
import { appoint, leaveGroup, makeList, makePerson, pageProps } from '#tests/helpers/lists'
import { clearPeople, makeReservation, onlyReservation } from '#tests/helpers/reservations'
import { makeSurprise } from '#tests/helpers/surprises'
import { makeWish } from '#tests/helpers/wishes'

const [, lea, paul, zoe] = demoPeople

test.group('A gift of an archived List', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('Once the List is archived, its giver reads the copy and nothing newer')
    .with(['open', 'received'])
    .run(async ({ assert, client }, state) => {
      const { owner, giver, papy, group: rives } = await giftScene(client)
      const tom = await makePerson('Tom', [rives])
      await appoint(lea.id, tom)
      const list = await makeList(tom, [rives], { name: 'Solstice', occasionOn: '2031-03-04' })
      const wish = await makeWish(list, 'Lanterne')
      await giver.send('post', `/wishes/${wish}/reservation`, { giverId: papy })
      const { id, snapshot } = await onlyReservation()
      const read = async (tab: string) => {
        const page = await giftsPage(client, giver, `?person=${papy}${tab}`)
        const detail = await pageProps(client, giver.cookies, `/gifts/${id}`)
        const [first] = page.groups
        return {
          list: first!.list,
          date: first!.date,
          person: first!.person,
          moment: detail.moment,
          shown: detail.person,
          text: JSON.stringify([page, detail]),
        }
      }
      const copied = await read('')
      assert.equal(copied.list, 'Solstice')
      // Changed after the Reservation: seen while the List is open, not after.
      await db.from('lists').where('id', list).update({ name: 'Aurore', occasion_on: '2032-05-06' })
      await db.from('people').where('id', tom).update({ name: 'Basile', color: 'rose' })
      const current = await read('')
      assert.equal(current.list, 'Aurore')
      assert.equal(current.person.name, 'Basile')
      if (state === 'received')
        await owner.send('put', `/wishes/${wish}/received`, { isReceived: true })
      await owner.send('put', `/lists/${list}/archive`, { isArchived: true })

      const archived = await read('&tab=past')
      const shown = (page: typeof copied) => ({ ...page, text: '' })
      assert.deepEqual(shown(archived), shown(copied))
      for (const recent of ['Aurore', '2032', '6 mai', 'Basile', list, wish])
        assert.notInclude(archived.text, recent)
      const kept = await onlyReservation()
      assert.deepEqual(kept.snapshot, snapshot)

      await owner.send('put', `/lists/${list}/archive`, { isArchived: false })
      const back = await read(state === 'received' ? '&tab=past' : '')
      assert.equal(back.list, 'Aurore')

      await owner.send('put', `/lists/${list}/archive`, { isArchived: true })
      await owner.send('delete', `/lists/${list}`)
      const gone = await read('')
      assert.deepEqual(shown(gone), shown(copied))
      for (const recent of ['Aurore', '2032', 'Basile', list, wish])
        assert.notInclude(gone.text, recent)
      const reopened = await owner.send('put', `/lists/${list}/archive`, { isArchived: false })
      reopened.assertStatus(404)
    })

  test('A Manager of both the giver and the Recipient reads the copy once the giver lost the List', async ({
    assert,
    client,
  }) => {
    const { owner, giver, papy, group: rives } = await giftScene(client)
    const tom = await makePerson('Tom', [rives])
    await appoint(lea.id, tom)
    const list = await makeList(tom, [rives], { name: 'Solstice', occasionOn: '2031-03-04' })
    const wish = await makeWish(list, 'Lanterne')
    await giver.send('post', `/wishes/${wish}/reservation`, { giverId: papy })
    const { id } = await onlyReservation()
    await db.from('lists').where('id', list).update({ name: 'Aurore', occasion_on: '2032-05-06' })
    await db.from('people').where('id', tom).update({ name: 'Basile', color: 'rose' })
    const read = async (tab: string) => {
      const page = await giftsPage(client, owner, `?person=${papy}${tab}`)
      const detail = await pageProps(client, owner.cookies, `/gifts/${id}`)
      return { group: page.groups[0]!, text: JSON.stringify([page.groups, detail]) }
    }
    const open = await read('')
    assert.equal(open.group.list, 'Aurore')
    assert.isNotNull(open.group.gifts[0]!.origin)
    await owner.send('put', `/lists/${list}/archive`, { isArchived: true })
    // Léa still opens the archived List, but Papy does not: the List of his gift is the copied one.
    const page = await pageProps(client, owner.cookies, `/lists/${list}`)
    assert.equal(page.name, 'Aurore')
    const archived = await read('&tab=past')
    assert.equal(archived.group.list, 'Solstice')
    assert.equal(archived.group.person.name, 'Tom')
    assert.isNull(archived.group.gifts[0]!.origin)
    for (const recent of ['Aurore', '2032', '6 mai', 'Basile', list, wish])
      assert.notInclude(archived.text, recent)
  })

  test('Without access to the List, {kind} {moment} stays to offer and tells nothing of it')
    .with([
      { kind: 'a Wish', moment: 'archived before' },
      { kind: 'a Wish', moment: 'archived after' },
      { kind: 'a Surprise', moment: 'archived before' },
      { kind: 'a Surprise', moment: 'archived after' },
    ])
    .run(async ({ assert, client }, { kind, moment }) => {
      const { owner, giver, group: rives, list } = await giftScene(client)
      if (kind === 'a Wish') {
        const wish = await makeWish(list, 'Lanterne')
        await makeReservation(paul.id, wish, {}, { recipientName: lea.name })
      } else {
        const surprise = await makeSurprise(list, zoe.id, 'Lanterne')
        const response = await giver.send('post', `/surprises/${surprise}/reservation`, {})
        response.assertStatus(201)
      }
      const archive = async (isArchived: boolean) => {
        const response = await owner.send('put', `/lists/${list}/archive`, { isArchived })
        response.assertStatus(200)
      }
      const read = async () => {
        const card = await onlyCard(client, giver)
        assert.lengthOf(await giftCards(client, giver, '?tab=past'), 0)
        return { card, detail: await pageProps(client, giver.cookies, card.href) }
      }
      if (moment === 'archived before') {
        await archive(true)
        assert.lengthOf(await giftCards(client, giver, '?tab=past'), 1)
      }
      await leaveGroup(paul.id, rives)
      const left = await read()
      assert.equal(
        left.card.access,
        'Tu n’as plus accès à cette liste. Voici ce que tu avais réservé.'
      )
      assert.isNull(left.card.archived)
      assert.isNull(left.card.origin)
      // Neither an archiving nor a reopening moves or changes anything.
      for (const isArchived of [moment === 'archived after', moment === 'archived before']) {
        await archive(isArchived)
        assert.deepEqual(await read(), left)
      }
      const released = await giver.send('delete', left.card.gift.change!.url)
      released.assertStatus(200)
      assert.lengthOf(await giftCards(client, giver), 0)
      assert.lengthOf(await db.from('reservations'), 0)
    })

  test('END-5 the past still offers to change the state of a gift of an archived List', async ({
    assert,
    client,
  }) => {
    const { owner, giver, list } = await giftScene(client)
    const wish = await makeWish(list, 'Lanterne')
    await giver.send('post', `/wishes/${wish}/reservation`, {})
    await owner.send('put', `/lists/${list}/archive`, { isArchived: true })
    const page = await giftsPage(client, giver, '?tab=past')
    const { change } = page.groups[0]!.gifts[0]!.gift
    assert.equal(change!.buy?.text, 'Je l’ai acheté')
    assert.isFalse(change!.variants)
    const bought = await giver.send('put', change!.url, { status: 'bought' })
    bought.assertStatus(200)
  })
})
