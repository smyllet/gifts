import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { SecrecyService } from '#secrecy/secrecy_service'
import { demoPeople } from '#services/demo_account'
import { today } from '#services/list_presenter'
import { giftCards, giftScene, giftsPage, kinds, onlyCard } from '#tests/helpers/gifts'
import { appoint, leaveGroup, makeList, makePerson, visit } from '#tests/helpers/lists'
import { clearPeople, makeReservation, reservationOf } from '#tests/helpers/reservations'
import { makeSurprise } from '#tests/helpers/surprises'
import { makeVariants, makeWish } from '#tests/helpers/wishes'

const [admin, lea, paul, zoe] = demoPeople

/** A day of the instance, `days` away. */
function day(days: number) {
  return new Date(Date.parse(today()) + days * 86_400_000).toISOString().slice(0, 10)
}

const outline = ({ groups }: Awaited<ReturnType<typeof giftsPage>>) =>
  groups.map(({ person, total, gifts }) => [
    person.name,
    total && spaced(total),
    ...gifts.map((gift) => gift.title),
  ])

/** The texts, whatever the kind of their spaces. */
function spaced(text: string) {
  return text.replaceAll(/\s/g, ' ')
}

test.group('My gifts', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('GFT-1 my Reservations are grouped by Recipient, next occasion first, with the total of the known prices', async ({
    assert,
    client,
  }) => {
    const { giver, group: rives, papy } = await giftScene(client)
    const mamie = await makePerson('Mamie', [rives])
    const tonton = await makePerson('Tonton', [rives])
    const wish = async (person: string, title: string, days: number | null, price?: number) => {
      const list = await makeList(person, [rives], {
        occasionOn: days === null ? null : day(days),
      })
      const id = await makeWish(list, title, { price_cents: price ?? null })
      await makeReservation(paul.id, id)
    }
    await wish(tonton, 'Hamac', null, 999)
    await wish(lea.id, 'Théière', 30, 2490)
    await wish(papy, 'Loupe', 3)
    await wish(lea.id, 'Tasse', 40, 1005)
    await wish(lea.id, 'Cuillère', 50)
    await wish(mamie, 'Vase', 10, 5000)
    const page = await giftsPage(client, giver)
    assert.deepEqual(outline(page), [
      ['Papy', null, 'Loupe'],
      ['Mamie', 'Total : environ 50 €', 'Vase'],
      [lea.name, 'Total : environ 34,95 €', 'Théière', 'Tasse', 'Cuillère'],
      ['Tonton', 'Total : environ 9,99 €', 'Hamac'],
    ])
    assert.equal(page.groups[1]!.countdown, 'dans 10 jours')
    assert.deepEqual(outline(await giftsPage(client, giver, '?tab=past')), [])
  })

  test('GFT-1 the price of the chosen Variant replaces the price of the Wish', async ({
    assert,
    client,
  }) => {
    const { giver, list } = await giftScene(client)
    const wish = await makeWish(list, 'Écharpe', { price_cents: 1000 })
    const [red] = await makeVariants(wish, ['Rouge'], { price_cents: 1550 })
    const red2 = { id: red, name: 'Rouge', priceCents: 1550, url: null, imageId: null }
    const described = { variant: red2, variants: [red2] }
    await makeReservation(paul.id, wish, { variantId: red }, described)
    const page = await giftsPage(client, giver)
    assert.equal(spaced(page.groups[0]!.total!), 'Total : environ 15,50 €')
    assert.equal(spaced(page.groups[0]!.gifts[0]!.price!), 'environ 15,50 €')
    assert.equal(page.groups[0]!.gifts[0]!.gift.reservation!.variant, 'Rouge')
  })

  test('only what I give is there, and what a Person I manage gives has its own tab', async ({
    assert,
    client,
  }) => {
    const { giver, member, papy, list } = await giftScene(client)
    const mine = await makeWish(list, 'Théière', { price_cents: 100 })
    const theirs = await makeWish(list, 'Tasse', { price_cents: 200 })
    const other = await makeWish(list, 'Cuillère', { price_cents: 400 })
    await makeWish(list, 'Vase')
    await makeReservation(paul.id, mine)
    await makeReservation(papy, theirs)
    await makeReservation(zoe.id, other)
    const page = await giftsPage(client, giver)
    assert.deepEqual(outline(page), [[lea.name, 'Total : environ 1 €', 'Théière']])
    assert.deepEqual(
      page.people.map(({ name, current }) => [name, current]),
      [
        ['Moi', true],
        ['Papy', false],
      ]
    )
    const his = await giftsPage(client, giver, `?person=${papy}`)
    assert.deepEqual(outline(his), [[lea.name, 'Total : environ 2 €', 'Tasse']])
    assert.deepEqual(
      his.people.map(({ current }) => current),
      [false, true]
    )
    assert.equal(his.groups[0]!.gifts[0]!.gift.change!.buy!.text, 'Papy l’a acheté')
    assert.deepEqual(outline(await giftsPage(client, member)), [
      [lea.name, 'Total : environ 4 €', 'Cuillère'],
    ])
  })

  test(
    '« Passés » holds what was received, an archived List, and a withdrawn gift kept until its day'
  )
    .with([
      'received',
      'archived',
      'archived surprise',
      'yesterday',
      'today',
      'no date',
      'not acknowledged',
      'only an old day',
    ])
    .run(async ({ assert, client }, state) => {
      const { giver, list } = await giftScene(client, {
        occasionOn: state === 'no date' ? null : state === 'today' ? day(0) : day(-1),
      })
      const surprise = state === 'archived surprise'
      const gift = surprise ? await makeSurprise(list, zoe.id) : await makeWish(list, 'Théière')
      const id = await makeReservation(paul.id, gift)
      const now = new Date().toISOString()
      if (state === 'received') await db.from('wishes').update({ received_at: now })
      if (state.startsWith('archived')) await db.from('lists').update({ archived_at: now })
      if (['yesterday', 'today', 'no date', 'not acknowledged'].includes(state)) {
        await db
          .from('reservations')
          .where('id', id)
          .update({
            withdrawn_at: now,
            wish_id: null,
            acknowledged_at: state === 'not acknowledged' ? null : now,
          })
        await db.from('wishes').delete()
      }
      const past = ['received', 'archived', 'archived surprise', 'yesterday'].includes(state)
      assert.lengthOf(await giftCards(client, giver, '?tab=past'), past ? 1 : 0)
      assert.lengthOf(await giftCards(client, giver), past ? 0 : 1)
    })

  test('a received gift says so and is no longer to buy', async ({ assert, client }) => {
    const { giver, list } = await giftScene(client)
    const wish = await makeWish(list, 'Théière', { received_at: new Date().toISOString() })
    await makeReservation(paul.id, wish)
    const card = await onlyCard(client, giver, '?tab=past')
    assert.equal(card.state, `${lea.name} a noté l’avoir reçu`)
    assert.isNull(card.gift.change!.buy)
  })

  test('a gift opens its Wish or its Surprise while it can be seen', async ({ assert, client }) => {
    const { giver, group: rives, list } = await giftScene(client)
    const wish = await makeWish(list, 'Théière')
    const surprise = await makeSurprise(list, zoe.id)
    await makeReservation(paul.id, wish)
    await makeReservation(paul.id, surprise)
    const links = async () => {
      const cards = await giftCards(client, giver)
      return cards.map(({ origin }) => origin?.href)
    }
    // Made in the same millisecond, they have no order.
    assert.sameMembers(await links(), [`/wishes/${wish}`, `/surprises/${surprise}`])
    await leaveGroup(paul.id, rives)
    assert.deepEqual(await links(), [undefined, undefined])
  })

  test('the link to the Wish or the Surprise is there exactly when its page answers 200')
    .with([
      { gift: 'Wish', manages: false },
      { gift: 'Surprise', manages: false },
      { gift: 'Wish', manages: true },
      { gift: 'Surprise', manages: true },
    ])
    .run(async ({ assert, client }, { gift, manages }) => {
      const { giver, group: rives } = await giftScene(client)
      const mamie = await makePerson('Mamie', [rives])
      if (manages) await appoint(paul.id, mamie)
      const list = await makeList(mamie, [rives])
      const id = gift === 'Wish' ? await makeWish(list) : await makeSurprise(list, zoe.id)
      await makeReservation(paul.id, id)
      const path = `/${gift === 'Wish' ? 'wishes' : 'surprises'}/${id}`
      const open = async (query = '') => {
        const { origin } = await onlyCard(client, giver, query)
        const page = await visit(client, giver.cookies, path)
        return [origin?.href, page.status()]
      }
      assert.deepEqual(await open(), [path, 200])
      await db.from('lists').where('id', list).update({ archived_at: new Date().toISOString() })
      assert.deepEqual(await open('?tab=past'), manages ? [path, 200] : [undefined, 404])
    })

  test('the Manager of a giver gets no link to an archived List that only the giver still reads', async ({
    assert,
    client,
  }) => {
    const { giver, papy, group: rives } = await giftScene(client)
    const tom = await makePerson('Tom', [rives])
    await appoint(papy, tom)
    const list = await makeList(tom, [rives])
    const wish = await makeWish(list)
    await makeReservation(papy, wish)
    const open = await onlyCard(client, giver, `?person=${papy}`)
    assert.equal(open.origin!.href, `/wishes/${wish}`)
    await db.from('lists').where('id', list).update({ archived_at: new Date().toISOString() })
    const past = await onlyCard(client, giver, `?person=${papy}&tab=past`)
    assert.isNull(past.origin)
    const page = await visit(client, giver.cookies, `/wishes/${wish}`)
    page.assertStatus(404)
  })

  test('buying and releasing work from here, even without access to the List', async ({
    assert,
    client,
  }) => {
    const { giver, group: rives, list } = await giftScene(client)
    const wish = await makeWish(list, 'Théière')
    await makeReservation(paul.id, wish)
    await leaveGroup(paul.id, rives)
    const { gift } = await onlyCard(client, giver)
    const bought = await giver.send('put', gift.change!.url, { status: 'bought' })
    bought.assertStatus(200)
    const paid = await onlyCard(client, giver)
    assert.isTrue(paid.gift.reservation!.bought)
    const released = await giver.send('delete', gift.change!.url)
    released.assertStatus(200)
    assert.lengthOf(await giftCards(client, giver), 0)
    assert.isNull(await reservationOf(wish))
  })

  test('a name and a date changed since then are only brought up to date', async ({
    assert,
    client,
  }) => {
    const { giver, list } = await giftScene(client, { name: 'Noël', occasionOn: day(5) })
    await makeReservation(paul.id, await makeWish(list, 'Théière'))
    await db
      .from('lists')
      .where('id', list)
      .update({ name: 'Solstice', occasion_on: day(9) })
    const { groups } = await giftsPage(client, giver)
    assert.equal(groups[0]!.list, 'Solstice')
    assert.equal(groups[0]!.countdown, 'dans 9 jours')
    assert.deepEqual(kinds(groups[0]!.gifts[0]!), [])
  })

  test('without any gift, the page only leads to the Lists', async ({ assert, client }) => {
    const { giver, papy } = await giftScene(client)
    const mine = await giftsPage(client, giver)
    assert.deepEqual(mine.empty, {
      text: 'Tu n’as rien réservé pour l’instant.',
      link: { href: '/', text: 'Voir les listes' },
    })
    const his = await giftsPage(client, giver, `?person=${papy}`)
    assert.equal(his.empty!.text, 'Papy n’a rien réservé pour l’instant.')
    const past = await giftsPage(client, giver, '?tab=past')
    assert.deepEqual(past.empty, { text: 'Aucun cadeau passé.', link: null })
  })

  test('the navigation leads to the gifts, without any number', async ({ assert, client }) => {
    const { giver, list } = await giftScene(client)
    const before = await giftsPage(client, giver)
    await makeReservation(paul.id, await makeWish(list, 'Théière'))
    const after = await giftsPage(client, giver)
    for (const page of [before, after]) {
      const { giftsUrl, giftsLabel } = page as unknown as Record<string, string>
      assert.deepEqual([giftsUrl, giftsLabel], ['/gifts', 'Mes cadeaux'])
    }
  })

  test('a gift whose Recipient is gone stays for its giver, under the name it had', async ({
    assert,
    client,
  }) => {
    const { boss, giver, group: rives } = await giftScene(client)
    const mamie = await makePerson('Mamie', [rives])
    const wish = await makeWish(await makeList(mamie, [rives]), 'Vase', { price_cents: 100 })
    await makeReservation(paul.id, wish, {}, { recipientName: 'Mamie' })
    const gone = await boss.send('delete', `/admin/people/${mamie}`, { name: 'Mamie' })
    gone.assertStatus(200)
    const page = await giftsPage(client, giver)
    assert.deepEqual(outline(page), [['Mamie', 'Total : environ 1 €', 'Vase']])
    assert.deepEqual(kinds(page.groups[0]!.gifts[0]!), ['withdrawn'])
  })

  test('two Recipients who are gone stay apart', async ({ assert, client }) => {
    const { boss, giver, group: rives } = await giftScene(client)
    for (const name of ['Mamie', 'Tonton']) {
      const person = await makePerson(name, [rives])
      const wish = await makeWish(await makeList(person, [rives]), `Vase de ${name}`)
      await makeReservation(paul.id, wish, {}, { recipientName: name })
      const gone = await boss.send('delete', `/admin/people/${person}`, { name })
      gone.assertStatus(200)
    }
    assert.sameDeepMembers(outline(await giftsPage(client, giver)), [
      ['Mamie', null, 'Vase de Mamie'],
      ['Tonton', null, 'Vase de Tonton'],
    ])
  })

  test('two Recipients of the same name stay apart once both are gone, each with their gifts', async ({
    assert,
    client,
  }) => {
    const { boss, giver, group: rives } = await giftScene(client)
    const recipient = async (gifts: Array<[string, number]>) => {
      const person = await makePerson('Mamie', [rives])
      const ids: string[] = []
      for (const [title, price] of gifts) {
        const wish = await makeWish(await makeList(person, [rives]), title, { price_cents: price })
        await makeReservation(paul.id, wish, {}, { recipientName: 'Mamie' })
        ids.push(wish)
      }
      return { person, wishes: ids }
    }
    const first = await recipient([
      ['Vase', 100],
      ['Tasse', 200],
    ])
    const second = await recipient([
      ['Loupe', 400],
      ['Hamac', 800],
    ])
    // Withdrawn on its own, before its Recipient goes.
    const [vase] = first.wishes
    await db.transaction((trx) => SecrecyService.withdrawWish(trx, vase!, admin.id))
    await db.from('wishes').where('id', vase!).delete()
    const sections = async () => {
      const { groups } = await giftsPage(client, giver)
      return groups.map(({ person, total, gifts }) => [
        person.name,
        total && spaced(total),
        gifts.map(({ title }) => title).toSorted(),
      ])
    }
    const expected = [
      ['Mamie', 'Total : environ 3 €', ['Tasse', 'Vase']],
      ['Mamie', 'Total : environ 12 €', ['Hamac', 'Loupe']],
    ]
    assert.sameDeepMembers(await sections(), expected)
    for (const { person } of [first, second]) {
      const gone = await boss.send('delete', `/admin/people/${person}`, { name: 'Mamie' })
      gone.assertStatus(200)
      assert.sameDeepMembers(await sections(), expected)
    }
    // What tells them apart names nobody and stays on the server.
    const rows = await db.from('reservations')
    const marks = rows.map(({ snapshot }) => JSON.parse(snapshot).recipientGone as string)
    assert.lengthOf(new Set(marks), 2)
    const page = await visit(client, giver.cookies, '/gifts')
    const detail = await visit(client, giver.cookies, `/gifts/${rows[0].id}`)
    for (const text of [page.text(), detail.text()])
      for (const secret of [...marks, first.person, second.person]) assert.notInclude(text, secret)
    for (const { snapshot } of rows)
      for (const { person } of [first, second]) assert.notInclude(snapshot, person)
  })

  test('without a session, every address asks to sign in', async ({ assert, client }) => {
    const { list, papy } = await giftScene(client)
    const id = await makeReservation(paul.id, await makeWish(list, 'Théière'))
    for (const path of ['/gifts', `/gifts?person=${papy}`, `/gifts/${id}`]) {
      const answer = await visit(client, {}, path)
      assert.include([302, 409], answer.status(), path)
      assert.notInclude(answer.text(), 'Théière')
    }
  })
})
