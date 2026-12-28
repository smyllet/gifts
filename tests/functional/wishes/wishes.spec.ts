import { randomUUID, randomUUIDv7 } from 'node:crypto'
import { mock } from 'node:test'
import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import AccountMiddleware from '#middleware/account_middleware'
import { demoPeople } from '#services/demo_account'
import { sessionCookies } from '#tests/helpers/auth'
import { managerApi, managerSession } from '#tests/helpers/managers'
import {
  appoint,
  leaveGroup,
  makeGroup,
  makeList,
  makePerson,
  openAccount,
  pageProps,
  visit,
} from '#tests/helpers/lists'
import {
  makeVariants,
  makeWish,
  titles,
  uploadImage,
  variantForm,
  wishForm,
} from '#tests/helpers/wishes'

const [admin, lea, paul, zoe] = demoPeople
const protocolMessage = 'Le lien doit commencer par https://'

async function signIn(client: ApiClient, person: (typeof demoPeople)[number]) {
  const cookies = await managerSession(client, person)
  return { cookies, send: managerApi(client, cookies) }
}

function fields(response: { body(): { errors?: Array<{ field: string }> } }) {
  return (response.body().errors ?? []).map(({ field }) => field)
}

/** Every change of a Wish, with a body the Recipient could send. */
function changes(listId: string, wishId: string) {
  return [
    ['post', `/lists/${listId}/wishes`, wishForm({ title: 'Intrus' })],
    ['put', `/wishes/${wishId}`, wishForm({ title: 'Intrus' })],
    ['put', `/wishes/${wishId}/favorite`, { isFavorite: true }],
    ['put', `/lists/${listId}/order`, { wishIds: [wishId] }],
    ['delete', `/wishes/${wishId}`, {}],
  ] as const
}

test.group('Wishes', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await db.from('people').delete()
      await db.from('groups').delete()
      await db.from('images').delete()
      await db.from('sessions').delete()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('WSH-1 a title is enough to create a Wish, which joins the end of the List', async ({
    assert,
    client,
  }) => {
    const { cookies, send } = await signIn(client, lea)
    const list = await makeList(lea.id)
    await makeWish(list, 'Premier', { position: 7 })
    const created = await send('post', `/lists/${list}/wishes`, { title: '  Théière en fonte ' })
    created.assertStatus(201)
    assert.equal(created.body().message, 'Souhait ajouté.')
    assert.deepEqual(await titles(list), ['Premier', 'Théière en fonte'])
    const wish = await db.from('wishes').where('title', 'Théière en fonte').firstOrFail()
    assert.include(wish, {
      note: null,
      url: null,
      price_cents: null,
      image_id: null,
      is_favorite: 0,
      received_at: null,
    })
    const page = await pageProps(client, cookies, `/wishes/${wish.id}`)
    assert.equal(page.title, 'Théière en fonte')
    assert.isNull(page.price)
    assert.isNull(page.image)
    assert.deepEqual(page.variants, [])
  })

  test('WSH-1 length, price and link limits are refused on their field and create nothing')
    .with([
      ['title', ''] as const,
      ['title', '   '] as const,
      ['title', 'é'.repeat(141)] as const,
      ['note', 'é'.repeat(1001)] as const,
      ['price', '100000,01'] as const,
      ['url', `https://exemple.fr/${'a'.repeat(1982)}`] as const,
      ['url', 'http://exemple.fr'] as const,
    ])
    .run(async ({ assert, client }, [field, value]) => {
      const { send } = await signIn(client, lea)
      const list = await makeList(lea.id)
      const wish = await makeWish(list, 'Avant')
      const body = wishForm({ [field]: value })
      for (const refused of [
        await send('post', `/lists/${list}/wishes`, body),
        await send('put', `/wishes/${wish}`, body),
      ]) {
        refused.assertStatus(422)
        assert.deepEqual(fields(refused), [field])
        assert.match(refused.body().errors[0].message, /\p{L}/u)
        assert.notMatch(refused.body().errors[0].message, /Enter|must|field/)
      }
      assert.deepEqual(await titles(list), ['Avant'])
    })

  test('WSH-1 the longest accepted values are saved', async ({ assert, client }) => {
    const { send } = await signIn(client, lea)
    const list = await makeList(lea.id)
    const values = {
      title: '🎁'.repeat(140),
      note: '🎁'.repeat(1000),
      url: `https://exemple.fr/${'a'.repeat(1981)}`,
      price: '100000',
    }
    const created = await send('post', `/lists/${list}/wishes`, values)
    created.assertStatus(201)
    const wish = await db.from('wishes').where('list_id', list).firstOrFail()
    assert.include(wish, {
      title: values.title,
      note: values.note,
      url: values.url,
      price_cents: 10_000_000,
    })
  })

  test('WSH-2 a comma or a point gives the same price')
    .with([
      ['49,90', 4990, 'environ 49,90 €'] as const,
      ['49.90', 4990, 'environ 49,90 €'] as const,
      ['19.99', 1999, 'environ 19,99 €'] as const,
      ['0', 0, 'environ 0 €'] as const,
      ['42', 4200, 'environ 42 €'] as const,
      ['1 250,5 €', 125_050, 'environ 1 250,50 €'] as const,
    ])
    .run(async ({ assert, client }, [typed, cents, shown]) => {
      const { cookies, send } = await signIn(client, lea)
      const list = await makeList(lea.id)
      const created = await send('post', `/lists/${list}/wishes`, wishForm({ price: typed }))
      created.assertStatus(201)
      const wish = await db.from('wishes').where('list_id', list).firstOrFail()
      assert.equal(wish.price_cents, cents)
      const page = await pageProps(client, cookies, `/wishes/${wish.id}`)
      assert.equal(page.price.replaceAll(/\s/g, ' '), shown)
    })

  test('WSH-2 a negative or unreadable price is refused on a Wish and on a Variant')
    .with(['-1', '-0,01', 'gratuit', '1e3', '12,345', '1,2,3', '0x10', ',50', 'NaN'])
    .run(async ({ assert, client }, price) => {
      const { send } = await signIn(client, lea)
      const list = await makeList(lea.id)
      const wish = await send('post', `/lists/${list}/wishes`, wishForm({ price }))
      wish.assertStatus(422)
      assert.deepEqual(fields(wish), ['price'])
      const variant = await send(
        'post',
        `/lists/${list}/wishes`,
        wishForm({ variants: [variantForm('A'), variantForm('B', { price })] })
      )
      variant.assertStatus(422)
      assert.deepEqual(fields(variant), ['variants.1.price'])
      assert.deepEqual(await titles(list), [])
    })

  test('WSH-3 a link that is not https is refused on a Wish and on a Variant')
    .with([
      'http://fnac.com/x',
      'HTTP://fnac.com',
      'javascript:alert(1)',
      ' javascript:1',
      'java\nscript:alert(1)',
      'data:text/html,x',
      'ftp://fnac.com',
      'mailto:lea@exemple.fr',
      '//http://fnac.com',
      'https://moi:secret@fnac.com',
      'https://',
      'pas un lien',
    ])
    .run(async ({ assert, client }, link) => {
      const { send } = await signIn(client, lea)
      const list = await makeList(lea.id)
      const wish = await send('post', `/lists/${list}/wishes`, wishForm({ url: link }))
      wish.assertStatus(422)
      assert.deepEqual(fields(wish), ['url'])
      const variant = await send(
        'post',
        `/lists/${list}/wishes`,
        wishForm({ variants: [variantForm('A', { url: link }), variantForm('B')] })
      )
      variant.assertStatus(422)
      assert.deepEqual(fields(variant), ['variants.0.url'])
      if (/^(http|javascript|data):/.test(link))
        assert.equal(wish.body().errors[0].message, protocolMessage)
      assert.deepEqual(await titles(list), [])
    })

  test('WSH-3 a link without a protocol receives https and shows its domain')
    .with([
      ['fnac.com/x', 'https://fnac.com/x', 'fnac.com'] as const,
      ['www.fnac.com/x?a=1#b', 'https://www.fnac.com/x?a=1#b', 'fnac.com'] as const,
      ['HTTPS://Fnac.com/X', 'https://fnac.com/X', 'fnac.com'] as const,
      ['fnac.com:8443/x', 'https://fnac.com:8443/x', 'fnac.com'] as const,
    ])
    .run(async ({ assert, client }, [typed, saved, domain]) => {
      const { cookies, send } = await signIn(client, lea)
      const list = await makeList(lea.id)
      const variants = [variantForm('A', { url: typed }), variantForm('B')]
      const created = await send(
        'post',
        `/lists/${list}/wishes`,
        wishForm({ url: typed, variants })
      )
      created.assertStatus(201)
      const wish = await db.from('wishes').where('list_id', list).firstOrFail()
      assert.equal(wish.url, saved)
      const page = await pageProps(client, cookies, `/wishes/${wish.id}`)
      assert.deepEqual(page.link, { url: saved, domain })
      assert.deepEqual(page.variants[0].link, { url: saved, domain })
    })

  test('WSH-4 one Variant, more than ten or two preferred ones are refused')
    .with([
      [variantForm('Seule')],
      Array.from({ length: 11 }, (_, index) => variantForm(`Version ${index}`)),
      [variantForm('A', { isPreferred: true }), variantForm('B', { isPreferred: true })],
    ])
    .run(async ({ assert, client }, variants) => {
      const { send } = await signIn(client, lea)
      const list = await makeList(lea.id)
      const wish = await makeWish(list, 'Avant')
      const kept = await makeVariants(wish, ['X', 'Y'])
      for (const refused of [
        await send('post', `/lists/${list}/wishes`, wishForm({ variants })),
        await send('put', `/wishes/${wish}`, wishForm({ variants })),
      ]) {
        refused.assertStatus(422)
        assert.deepEqual(fields(refused), ['variants'])
      }
      assert.deepEqual(await titles(list), ['Avant'])
      const rows = await db.from('wish_variants').orderBy('position')
      assert.deepEqual(
        rows.map(({ id }) => id),
        kept
      )
    })

  test('WSH-4 no Variant, two and ten are accepted, with a price range')
    .with([0, 2, 10])
    .run(async ({ assert, client }, count) => {
      const { cookies, send } = await signIn(client, lea)
      const list = await makeList(lea.id)
      const variants = Array.from({ length: count }, (_, index) =>
        variantForm(`Version ${index}`, {
          price: ['42', '59', null][index % 3],
          isPreferred: index === 1,
        })
      )
      const created = await send(
        'post',
        `/lists/${list}/wishes`,
        wishForm({ price: '12', variants })
      )
      created.assertStatus(201)
      const wish = await db.from('wishes').where('list_id', list).firstOrFail()
      const page = await pageProps(client, cookies, `/wishes/${wish.id}`)
      assert.deepEqual(
        page.variants.map((variant: { name: string; preferred: boolean }) => [
          variant.name,
          variant.preferred,
        ]),
        variants.map(({ name, isPreferred }) => [name, isPreferred])
      )
      assert.equal(page.price.replaceAll(/\s/g, ' '), count ? 'de 42 à 59 €' : 'environ 12 €')
    })

  test('The page of a List follows the saved order and shows equal Variant prices as one', async ({
    assert,
    client,
  }) => {
    const { cookies, send } = await signIn(client, lea)
    const list = await makeList(lea.id)
    const first = await makeWish(list, 'A')
    const second = await makeWish(list, 'B')
    await makeVariants(second, ['Rouge', 'Bleu'], { price_cents: 3000 })
    const ordered = await send('put', `/lists/${list}/order`, { wishIds: [second, first] })
    ordered.assertStatus(200)
    const page = await pageProps(client, cookies, `/lists/${list}`)
    const shown = page.wishes.map((wish: { title: string; price: string | null }) => [
      wish.title,
      wish.price?.replaceAll(/\s/g, ' ') ?? null,
    ])
    assert.deepEqual(shown, [
      ['B', 'environ 30 €'],
      ['A', null],
    ])
  })

  test('A Variant needs a visible name of 80 characters at most', async ({ assert, client }) => {
    const { send } = await signIn(client, lea)
    const list = await makeList(lea.id)
    for (const name of [null, ' ', 'a'.repeat(81)]) {
      const variants = [variantForm('A'), { ...variantForm('B'), name }]
      const refused = await send('post', `/lists/${list}/wishes`, wishForm({ variants }))
      refused.assertStatus(422)
      assert.deepEqual(fields(refused), ['variants.1.name'])
    }
    assert.deepEqual(await titles(list), [])
  })

  test('WSH-5 changing a Wish keeps the identifiers of its Variants, adds some and removes others', async ({
    assert,
    client,
  }) => {
    const { send } = await signIn(client, lea)
    const list = await makeList(lea.id)
    const wish = await makeWish(list)
    const [standard, collector, gone] = await makeVariants(wish, ['Standard', 'Collector', 'Autre'])
    await db.from('wish_variants').where('id', standard!).update({ is_preferred: true })
    const saved = await send(
      'put',
      `/wishes/${wish}`,
      wishForm({
        title: 'Coffret',
        isFavorite: true,
        variants: [
          variantForm('Édition collector', { id: collector, price: '59', isPreferred: true }),
          variantForm('Numérotée'),
          variantForm('Standard', { id: standard }),
        ],
      })
    )
    saved.assertStatus(200)
    const rows = await db.from('wish_variants').where('wish_id', wish).orderBy('position')
    assert.deepEqual(
      rows.map((row) => [row.name, row.price_cents, row.is_preferred]),
      [
        ['Édition collector', 5900, 1],
        ['Numérotée', null, 0],
        ['Standard', null, 0],
      ]
    )
    assert.equal(rows[0].id, collector)
    assert.equal(rows[2].id, standard)
    assert.notInclude([standard, collector, gone], rows[1].id)
    const row = await db.from('wishes').where('id', wish).firstOrFail()
    assert.include(row, { title: 'Coffret', is_favorite: 1, position: 0 })

    const emptied = await send('put', `/wishes/${wish}`, wishForm())
    emptied.assertStatus(200)
    assert.lengthOf(await db.from('wish_variants').where('wish_id', wish), 0)
  })

  test('A Variant of another Wish is refused like one that does not exist, and changes nothing', async ({
    assert,
    client,
  }) => {
    const { send } = await signIn(client, lea)
    const list = await makeList(lea.id)
    const wish = await makeWish(list)
    const kept = await makeVariants(wish, ['A', 'B'])
    const [foreign] = await makeVariants(await makeWish(list, 'Autre'), ['Ailleurs', 'C'])
    const answers = []
    for (const id of [foreign, randomUUIDv7()]) {
      const refused = await send(
        'put',
        `/wishes/${wish}`,
        wishForm({ title: 'Volé', variants: [variantForm('X', { id }), variantForm('Y')] })
      )
      refused.assertStatus(422)
      answers.push(refused.body())
    }
    assert.deepEqual(answers[0], answers[1])
    const twice = await send(
      'put',
      `/wishes/${wish}`,
      wishForm({
        variants: [variantForm('X', { id: kept[0] }), variantForm('Y', { id: kept[0] })],
      })
    )
    twice.assertStatus(422)
    assert.deepEqual(await titles(list), ['Théière', 'Autre'])
    const rows = await db.from('wish_variants').orderBy('name').select('name')
    assert.deepEqual(
      rows.map(({ name }) => name),
      ['A', 'Ailleurs', 'B', 'C']
    )
  })

  test('WSH-6 the Recipient and a Manager add, change, reorder, favor and remove a Wish')
    .with([lea, paul])
    .run(async ({ assert, client }, actor) => {
      await signIn(client, lea)
      await signIn(client, paul)
      await appoint(paul.id, lea.id)
      const { cookies, send } = await signIn(client, actor)
      const list = await makeList(lea.id)
      const wish = await makeWish(list, 'Premier')
      const added = await send('post', `/lists/${list}/wishes`, wishForm({ title: 'Second' }))
      added.assertStatus(201)
      const favored = await send('put', `/wishes/${wish}/favorite`, { isFavorite: true })
      favored.assertStatus(200)
      const changed = await send(
        'put',
        `/wishes/${wish}`,
        wishForm({ title: 'Changé', isFavorite: true })
      )
      changed.assertStatus(200)
      const page = await pageProps(client, cookies, `/lists/${list}`)
      assert.deepEqual(
        page.wishes.map((card: { title: string; favorite: boolean }) => [
          card.title,
          card.favorite,
        ]),
        [
          ['Changé', true],
          ['Second', false],
        ]
      )
      const wishIds = page.wishes.map((card: { id: string }) => card.id).reverse()
      const ordered = await send('put', `/lists/${list}/order`, { wishIds })
      ordered.assertStatus(200)
      assert.deepEqual(await titles(list), ['Second', 'Changé'])
      const removed = await send('delete', `/wishes/${wish}`)
      removed.assertStatus(200)
      assert.equal(removed.body().message, 'Souhait retiré.')
      assert.deepEqual(await titles(list), ['Second'])
    })

  test('WSH-6 another member receives 403 and an Account that does not see the List 404')
    .with([[paul, 403] as const, [zoe, 404] as const, [admin, 404] as const])
    .run(async ({ assert, client }, [actor, expected]) => {
      for (const person of [admin, lea, paul, zoe]) await signIn(client, person)
      const { cookies, send } = await signIn(client, actor)
      const family = await makeGroup('Famille', lea.id, paul.id)
      await makeGroup('Pétanque', zoe.id, lea.id)
      const list = await makeList(lea.id, [family])
      const wish = await makeWish(list, 'Avant')
      const other = await makeWish(list, 'Après')
      for (const [method, path, body] of changes(list, wish)) {
        const refused = await send(method, path, body)
        refused.assertStatus(expected)
      }
      assert.deepEqual(await titles(list), ['Avant', 'Après'])
      const kept = await db.from('wishes').where('id', wish).firstOrFail()
      assert.equal(kept.is_favorite, 0)
      const page = await visit(client, cookies, `/wishes/${other}`)
      page.assertStatus(expected === 403 ? 200 : 404)
    })

  test('A hidden Wish answers like a missing or malformed identifier', async ({
    assert,
    client,
  }) => {
    await signIn(client, lea)
    const { cookies, send } = await signIn(client, zoe)
    const list = await makeList(lea.id)
    const answers = []
    for (const [listId, wishId] of [
      [list, await makeWish(list)],
      [randomUUIDv7(), randomUUIDv7()],
      ['mauvais', 'mauvais'],
    ] as const) {
      const responses = [await visit(client, cookies, `/wishes/${wishId}`)]
      for (const [method, path, body] of changes(listId, wishId))
        responses.push(await send(method, path, body))
      answers.push(
        responses.map((response) => {
          response.assertStatus(404)
          return JSON.stringify(response.body()).replaceAll(wishId, 'id')
        })
      )
    }
    assert.deepEqual(answers[0], answers[1])
    assert.deepEqual(answers[0], answers[2])
  })

  test('Without a session every Wish route leads to the login page and changes nothing', async ({
    assert,
    client,
  }) => {
    const { cookies } = await signIn(client, lea)
    const list = await makeList(lea.id)
    const wish = await makeWish(list, 'Avant')
    await db.from('sessions').delete()
    const send = managerApi(client, cookies)
    const page = await client.get(`/wishes/${wish}`).redirects(0)
    page.assertStatus(302)
    page.assertHeader('location', '/login')
    const guest = managerApi(client, sessionCookies(await client.get('/login')))
    for (const [method, path, body] of changes(list, wish)) {
      const refused = await guest(method, path, body)
      refused.assertStatus(302)
      refused.assertHeader('location', '/login')
      const revoked = await send(method, path, body)
      assert.notInclude([200, 201], revoked.status())
    }
    assert.deepEqual(await titles(list), ['Avant'])
  })

  test('An archived List shows its Wishes to the Recipient and refuses every change', async ({
    assert,
    client,
  }) => {
    const { cookies, send } = await signIn(client, lea)
    const reader = await signIn(client, paul)
    const family = await makeGroup('Famille', lea.id, paul.id)
    const list = await makeList(lea.id, [family], { archived: true })
    const wish = await makeWish(list, 'Avant')
    for (const [method, path, body] of changes(list, wish)) {
      const refused = await send(method, path, body)
      refused.assertStatus(409)
      assert.equal(refused.body().message, 'Archivée, en lecture seule')
      const hidden = await reader.send(method, path, body)
      hidden.assertStatus(404)
    }
    const page = await pageProps(client, cookies, `/lists/${list}`)
    assert.deepEqual(
      page.wishes.map((card: { title: string; edit: unknown }) => [card.title, card.edit]),
      [['Avant', null]]
    )
    assert.isNull(page.wishActions)
    const shown = await pageProps(client, cookies, `/wishes/${wish}`)
    assert.isNull(shown.edit)
    const outside = await visit(client, reader.cookies, `/wishes/${wish}`)
    outside.assertStatus(404)
    assert.deepEqual(await titles(list), ['Avant'])
  })

  test('A simple member reads the Wishes without anything about changing them', async ({
    assert,
    client,
  }) => {
    await signIn(client, lea)
    const { cookies } = await signIn(client, paul)
    const family = await makeGroup('Famille', lea.id, paul.id)
    const list = await makeList(lea.id, [family])
    const wish = await makeWish(list, 'Théière', { note: 'La bleue' })
    const page = await pageProps(client, cookies, `/lists/${list}`)
    assert.isNull(page.wishActions)
    assert.isNull(page.wishes[0].edit)
    const detail = await pageProps(client, cookies, `/wishes/${wish}`)
    assert.equal(detail.note, 'La bleue')
    assert.isNull(detail.edit)
    await leaveGroup(paul.id, family)
    const gone = await visit(client, cookies, `/wishes/${wish}`)
    gone.assertStatus(404)
  })

  test('A Manager reads a warning only for a Person who has an Account', async ({
    assert,
    client,
  }) => {
    const { cookies } = await signIn(client, lea)
    const papy = await makePerson('Papy')
    await appoint(lea.id, papy)
    const list = await makeList(papy)
    const warning = async (id: string) => {
      const page = await pageProps(client, cookies, `/lists/${id}`)
      return page.wishActions.warning
    }
    assert.isNull(await warning(list))
    await openAccount(papy)
    assert.equal(
      await warning(list),
      'Papy verra ce souhait. Pour une surprise, utilise « Proposer une surprise ».'
    )
    assert.isNull(await warning(await makeList(lea.id)))
  })

  test('Rights lost while the request is running are checked again before writing')
    .with([0, 1, 2, 3, 4])
    .run(async ({ assert, client }, index) => {
      const { send } = await signIn(client, lea)
      const papy = await makePerson('Papy')
      await appoint(lea.id, papy)
      const list = await makeList(papy)
      const wish = await makeWish(list, 'Avant')
      const handle = AccountMiddleware.prototype.handle
      mock.method(
        AccountMiddleware.prototype,
        'handle',
        function (
          this: AccountMiddleware,
          ctx: Parameters<typeof handle>[0],
          next: Parameters<typeof handle>[1]
        ) {
          return handle.call(this, ctx, async () => {
            await db.from('managers').delete()
            return next()
          })
        }
      )
      try {
        const [method, path, body] = changes(list, wish)[index]!
        const refused = await send(method, path, body)
        refused.assertStatus(404)
        assert.deepEqual(await titles(list), ['Avant'])
        const kept = await db.from('wishes').firstOrFail()
        assert.equal(kept.is_favorite, 0)
      } finally {
        mock.restoreAll()
      }
    })

  test('Lists show their first three pictures and their number of Wishes on every card', async ({
    assert,
    client,
  }) => {
    const { cookies } = await signIn(client, lea)
    const reader = await signIn(client, paul)
    const family = await makeGroup('Famille', lea.id, paul.id)
    const list = await makeList(lea.id, [family])
    const images: string[] = []
    for (const position of [5, 3, 1, 4]) {
      const image = await uploadImage(client, cookies)
      images.push(image)
      await db.from('images').where('id', image).update({ attached_at: new Date().toISOString() })
      await makeWish(list, `Souhait ${position}`, { position, image_id: image })
    }
    await makeWish(list, 'Sans image', { position: 0 })
    const expected = [2, 1, 3].map((index) => `/images/${images[index]}/400`)
    const mine = await pageProps(client, cookies, '/my-lists')
    assert.deepEqual(mine.lists[0].photos, expected)
    assert.equal(mine.lists[0].count, '5 souhaits')
    const { groups } = await pageProps(client, reader.cookies, '/')
    assert.deepEqual(groups[0].people[0].lists[0], { ...mine.lists[0] })
    const empty = await makeList(lea.id, [family])
    const after = await pageProps(client, cookies, '/my-lists')
    const card = after.lists.find(({ id }: { id: string }) => id === empty)
    assert.deepEqual(card.photos, [])
    assert.equal(card.count, '0 souhait')
  })

  test('A form sent again creates a single Wish, and answers the same: {how}')
    .with([{ how: 'one after the other' as const }, { how: 'at the same time' as const }])
    .run(async ({ assert, client }, { how }) => {
      const { cookies, send } = await signIn(client, lea)
      const list = await makeList(lea.id)
      const imageId = await uploadImage(client, cookies)
      const form = { ...wishForm({ imageId }), sendId: randomUUID() }
      const save = () => send('post', `/lists/${list}/wishes`, form).then((answer) => answer)
      const answers =
        how === 'at the same time'
          ? await Promise.all([save(), save(), save()])
          : [await save(), await save()]
      for (const answer of answers) {
        answer.assertStatus(201)
        assert.deepEqual(answer.body(), { message: 'Souhait ajouté.' })
      }
      assert.deepEqual(await titles(list), ['Théière'])
      const upper = { ...form, sendId: form.sendId.toUpperCase() }
      const again = await send('post', `/lists/${list}/wishes`, upper)
      again.assertStatus(201)
      assert.deepEqual(await titles(list), ['Théière'])
      // A new form, or a browser that says nothing of its sendings, adds the same Wish again.
      for (const sendId of [randomUUID(), undefined]) {
        const other = await send('post', `/lists/${list}/wishes`, wishForm({ sendId }))
        other.assertStatus(201)
      }
      assert.deepEqual(await titles(list), ['Théière', 'Théière', 'Théière'])
    })

  test('A sending counts for its Account alone, once accepted, and never opens a List', async ({
    assert,
    client,
  }) => {
    const [owner, other] = [await signIn(client, lea), await signIn(client, paul)]
    const [mine, theirs] = [await makeList(lea.id), await makeList(paul.id)]
    const form = wishForm({ sendId: randomUUID() })
    const refused = await owner.send('post', `/lists/${mine}/wishes`, {
      ...form,
      imageId: randomUUIDv7(),
    })
    refused.assertStatus(422)
    assert.deepEqual(await titles(mine), [])
    const accepted = await owner.send('post', `/lists/${mine}/wishes`, form)
    accepted.assertStatus(201)
    assert.deepEqual(await titles(mine), ['Théière'])
    const hidden = await owner.send('post', `/lists/${theirs}/wishes`, form)
    hidden.assertStatus(404)
    const same = await other.send('post', `/lists/${theirs}/wishes`, form)
    same.assertStatus(201)
    assert.deepEqual(await titles(theirs), ['Théière'])
    const malformed = await owner.send('post', `/lists/${mine}/wishes`, { ...form, sendId: 'x' })
    malformed.assertStatus(422)
    await db.from('lists').where('id', mine).update({ archived_at: new Date().toISOString() })
    const archived = await owner.send('post', `/lists/${mine}/wishes`, form)
    archived.assertStatus(409)
  })

  test('A Wish sent again once a right is lost is refused like a new one: {lost}')
    .with([
      { lost: 'no longer a Manager' as const, status: 403 },
      { lost: 'out of the Group too' as const, status: 404 },
    ])
    .run(async ({ assert, client }, { lost, status }) => {
      await signIn(client, lea)
      const { send } = await signIn(client, paul)
      const rives = await makeGroup('Rives', lea.id, paul.id)
      await appoint(paul.id, lea.id)
      const list = await makeList(lea.id, [rives])
      const form = wishForm({ sendId: randomUUID() })
      const accepted = await send('post', `/lists/${list}/wishes`, form)
      accepted.assertStatus(201)
      await db.from('managers').where('managed_person_id', lea.id).delete()
      if (lost === 'out of the Group too')
        await db.from('group_people').where('person_id', paul.id).delete()
      const again = await send('post', `/lists/${list}/wishes`, form)
      const fresh = await send('post', `/lists/${list}/wishes`, { ...form, sendId: randomUUID() })
      again.assertStatus(status)
      assert.deepEqual([again.status(), again.body()], [fresh.status(), fresh.body()])
      assert.deepEqual(await titles(list), ['Théière'])
    })
})
