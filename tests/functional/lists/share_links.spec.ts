import { mock } from 'node:test'
import { test } from '@japa/runner'
import type { ApiClient, ApiResponse } from '@japa/api-client'
import app from '@adonisjs/core/services/app'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import env from '#start/env'
import { SecrecyService } from '#secrecy/secrecy_service'
import { demoPeople } from '#services/demo_account'
import { cookieJar, enterNeutralView } from '#tests/helpers/browser'
import { appoint, makeGroup, makeList, makePerson, pageProps } from '#tests/helpers/lists'
import { managerSession } from '#tests/helpers/managers'
import { clearPeople, makeReservation } from '#tests/helpers/reservations'
import {
  type Browser,
  expectStatus,
  makeShareLink,
  reply,
  receivedCookies,
  secretsOf,
  sharedPage,
  sharingOf,
} from '#tests/helpers/shares'
import { comparable, makeSurprise, surpriseScene } from '#tests/helpers/surprises'
import { makeImage, makeVariants, makeWish } from '#tests/helpers/wishes'

const [admin, lea, paul, zoe] = demoPeople
const unknown = '019b3f42-8500-7010-8000-00000000dead'
const noLink = `/p/${'A'.repeat(43)}`

const links = () => db.from('share_links').select('id', 'list_id', 'token')
const visitorsOf = (browser: Browser) =>
  Object.keys(browser.cookies()).filter((name) => name.startsWith('gifts-shared-visitor'))
const tokenOf = (link: string | null) => new URL(link!).pathname

/** The List of Léa: Paul reserved the teapot, Papy bought the kettle, and the lamp is free. */
async function givenList(client: ApiClient) {
  const scene = await surpriseScene(client, { name: 'Brumefête' })
  const teapot = await makeWish(scene.list, 'Théière')
  const kettle = await makeWish(scene.list, 'Bouilloire')
  const lamp = await makeWish(scene.list, 'Lampe')
  const [red, green] = await makeVariants(teapot, ['Rouge', 'Verte'])
  await makeReservation(paul.id, teapot, { variantId: red })
  await makeReservation(scene.papy, kettle, { status: 'bought' })
  await makeSurprise(scene.list, paul.id, 'Kaléidoscope')
  return { ...scene, teapot, kettle, lamp, red, green, path: await makeShareLink(scene.list) }
}

const sharedProps = [
  'brand',
  'brandInitial',
  'person',
  'name',
  'pageTitle',
  'owner',
  'date',
  'countdown',
  'wishes',
  'question',
  'answerUrl',
  'secrets',
  'notice',
  'revealed',
  'revealedFor',
  'neutral',
  'labels',
  'wishLabels',
  'accountMarker',
  'errors',
  'networkFailure',
]

/** Every statement a request sends, and how many transactions it opens. */
async function queriesOf(request: () => Promise<unknown>) {
  const { default: emitter } = await import('@adonisjs/core/services/emitter')
  const config = db.getRawConnection('sqlite')!.connection!.config
  const originalDebug = config.debug
  const statements: { sql: string; inTransaction?: boolean }[] = []
  const opened = mock.method(db, 'transaction')
  config.debug = true
  const unsubscribe = emitter.on('db:query', ({ sql, inTransaction }) => {
    statements.push({ sql, inTransaction })
  })
  try {
    await request()
  } finally {
    unsubscribe()
    config.debug = originalDebug
    opened.mock.restore()
  }
  return { statements, transactions: opened.mock.callCount() }
}

test.group('Sharing links', (group) => {
  group.each.setup(async () => {
    await clearPeople()
    await limiter.clear()
    return async () => {
      mock.timers.reset()
      await clearPeople()
    }
  })

  test('SHR-1 the Recipient and a Manager create, see and revoke the one link of a List', async ({
    assert,
    client,
  }) => {
    const { owner, author, list, papy, group: rives } = await surpriseScene(client)
    const theirs = await makeList(papy, [rives])
    for (const [actor, id] of [
      [owner, list],
      [author, theirs],
    ] as const) {
      const url = `/lists/${id}/share-link`
      assert.deepEqual(await sharingOf(client, actor, id), { url, link: null })
      const created = await actor.send('post', url)
      created.assertStatus(200)
      created.assertBody({ message: 'Lien créé.' })
      const { link } = (await sharingOf(client, actor, id))!
      assert.match(link!, /\/p\/[\w-]{43}$/)
      assert.isTrue(link!.startsWith(new URL(env.get('APP_URL')).origin))
      // Asking again keeps the address that was already sent.
      const again = await actor.send('post', url)
      again.assertStatus(200)
      assert.equal((await sharingOf(client, actor, id))!.link, link)

      const revoked = await actor.send('delete', url)
      revoked.assertStatus(200)
      revoked.assertBody({ message: 'Lien désactivé.' })
      assert.isNull((await sharingOf(client, actor, id))!.link)
      assert.lengthOf(await links(), 0)
      await actor.send('post', url)
      assert.notEqual((await sharingOf(client, actor, id))!.link, link)
      await actor.send('delete', url)
    }
  })

  test('SHR-1 two creations at once leave one link', async ({ assert, client }) => {
    const { owner, list } = await surpriseScene(client)
    const answers = await Promise.all(
      [1, 2, 3].map(() => owner.send('post', `/lists/${list}/share-link`))
    )
    assert.deepEqual(
      answers.map((answer) => answer.status()),
      [200, 200, 200]
    )
    assert.lengthOf(await links(), 1)
  })

  test('SHR-1 a member gets 403, who does not see the List gets 404, and neither learns of the link', async ({
    assert,
    client,
  }) => {
    const { boss, owner, author, member, list } = await surpriseScene(client)
    const url = `/lists/${list}/share-link`
    const before = [
      await member.send('post', url),
      await member.send('delete', url),
      await boss.send('post', url),
      await boss.send('delete', url),
    ].map(comparable)
    assert.lengthOf(await links(), 0)
    await makeShareLink(list)
    const after = [
      await member.send('post', url),
      await member.send('delete', url),
      await boss.send('post', url),
      await boss.send('delete', url),
    ].map(comparable)
    assert.deepEqual(
      before.map(({ status }) => status),
      [403, 403, 404, 404]
    )
    assert.deepEqual(after, before)
    assert.lengthOf(await links(), 1)
    const missing = await boss.send('post', `/lists/${unknown}/share-link`)
    assert.deepEqual(comparable(missing), before[2])

    // Paul gives, Zoé only reads: the page tells neither of them.
    for (const reader of [author, member]) {
      const props = await pageProps(client, reader.cookies, `/lists/${list}`)
      assert.isNull(props.share)
      assert.notInclude(JSON.stringify(props), '/p/')
    }
    // Managing the Recipient gives it back, being an Admin does not.
    await appoint(zoe.id, lea.id)
    assert.isNotNull((await sharingOf(client, member, list))!.link)
    await expectStatus(member.send('delete', url), 200)
    assert.isNull((await sharingOf(client, owner, list))!.link)
    const signedOut = cookieJar(client)
    await signedOut.send('get', '/login')
    for (const method of ['post', 'delete'] as const) {
      const refused = await signedOut.send(method, url)
      refused.assertStatus(302)
      refused.assertHeader('location', '/login')
    }
    assert.lengthOf(await links(), 0)
  })

  test('SHR-1 the neutral view and an archived List say nothing of the link', async ({
    assert,
    client,
  }) => {
    const { owner, author, papy, group: rives } = await surpriseScene(client)
    const theirs = await makeList(papy, [rives])
    await makeShareLink(theirs)
    const browser = await enterNeutralView(client, author.cookies, `/lists/${theirs}`)
    const neutral = await pageProps(client, browser, `/lists/${theirs}?view=neutral`)
    assert.isNull(neutral.share)
    assert.notInclude(JSON.stringify(neutral), '/p/')

    const old = await makeList(lea.id, [rives], { archived: true })
    await makeShareLink(old)
    const archived = await pageProps(client, owner.cookies, `/lists/${old}`)
    assert.isNull(archived.share)
    assert.notInclude(JSON.stringify(archived), '/p/')
    for (const method of ['post', 'delete'] as const)
      await expectStatus(owner.send(method, `/lists/${old}/share-link`), 409)
  })

  test('SHR-1 a Manager neither creates nor revokes the link in the neutral view', async ({
    assert,
    client,
  }) => {
    const { owner, author, member, papy, list, group: rives } = await surpriseScene(client)
    const theirs = await makeList(papy, [rives])
    const url = `/lists/${theirs}/share-link`
    const neutral = await enterNeutralView(client, author.cookies, `/lists/${theirs}`)
    const refuse = async (method: 'post' | 'delete') => {
      const refused = await cookieJar(client, neutral).send(method, url)
      refused.assertStatus(409)
      refused.assertBody({
        message: 'La vue neutre est activée dans ce navigateur : rien n’a changé.',
      })
    }
    await refuse('post')
    assert.lengthOf(await links(), 0)
    await makeShareLink(theirs)
    await refuse('delete')
    assert.lengthOf(await links(), 1)

    // The right comes first, and the Recipient has nothing to hide from themself.
    const zoes = cookieJar(
      client,
      await enterNeutralView(client, member.cookies, `/lists/${theirs}`)
    )
    await expectStatus(zoes.send('post', url), 403)
    await expectStatus(zoes.send('delete', `/lists/${unknown}/share-link`), 404)
    const leas = cookieJar(client, await enterNeutralView(client, owner.cookies, '/gifts'))
    await expectStatus(leas.send('post', `/lists/${list}/share-link`), 200)
    await expectStatus(leas.send('delete', `/lists/${list}/share-link`), 200)
  })

  test('SHR-2 before any answer the page asks the question and holds no Secret', async ({
    assert,
    client,
  }) => {
    const { path, papy } = await givenList(client)
    const browser = cookieJar(client)
    const props = await sharedPage(client, browser, path)
    assert.equal(props.question.text, 'Cette liste est pour Orcelin. C’est toi ?')
    assert.isNull(props.secrets)
    assert.isNull(props.revealed)
    // Whatever joins these reaches someone without Account: `docs/secrecy.md` comes first.
    assert.sameMembers(Object.keys(props), sharedProps)
    // The same words on every page, which speak of the network alone.
    assert.equal(props.networkFailure, 'Pas de connexion. Réessaie dans un instant')
    const html = await browser.send('get', path)
    html.assertStatus(200)
    assert.include(html.text(), 'Cette liste est pour Orcelin.')
    for (const text of [html.text(), JSON.stringify(props)])
      assert.notMatch(text, /Déjà réservé|Brumétoile|Ondéliane|Papy|Kaléidoscope|Rives|surprise/i)
    assert.notInclude(html.text(), papy)
  })

  test('SHR-3 after « Non » a reserved and a bought Wish read alike, without any name', async ({
    assert,
    client,
  }) => {
    const { path, teapot, kettle, red } = await givenList(client)
    const browser = cookieJar(client)
    const answered = await reply(browser, path, 'no')
    answered.assertStatus(204)
    assert.equal(answered.text(), '')
    const props = await sharedPage(client, browser, path)
    assert.isNull(props.question)
    assert.deepEqual(props.secrets, { taken: [teapot, kettle] })
    // The Variant is part of the Wish, but nothing tells that it is the one chosen.
    const { wishes, ...rest } = props
    assert.notInclude(JSON.stringify(rest), red)
    assert.sameMembers(
      [...new Set(wishes.flatMap((wish: object) => Object.keys(wish)))],
      [
        'id',
        'title',
        'price',
        'favorite',
        'received',
        'image',
        'largeImage',
        'note',
        'link',
        'variants',
      ]
    )
    const html = await browser.send('get', path)
    // Two notes on screen, and the label in the props.
    assert.lengthOf(html.text().match(/Déjà réservé/g)!, 3)
    for (const text of [html.text(), JSON.stringify(props)])
      assert.notMatch(text, /Brumétoile|Ondéliane|Papy|Rives|Kaléidoscope|surprise|acheté|bought/i)
  })

  test('SHR-4 « Oui » leaves the page of the neutral view, without the question', async ({
    assert,
    client,
  }) => {
    const { path } = await givenList(client)
    const browser = cookieJar(client)
    const { question, ...before } = await sharedPage(client, browser, path)
    assert.isNotNull(question)
    await expectStatus(reply(browser, path, 'yes'), 204)
    const { question: gone, ...after } = await sharedPage(client, browser, path)
    assert.isNull(gone)
    assert.deepEqual(after, before)
    // Nothing takes the most careful answer back, not even a « Non » sent before and handled late.
    await expectStatus(browser.send('post', `${path}/answer`, { answer: 'no' }), 204)
    assert.isNull(await secretsOf(client, browser, path))
  })

  test('SHR-4 an unknown answer changes nothing', async ({ assert, client }) => {
    const { path } = await givenList(client)
    const browser = cookieJar(client)
    for (const answer of ['No', '', null, true, ['no'], { no: true }]) {
      await expectStatus(reply(browser, path, answer), 204)
      const props = await sharedPage(client, browser, path)
      assert.isNotNull(props.question)
      assert.isNull(props.secrets)
    }
  })

  test('SHR-5 the answer lasts an hour from the moment it is given, whatever the visits', async ({
    assert,
    client,
  }) => {
    const { path } = await givenList(client)
    const browser = cookieJar(client)
    mock.timers.enable({ apis: ['Date'], now: Date.now() })
    await reply(browser, path, 'no')
    for (const minutes of [20, 20, 19]) {
      mock.timers.tick(minutes * 60_000)
      assert.isNotNull(await secretsOf(client, browser, path))
    }
    // Neither the visits nor the same answer again have made it last.
    await expectStatus(browser.send('post', `${path}/answer`, { answer: 'no' }), 204)
    const kept = browser.cookies()
    mock.timers.tick(60_000)
    assert.notProperty(browser.cookies(), 'gifts-shared-view')
    const props = await sharedPage(client, browser, path)
    assert.isNull(props.secrets)
    assert.isNotNull(props.question)
    // The server decides: cookies kept too long change nothing.
    const kepts = cookieJar(client, kept)
    assert.isNull(await secretsOf(client, kepts, path))
  })

  test('SHR-5 the same « Oui » again does not make the first one last', async ({
    assert,
    client,
  }) => {
    const { path } = await givenList(client)
    const browser = cookieJar(client)
    const question = async () => {
      const props = await sharedPage(client, browser, path)
      return props.question
    }
    mock.timers.enable({ apis: ['Date'], now: Date.now() })
    await reply(browser, path, 'yes')
    mock.timers.tick(59 * 60_000)
    // As the page does once its session is over: read again, then answer.
    assert.isNull(await question())
    await expectStatus(browser.send('post', `${path}/answer`, { answer: 'yes' }), 204)
    assert.isNull(await question())
    mock.timers.tick(60_000)
    assert.isNotNull(await question())
    // Another one after its hour starts an hour of its own.
    await reply(browser, path, 'yes')
    mock.timers.tick(59 * 60_000)
    assert.isNull(await question())
    mock.timers.tick(60_000)
    assert.isNotNull(await question())
  })

  test('SHR-5 « Oui » hides until its very end: {what} in its last second')
    .with([
      { what: 'a « Non »', answer: 'no', names: 1, late: false },
      { what: 'a « Non » of a browser with two names', answer: 'no', names: 2, late: false },
      { what: 'a « Non » under the other name only', answer: 'no', names: 2, late: true },
      { what: 'another « Oui »', answer: 'yes', names: 1, late: false },
      { what: 'another « Oui » of a browser with two names', answer: 'yes', names: 2, late: false },
    ])
    .run(async ({ assert, client }, { answer, names, late }) => {
      const { path } = await givenList(client)
      const browser = cookieJar(client)
      const other = cookieJar(client)
      const [first, second] = [await browser.ask('get', path), await browser.ask('get', path)]
      browser.receive(first)
      other.receive(second)
      mock.timers.enable({ apis: ['Date'], now: Date.now() })
      await reply(browser, path, 'yes')
      if (names === 2) browser.receive(second)
      assert.lengthOf(visitorsOf(browser), names)
      mock.timers.tick(59 * 60_000)
      const sender = late ? other : browser
      await sharedPage(client, sender, path)
      mock.timers.tick(59_500)
      await expectStatus(sender.send('post', `${path}/answer`, { answer }), 204)
      const props = await sharedPage(client, browser, path)
      assert.isNull(props.secrets)
      assert.isNull(props.question)
      if (late) return
      // Nor did it start another hour.
      mock.timers.tick(500)
      const over = await sharedPage(client, browser, path)
      assert.isNull(over.secrets)
      assert.isNotNull(over.question)
    })

  test('SHR-5 the answer is worth for one link and one browser only', async ({
    assert,
    client,
  }) => {
    const { owner, path, list, group: rives } = await givenList(client)
    const other = await makeList(lea.id, [rives], { name: 'Autre fête' })
    await makeReservation(paul.id, await makeWish(other, 'Canne'))
    const otherPath = await makeShareLink(other)
    const browser = cookieJar(client)
    await reply(browser, path, 'no')
    assert.isNotNull(await secretsOf(client, browser, path))
    // This jar sends every cookie to every address: the server alone tells the links apart.
    const props = await sharedPage(client, browser, otherPath)
    assert.isNull(props.secrets)
    assert.isNotNull(props.question)
    assert.isNull(await secretsOf(client, cookieJar(client), path))

    await owner.send('delete', `/lists/${list}/share-link`)
    await owner.send('post', `/lists/${list}/share-link`)
    const renewed = tokenOf((await sharingOf(client, owner, list))!.link)
    const again = await sharedPage(client, browser, renewed)
    assert.isNull(again.secrets)
    assert.isNotNull(again.question)
  })

  test('SHR-5 « Cacher les réservations » ends the answer at once, whatever arrives late', async ({
    assert,
    client,
  }) => {
    const { path } = await givenList(client)
    const browser = cookieJar(client)
    await reply(browser, path, 'no')
    const { revealed } = await sharedPage(client, browser, path)
    assert.include(browser.cookies(), { 'gifts-shared-view': revealed })
    const late = await browser.ask('get', path)
    await expectStatus(browser.send('post', `${path}/answer`, { answer: 'hide' }), 204)
    assert.notProperty(browser.cookies(), 'gifts-shared-view')
    browser.receive(late)
    // The late page has brought its own permission back: the other cookie still forbids it.
    assert.include(browser.cookies(), { [`gifts-shared-ended-${revealed}`]: '1' })
    const props = await sharedPage(client, browser, path)
    assert.isNull(props.secrets)
    assert.isNotNull(props.question)
    assert.notProperty(browser.cookies(), 'gifts-shared-view')
    // A new « Non » is another entry, which the former end does not touch.
    await reply(browser, path, 'no')
    const next = await sharedPage(client, browser, path)
    assert.isNotNull(next.secrets)
    assert.notEqual(next.revealed, revealed)
    assert.notProperty(browser.cookies(), `gifts-shared-ended-${next.revealed}`)
  })

  test('SHR-5 two first visits at once lose no « Oui »', async ({ assert, client }) => {
    const { path } = await givenList(client)
    const browser = cookieJar(client)
    const [first, second] = [await browser.ask('get', path), await browser.ask('get', path)]
    browser.receive(first)
    await expectStatus(browser.send('post', `${path}/answer`, { answer: 'yes' }), 204)
    browser.receive(second)
    const settled = await sharedPage(client, browser, path)
    assert.isNull(settled.question)
    // From the page that came last, which still asks.
    await expectStatus(browser.send('post', `${path}/answer`, { answer: 'no' }), 204)
    const props = await sharedPage(client, browser, path)
    assert.isNull(props.secrets)
    assert.isNull(props.question)
    assert.lengthOf(visitorsOf(browser), 2)
  })

  test('SHR-5 two first visits at once hide every answer', async ({ assert, client }) => {
    const { path } = await givenList(client)
    const browser = cookieJar(client)
    const [first, second] = [await browser.ask('get', path), await browser.ask('get', path)]
    browser.receive(first)
    await browser.send('post', `${path}/answer`, { answer: 'no' })
    browser.receive(second)
    assert.isNotNull(await secretsOf(client, browser, path))
    await browser.send('post', `${path}/answer`, { answer: 'hide' })
    assert.isNull(await secretsOf(client, browser, path))
    await browser.send('post', `${path}/answer`, { answer: 'no' })
    assert.isNotNull(await secretsOf(client, browser, path))
    await browser.send('post', `${path}/answer`, { answer: 'yes' })
    assert.isNull(await secretsOf(client, browser, path))
    assert.isNull(await db.from('sessions').whereNotNull('revealed_entry').first())
  })

  test('SHR-5 a « Non » still on its way when « Oui » comes reveals nothing', async ({
    assert,
    client,
  }) => {
    const { path } = await givenList(client)
    const browser = cookieJar(client)
    const [first, second] = [await browser.ask('get', path), await browser.ask('get', path)]
    browser.receive(first)
    const early = cookieJar(client)
    early.receive(second)
    browser.receive(second)
    await browser.send('post', `${path}/answer`, { answer: 'yes' })
    // Sent before the browser had its other name.
    await expectStatus(early.send('post', `${path}/answer`, { answer: 'no' }), 204)
    const props = await sharedPage(client, browser, path)
    assert.isNull(props.secrets)
    assert.isNull(props.question)
  })

  test('SHR-5 « Cacher » ends a page the browser has yet to receive', async ({
    assert,
    client,
  }) => {
    const { path } = await givenList(client)
    const browser = cookieJar(client)
    await reply(browser, path, 'no')
    const late = await browser.ask('get', path)
    await browser.send('post', `${path}/answer`, { answer: 'hide' })
    browser.receive(late)
    const entry = browser.cookies()['gifts-shared-view']
    assert.isString(entry)
    assert.property(browser.cookies(), `gifts-shared-ended-${entry}`)
  })

  test('SHR-5 « Cacher » from an old page leaves a « Oui » in place', async ({
    assert,
    client,
  }) => {
    const { path } = await givenList(client)
    const browser = cookieJar(client)
    for (const answer of ['no', 'yes', 'hide', 'no']) await reply(browser, path, answer)
    const props = await sharedPage(client, browser, path)
    assert.isNull(props.secrets)
    assert.isNull(props.question)
  })

  test('SHR-5 what the browser says is over is not shown, though the server never heard of it', async ({
    assert,
    client,
  }) => {
    const { path } = await givenList(client)
    const browser = cookieJar(client)
    await reply(browser, path, 'no')
    const { revealed } = await sharedPage(client, browser, path)
    // What the page keeps on « Cacher les réservations » without a network.
    const offline = cookieJar(client, {
      ...browser.cookies(),
      [`gifts-shared-ended-${revealed}`]: '1',
    })
    const props = await sharedPage(client, offline, path)
    assert.isNull(props.secrets)
    assert.isNull(props.revealed)
    assert.isNotNull(props.question)
    await reply(offline, path, 'no')
    const next = await sharedPage(client, offline, path)
    assert.isNotNull(next.secrets)
    assert.notEqual(next.revealed, revealed)
  })

  test('SHR-5 the page says how long it may stay on screen, and never too long', async ({
    assert,
    client,
  }) => {
    const { path } = await givenList(client)
    const browser = cookieJar(client)
    mock.timers.enable({ apis: ['Date'], now: Date.now() })
    const before = await sharedPage(client, browser, path)
    assert.isNull(before.revealedFor)
    await reply(browser, path, 'no')
    mock.timers.tick(40 * 60_000)
    const { revealedFor } = await sharedPage(client, browser, path)
    assert.isAbove(revealedFor, 19 * 60_000)
    assert.isAtMost(revealedFor, 20 * 60_000)
    mock.timers.tick(revealedFor)
    assert.isNull(await secretsOf(client, browser, path))
  })

  test('SHR-5 an answer without the identifier of a browser is not kept', async ({
    assert,
    client,
  }) => {
    const { path } = await givenList(client)
    const browser = cookieJar(client)
    await browser.send('get', path)
    browser.forget(visitorsOf(browser))
    await expectStatus(browser.send('post', `${path}/answer`, { answer: 'no' }), 204)
    assert.isNull(await secretsOf(client, browser, path))
    browser.forget(visitorsOf(browser))
    const forged = { ...browser.cookies(), 'gifts-shared-visitor-x': '1' }
    const other = cookieJar(client, forged)
    await expectStatus(other.send('post', `${path}/answer`, { answer: 'no' }), 204)
    assert.isNull(await secretsOf(client, other, path))
  })

  test('SHR-5 a page and an answer each read and write in one transaction', async ({
    assert,
    client,
  }) => {
    const { path, boss } = await givenList(client)
    const browser = cookieJar(client)
    await reply(browser, path, 'no')
    const reads = [
      () => browser.send('get', path),
      () => cookieJar(client, boss.cookies).send('get', path),
    ]
    for (const read of reads) {
      const { statements, transactions } = await queriesOf(read)
      assert.equal(transactions, 1)
      const about = statements.filter(({ sql }) => /share_links|revealed_entry|reserv/.test(sql))
      assert.match(about.at(-1)!.sql, /reservations/)
      assert.isTrue(about.every(({ inTransaction }) => inTransaction))
    }
    const { statements, transactions } = await queriesOf(() =>
      browser.send('post', `${path}/answer`, { answer: 'hide' })
    )
    assert.equal(transactions, 1)
    // The write lock comes first: a revocation is entirely before or after.
    assert.match(statements[0]!.sql, /^update\b/i)
    assert.isTrue(statements.every(({ inTransaction }) => inTransaction))
  })

  test('SHR-6 the Recipient and who sees the List are sent to its page, other Accounts read it as after « Non »', async ({
    assert,
    client,
  }) => {
    const { boss, owner, author, member, list, path, teapot, kettle } = await givenList(client)
    const image = await makeImage(lea.id)
    await db.from('wishes').where('id', teapot).update({ image_id: image })
    for (const { cookies } of [owner, author, member]) {
      const page = await client.get(path).cookies(cookies).redirects(0)
      page.assertStatus(302)
      page.assertHeader('location', `/lists/${list}`)
      const picture = await client.get(`${path}/images/${image}/400`).cookies(cookies).redirects(0)
      picture.assertStatus(302)
      picture.assertHeader('location', `/images/${image}/400`)
    }
    // Answering « Non » gives nothing to who is known.
    for (const { cookies } of [owner, member]) {
      const guest = cookieJar(client)
      await guest.send('get', path)
      const known = cookieJar(client, { ...guest.cookies(), ...cookies })
      await expectStatus(known.send('post', `${path}/answer`, { answer: 'no' }), 204)
      await expectStatus(known.send('get', path), 302)
      // Nor to the same browser once signed out.
      assert.isNull(await secretsOf(client, guest, path))
      await expectStatus(known.send('get', `${path}/images/${image}/399`), 404)
    }
    assert.isNull(await db.from('sessions').whereNotNull('share_link_id').first())

    // The Admin is in none of their Groups.
    const browser = cookieJar(client, boss.cookies)
    const props = await sharedPage(client, browser, path)
    assert.isNull(props.question)
    assert.deepEqual(props.secrets, { taken: [teapot, kettle] })
    assert.notMatch(JSON.stringify(props), /Brumétoile|Papy|Rives|Kaléidoscope/)
    assert.notInclude(JSON.stringify(props), admin.name)
    const picture = await browser.send('get', `${path}/images/${image}/400`)
    picture.assertStatus(200)
    // Managing the Recipient makes the List theirs to see.
    await appoint(admin.id, lea.id)
    const onward = await browser.send('get', path)
    onward.assertHeader('location', `/lists/${list}`)
  })

  test('SHR-6 the neutral view of another Account is not opened by the link', async ({
    assert,
    client,
  }) => {
    const { boss, member, list, path } = await givenList(client)
    const own = await makeList(admin.id)
    const theirs = await makePerson('Mamie')
    await appoint(admin.id, theirs)
    const watched = await makeList(theirs)
    assert.isString(own)
    const browser = await enterNeutralView(client, boss.cookies, `/lists/${watched}`)
    const jar = cookieJar(client, browser)
    const props = await sharedPage(client, jar, path)
    assert.isNull(props.secrets)
    assert.isNull(props.question)
    assert.deepEqual(props.neutral, { active: true })
    const zoes = await enterNeutralView(client, member.cookies, `/lists/${list}`)
    const { path: landed } = await cookieJar(client, zoes).open(path)
    assert.equal(landed, `/lists/${list}?view=neutral`)
  })

  test('SHR-6 a Guest who signs in no longer reads their answer', async ({ assert, client }) => {
    const { path, owner, list } = await givenList(client)
    const browser = cookieJar(client)
    await reply(browser, path, 'no')
    const signedIn = cookieJar(client, { ...browser.cookies(), ...owner.cookies })
    const { path: landed } = await signedIn.open(path)
    assert.equal(landed, `/lists/${list}`)
  })

  test('SHR-6 an Account that opens the link takes back what this browser was shown')
    .with([{ who: 'owner' as const }, { who: 'member' as const }, { who: 'boss' as const }])
    .run(async ({ assert, client }, { who }) => {
      const scene = await givenList(client)
      const { path } = scene
      const guest = cookieJar(client)
      await reply(guest, path, 'no')
      const { revealed } = await sharedPage(client, guest, path)
      assert.isString(revealed)
      // The page revealed again just before arrives after everything else.
      const late = await guest.ask('get', path)
      const signedIn = cookieJar(client, { ...guest.cookies(), ...scene[who].cookies })
      await signedIn.send('get', path)
      const kept = Object.entries(signedIn.cookies()).filter(
        ([name]) => !(name in scene[who].cookies)
      )
      const signedOut = cookieJar(client, Object.fromEntries(kept))
      assert.notProperty(signedOut.cookies(), 'gifts-shared-view')
      signedOut.receive(late)
      assert.include(signedOut.cookies(), { [`gifts-shared-ended-${revealed}`]: '1' })
      const props = await sharedPage(client, signedOut, path)
      assert.isNull(props.secrets)
      assert.isNotNull(props.question)
      assert.isNull(await db.from('sessions').whereNotNull('revealed_entry').first())
    })

  test('SHR-6 an Account that opens the link leaves a « Oui » in place', async ({
    assert,
    client,
  }) => {
    const { path, owner } = await givenList(client)
    const guest = cookieJar(client)
    await reply(guest, path, 'yes')
    await cookieJar(client, { ...guest.cookies(), ...owner.cookies }).send('get', path)
    await guest.send('post', `${path}/answer`, { answer: 'no' })
    const props = await sharedPage(client, guest, path)
    assert.isNull(props.secrets)
    assert.isNull(props.question)
  })

  test('SHR-6 the way to the List stays neutral when the address asks for it', async ({
    assert,
    client,
  }) => {
    const { owner, member, boss, list, path } = await givenList(client)
    for (const query of ['?view=neutral', '?view', '?view=x', '?a=1&view=']) {
      for (const { cookies } of [owner, member]) {
        const answer = await client
          .get(path + query)
          .cookies(cookies)
          .redirects(0)
        answer.assertStatus(302)
        answer.assertHeader('location', `/lists/${list}?view=neutral`)
      }
      // Who does not see the List stays here, where the same words hide the same things.
      assert.isNull(await secretsOf(client, cookieJar(client, boss.cookies), path + query))
    }
    assert.isNotNull(await secretsOf(client, cookieJar(client, boss.cookies), path))
  })

  test('SHR-7 a dead link answers {who} like one that never was, on every route')
    .with([
      { who: 'a Guest', signed: null },
      { who: 'the Recipient', signed: 'owner' as const },
      { who: 'a member', signed: 'member' as const },
      { who: 'an Admin', signed: 'boss' as const },
    ])
    .run(async ({ assert, client }, { signed }) => {
      const scene = await givenList(client)
      const image = await makeImage(lea.id)
      const wish = async (list: string) => makeWish(list, 'Vase', { image_id: image })
      await wish(scene.list)
      const archived = await makeList(lea.id, [scene.group])
      await wish(archived)
      const deleted = await makeList(lea.id, [scene.group])
      await wish(deleted)
      const [old, lost] = [await makeShareLink(archived), await makeShareLink(deleted)]
      // They answered while the links were alive.
      const guests = cookieJar(client)
      if (!signed) {
        for (const path of [old, lost, scene.path]) await reply(guests, path, 'no')
        await sharedPage(client, guests, scene.path)
      }
      await db.from('lists').where('id', archived).update({ archived_at: '2026-01-01' })
      await scene.owner.send('delete', `/lists/${deleted}`)
      await scene.owner.send('delete', `/lists/${scene.list}/share-link`)
      const browser = signed ? cookieJar(client, scene[signed].cookies) : guests
      await browser.send('get', '/login')

      // Each address is asked for by the same browser, with the same cookies, at the same instant.
      mock.timers.enable({ apis: ['Date'], now: Date.now() })
      const cookies = browser.cookies()
      if (!signed) assert.property(cookies, 'gifts-shared-view')
      const ask = async (path: string) => {
        const same = cookieJar(client, cookies)
        const answer = await same.ask('post', `${path}/answer`, { answer: 'no' })
        const picture = await same.ask('get', `${path}/images/${image}/400`)
        const page = await same.ask('get', path)
        for (const response of [answer, picture, page]) {
          response.assertStatus(404)
          response.assertHeader('referrer-policy', 'no-referrer')
          response.assertHeader('cache-control', 'private, no-store')
          response.assertHeader('x-robots-tag', 'noindex, nofollow')
        }
        assert.include(page.text(), 'Page introuvable')
        assert.notInclude(page.text(), 'Brumefête')
        return [answer, picture, page].map((response) => {
          const { headers, ...rest } = comparable(response)
          // The count of requests of this browser goes down whatever it asks.
          delete headers['x-ratelimit-remaining']
          return { ...rest, headers, cookies: receivedCookies(response) }
        })
      }
      const never = await ask(noLink)
      for (const path of [scene.path, old, lost, '/p/x', `/p/${unknown}`, `${noLink}A`])
        assert.deepEqual(await ask(path), never, path)
      // Whoever asks reads the same page.
      const strangers = await cookieJar(client).send('get', noLink)
      assert.equal(never[2]!.body, comparable(strangers).body)
    })

  test('SHR-8 a Guest writes nothing but their answer', async ({ assert, client }) => {
    const { path, list, teapot } = await givenList(client)
    const tables = ['lists', 'wishes', 'reservations', 'surprises', 'images', 'share_links']
    const state = async () => {
      const rows = []
      for (const table of tables) rows.push(await db.from(table).orderBy('id'))
      return JSON.stringify(rows)
    }
    const before = await state()
    const sessions = async () => {
      const rows = await db.from('sessions').whereNotNull('share_link_id')
      return rows.length
    }
    const browser = cookieJar(client)
    await reply(browser, path, 'no')
    assert.equal(await sessions(), 1)
    for (const [method, url] of [
      ['post', `/lists/${list}/share-link`],
      ['delete', `/lists/${list}/share-link`],
      ['put', `/lists/${list}`],
      ['delete', `/lists/${list}`],
      ['post', `/lists/${list}/wishes`],
      ['post', `/lists/${list}/surprises`],
      ['post', `/wishes/${teapot}/reservation`],
      ['put', `/wishes/${teapot}`],
      ['delete', `/wishes/${teapot}`],
      ['post', '/images'],
    ] as const) {
      const refused = await browser.send(method, url, { title: 'A', name: 'A' })
      assert.oneOf(refused.status(), [302, 303, 401], url)
      if (refused.status() !== 401) refused.assertHeader('location', '/login')
    }
    for (const method of ['post', 'put', 'delete'] as const)
      await expectStatus(browser.send(method, path), 404)
    assert.equal(await state(), before)
    // Reading leaves no trace, and hiding removes the only one.
    await sharedPage(client, browser, path)
    await sharedPage(client, cookieJar(client), path)
    assert.equal(await sessions(), 1)
    await browser.send('post', `${path}/answer`, { answer: 'hide' })
    assert.equal(await sessions(), 0)
  })

  test('SHR-8 an answer without the token of its session is refused, and nothing is kept', async ({
    assert,
    client,
  }) => {
    const { path } = await givenList(client)
    const browser = cookieJar(client)
    await browser.send('get', path)
    browser.forget(['XSRF-TOKEN'])
    const refused = await client
      .post(`${path}/answer`)
      .cookies(browser.cookies())
      .accept('json')
      .redirects(0)
      .json({ answer: 'no' })
    refused.assertStatus(403)
    refused.assertHeader('referrer-policy', 'no-referrer')
    assert.isNull(await secretsOf(client, browser, path))
  })

  test('SHR-9 the link gives the pictures of the current Wishes of its List, and no other', async ({
    assert,
    client,
  }) => {
    const { owner, list, path, teapot, red, group: rives } = await givenList(client)
    const make = () => makeImage(paul.id)
    const [shown, variant, surprise, kept, elsewhere, removed] = [
      await make(),
      await make(),
      await make(),
      await make(),
      await make(),
      await make(),
    ]
    await db.from('wishes').where('id', teapot).update({ image_id: shown })
    await db.from('wish_variants').where('id', red).update({ image_id: variant })
    await makeSurprise(list, paul.id, 'Boussole', { image_id: surprise })
    const gone = await makeWish(list, 'Panier', { image_id: removed })
    await makeReservation(paul.id, gone, {}, { imageId: kept })
    const other = await makeList(lea.id, [rives])
    await makeWish(other, 'Vase', { image_id: elsewhere })
    await makeShareLink(other)
    const browser = cookieJar(client)
    const get = (id: string, size: string | number) =>
      browser.send('get', `${path}/images/${id}/${size}`)
    const before = await sharedPage(client, browser, path)
    const wish = before.wishes.find(({ id }: { id: string }) => id === teapot)
    assert.equal(wish.image, `${path}/images/${shown}/400`)
    assert.equal(wish.largeImage, `${path}/images/${shown}/1200`)
    assert.include(
      wish.variants.map(({ image }: { image: string | null }) => image),
      `${path}/images/${variant}/400`
    )
    await expectStatus(get(removed, 400), 200)
    await owner.send('delete', `/wishes/${gone}`)
    for (const answer of ['', 'no']) {
      if (answer) await reply(browser, path, answer)
      for (const id of [shown, variant])
        for (const size of [400, 1200]) {
          const picture = await get(id, size)
          picture.assertStatus(200)
          picture.assertHeader('content-type', 'image/webp')
          picture.assertHeader('referrer-policy', 'no-referrer')
          picture.assertHeader('cache-control', 'private, no-store')
          picture.assertHeader('x-robots-tag', 'noindex, nofollow')
          assert.notProperty(picture.headers(), 'x-ratelimit-limit')
        }
      const refused = comparable(await get(unknown, 400))
      assert.equal(refused.status, 404)
      for (const id of [surprise, kept, elsewhere, removed, 'x'])
        for (const size of [400, 1200])
          assert.deepEqual(comparable(await get(id, size)), refused, `${id} ${size}`)
      for (const size of ['800', 'original', '400.webp', '0400'])
        assert.deepEqual(comparable(await get(shown, size)), refused, size)
    }
    await owner.send('delete', `/lists/${list}/share-link`)
    for (const id of [shown, variant]) await expectStatus(get(id, 400), 404)
  })

  test('SHR-10 the preview holds the two names only, and no address leaves the page', async ({
    assert,
    client,
  }) => {
    const { path, teapot } = await givenList(client)
    await db
      .from('wishes')
      .where('id', teapot)
      .update({ image_id: await makeImage(lea.id), url: 'https://exemple.test/theiere' })
    // A messenger keeps no cookie and runs no script.
    const page = await client.get(path).accept('html')
    page.assertStatus(200)
    page.assertHeader('referrer-policy', 'no-referrer')
    page.assertHeader('x-robots-tag', 'noindex, nofollow')
    page.assertHeader('cache-control', 'private, no-store')
    const head = page.text().split('</head>')[0]!
    const metas = [...head.matchAll(/<meta ([^>]*)>/g)].map(([, meta]) => meta!)
    const previews = metas.filter((meta) => /og:|twitter:|description/.test(meta))
    assert.lengthOf(previews, 1)
    assert.match(previews[0]!, /property="og:title"/)
    assert.match(previews[0]!, /content="Brumefête d’Orcelin"/)
    assert.match(head, /<title[^>]*>Brumefête d’Orcelin<\/title>/)
  })

  test('SHR-10 a page and an answer count in the same limit, which says nothing of the link', async ({
    assert,
    client,
  }) => {
    const { path } = await givenList(client)
    const guest = () => client.get(path).redirects(0)
    const first = await guest()
    first.assertHeader('x-ratelimit-limit', '60')
    for (let page = 1; page < 60; page++) await client.get(noLink).redirects(0)
    const refused = await guest()
    refused.assertStatus(429)
    refused.assertHeader('referrer-policy', 'no-referrer')
    refused.assertHeader('cache-control', 'private, no-store')
    assert.notInclude(refused.text(), 'Brumefête')
    const unknownToo = await client.get(noLink).redirects(0)
    assert.equal(comparable(unknownToo).body, comparable(refused).body)
  })

  test('SUR-8 a Surprise never shows by the link, whatever the answer', async ({
    assert,
    client,
  }) => {
    const { list, path, boss } = await givenList(client)
    const given = await makeSurprise(list, zoe.id, 'Boussole', { note: 'Gravée', price_cents: 999 })
    await makeReservation(paul.id, given)
    const browser = cookieJar(client)
    const readers = [browser, cookieJar(client, boss.cookies)]
    const texts: string[] = []
    const read = async (reader: typeof browser) => {
      const props = await sharedPage(client, reader, path)
      const opened = await reader.send('get', path)
      texts.push(JSON.stringify(props), opened.text())
    }
    for (const reader of readers) await read(reader)
    for (const answer of ['no', 'hide', 'yes']) {
      await reply(browser, path, answer)
      await read(browser)
    }
    assert.lengthOf(texts, 10)
    for (const text of texts) {
      assert.include(text, 'Théière')
      assert.notMatch(text, /Kaléidoscope|Boussole|Gravée|surprise|9,99/i)
      assert.notInclude(text, given)
    }
  })

  test('LST-10 deleting a List deletes its Wishes, its Surprises and its link, and asks in the same words', async ({
    assert,
    client,
  }) => {
    const { owner, group: rives } = await surpriseScene(client)
    const [bare, full] = [await makeList(lea.id, [rives]), await makeList(lea.id, [rives])]
    const wish = await makeWish(full, 'Théière')
    await makeReservation(paul.id, wish)
    await makeSurprise(full, paul.id)
    const path = await makeShareLink(full)
    const asked = async (id: string) => {
      const { removal, labels } = await pageProps(client, owner.cookies, `/lists/${id}`)
      return [removal.title, labels.delete_help]
    }
    assert.deepEqual(await asked(full), await asked(bare))
    const answers = [
      await owner.send('delete', `/lists/${bare}`),
      await owner.send('delete', `/lists/${full}`),
    ].map(comparable)
    assert.equal(answers[0]!.status, 200)
    assert.deepEqual(answers[1], answers[0])
    for (const table of ['wishes', 'surprises', 'share_links'])
      assert.isNull(await db.from(table).where('list_id', full).first(), table)
    await expectStatus(client.get(path).redirects(0), 404)
    // What is given stays with its giver.
    assert.isNotNull(await db.from('reservations').where('giver_person_id', paul.id).first())
  })

  test('The token of a link appears in no log, whatever fails', async ({ assert, client }) => {
    const { path } = await givenList(client)
    const browser = cookieJar(client)
    const token = path.slice(3)
    const { pino } = await app.container.make('logger')
    const written: string[] = []
    const { level } = pino
    // Before the transport, which writes from another thread.
    const key = Object.getOwnPropertySymbols(pino).find((own) => own.description === 'pino.stream')!
    const stream = Reflect.get(pino, key) as { write(line: string): void }
    mock.method(stream, 'write', (line: string) => written.push(line))
    pino.level = 'trace'
    try {
      await browser.send('get', path)
      await browser.send('post', `${path}/answer`, { answer: 'no' })
      for (const address of ['/images/x/400', '/x', '?token', '/answer'])
        await expectStatus(browser.send('get', path + address), address === '?token' ? 200 : 404)
      for (const code of [undefined, 'SQLITE_BUSY']) {
        const failure = Object.assign(new Error(`No answer for ${path}`), { code })
        const broken = mock.method(SecrecyService, 'takenWishes', () => Promise.reject(failure))
        await expectStatus(browser.send('get', path), 500)
        broken.mock.restore()
      }
    } finally {
      pino.level = level
      mock.restoreAll()
    }
    const log = written.join('')
    assert.include(log, 'Private link request failed')
    assert.include(log, 'Database request failed')
    assert.notInclude(log, token)
  })

  test('A comparison sees a nonce that moved', async ({ assert }) => {
    const answer = (html: string) =>
      comparable({ status: () => 200, headers: () => ({}), text: () => html } as ApiResponse).body
    const [guarded, other] = [
      '<script nonce="a"></script><script></script>',
      '<script></script><script nonce="b"></script>',
    ]
    assert.notEqual(answer(guarded!), answer(other!))
    assert.notEqual(answer(guarded!), answer(guarded!.replace('nonce="a"', '')))
    assert.equal(answer(guarded!), answer(guarded!.replace('"a"', '"c"')))
  })
})

test('A signed-in tab keeps its own Account on the page of a link', async ({ assert, client }) => {
  await clearPeople()
  await limiter.clear()
  const session = await managerSession(client, admin)
  await managerSession(client, lea)
  const path = await makeShareLink(await makeList(lea.id, [await makeGroup('Rives', lea.id)]))
  const props = await sharedPage(client, cookieJar(client, session), path)
  assert.equal(props.accountMarker, session['gifts-account-marker'])
  assert.isNull(props.revealed)
  const guest = await sharedPage(client, cookieJar(client), path)
  assert.isNull(guest.accountMarker)
  await clearPeople()
})
