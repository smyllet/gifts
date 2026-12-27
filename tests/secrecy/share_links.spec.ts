import type { ApiClient, ApiResponse } from '@japa/api-client'
import type { Assert } from '@japa/assert'
import { test } from '@japa/runner'
import { demoPeople } from '#services/demo_account'
import { withSessionCookies } from '#tests/helpers/auth'
import { cookieJar, enterNeutralView } from '#tests/helpers/browser'
import { adminPerson, managerSession, memberPerson } from '#tests/helpers/managers'
import type { Browser } from '#tests/helpers/shares'
import { giftIds, linkOf, prepareGifts, type GiftIds } from '#tests/helpers/two_worlds_gifts'
import { observer, observeTwoWorlds, withFrozenClock } from './two_worlds.js'

const member = demoPeople[2]
const unknown = '019b3f42-8500-7010-8000-00000000dead'

/** Every address under a sharing link, with the status a guest gets. */
function addresses(ids: GiftIds) {
  const link = linkOf(ids.list)
  const pages = new Map([
    [link, 200],
    [linkOf(ids.archived), 404],
    [linkOf(unknown), 404],
    ['/p/x', 404],
  ])
  for (const [id, status] of [
    [ids.image, 200],
    [ids.variantImage, 200],
    [ids.keptImage, 404],
    [ids.surpriseImage, 404],
    [ids.surpriseKeptImage, 404],
    [unknown, 404],
  ] as const)
    for (const size of [400, 1200]) pages.set(`${link}/images/${id}/${size}`, status)
  return pages
}

/** Asks for everything a link leads to, as a document and as an Inertia page. */
async function readAll(
  client: ApiClient,
  browser: Browser,
  pages: Map<string, number>,
  inspect: ReturnType<typeof observer>['inspect']
) {
  for (const [path, status] of pages) {
    inspect(await browser.send('get', path), status)
    if (path.includes('/images/')) continue
    const visited = await withSessionCookies(client.get(path), browser.cookies())
      .header('X-Inertia', 'true')
      .header('X-Inertia-Version', '1')
      .redirects(0)
    inspect(browser.receive(visited), status)
    if (status === 200) yieldNoSecret(visited.body().props)
  }
}

function yieldNoSecret(props: { secrets: unknown }) {
  if (props.secrets !== null) throw new Error('This page answers with secrets')
}

/**
 * The session of a guest travels in a cookie, encrypted differently each time. The comparison reads
 * what it holds, so that nothing of it is left out.
 */
function readable(response: ApiResponse) {
  const kept = response.cookies()
  return [response.headers()['set-cookie']]
    .flat()
    .map((cookie) =>
      String(cookie).replace(/^([^=]+)=e%3A[^;]+/, (whole, name) =>
        name === 'XSRF-TOKEN' ? whole : `${name}=${JSON.stringify(kept[name].value)}`
      )
    )
}

/** An observer that also tells the fixed draws that an answer came. */
function watching(assert: Assert, answered: () => void) {
  const { observations, inspect } = observer(assert)
  const watch: typeof inspect = (...answer) => {
    inspect(...answer)
    const { headers } = observations.at(-1)!
    if (headers['set-cookie']) headers['set-cookie'] = readable(answer[0])
    answered()
  }
  return { observations, inspect: watch }
}

test('SEC-4 the sharing link tells a guest who {who} the same whether gifts are reserved or not')
  .with([
    { who: 'has not answered', answers: [] },
    { who: 'answers what is not an answer', answers: ['x', '', null, true, ['no'], { no: 'no' }] },
    { who: 'says it is them', answers: ['yes'] },
    { who: 'says it is not them, then that it is', answers: ['no', 'yes'] },
    { who: 'says it is not them, then hides', answers: ['no', 'hide'] },
    { who: 'says it is them, then that it is not', answers: ['yes', 'no'] },
  ])
  .run(async ({ assert, client }, { answers }) => {
    const ids = giftIds()
    await managerSession(client, memberPerson)
    await managerSession(client, member)
    // The same browser in both worlds: only its answers and the link can make a difference.
    const opened = cookieJar(client)
    await opened.send('get', '/login')
    const worlds = await withFrozenClock(() =>
      observeTwoWorlds(
        (world) => prepareGifts(world, ids, memberPerson.id, member.id),
        async (answered) => {
          const { observations, inspect } = watching(assert, answered)
          const guest = cookieJar(client, opened.cookies())
          await readAll(client, guest, addresses(ids), inspect)
          for (const answer of answers)
            for (const link of [linkOf(ids.list), linkOf(ids.archived), linkOf(unknown)]) {
              const status = link === linkOf(ids.list) ? 204 : 404
              inspect(await guest.send('post', `${link}/answer`, { answer }), status)
            }
          await readAll(client, guest, addresses(ids), inspect)
          return observations
        },
        { fixedDraws: true }
      )
    )
    assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
  })

test('SEC-2 their own sharing link answers {who} the same whether gifts are reserved or not')
  .with([
    { who: 'the Recipient', person: memberPerson },
    { who: 'an Admin', person: adminPerson, admin: true },
    { who: 'the Manager of a giver', person: memberPerson, managed: true, account: true },
    { who: 'the Recipient in the neutral view', person: memberPerson, neutral: true },
  ])
  .run(async ({ assert, client }, { person, neutral, ...reader }) => {
    const ids = giftIds()
    await managerSession(client, person)
    await managerSession(client, member)
    const pages = addresses(ids)
    for (const [path, status] of pages) if (status === 200) pages.set(path, 302)
    const link = linkOf(ids.list)
    const worlds = await withFrozenClock(() =>
      observeTwoWorlds(
        (world) => prepareGifts(world, ids, person.id, member.id, reader),
        async (answered) => {
          const { observations, inspect } = watching(assert, answered)
          const session = await managerSession(client, person)
          const cookies = neutral ? await enterNeutralView(client, session, '/gifts') : session
          const browser = cookieJar(client, cookies)
          await readAll(client, browser, pages, inspect)
          for (const answer of ['no', 'yes', 'hide', 'x']) {
            inspect(await browser.send('post', `${link}/answer`, { answer }), 204)
            await readAll(client, browser, pages, inspect)
          }
          const { page } = await browser.open(link)
          inspect(page, 200)
          return observations
        },
        { fixedDraws: true }
      )
    )
    assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
  })

test('SEC-4 the sharing link stays neutral in the neutral view of an Account without the List', async ({
  assert,
  client,
}) => {
  const ids = giftIds()
  await managerSession(client, memberPerson)
  await managerSession(client, member)
  await managerSession(client, adminPerson)
  const worlds = await withFrozenClock(() =>
    observeTwoWorlds(
      (world) => prepareGifts(world, ids, memberPerson.id, member.id),
      async (answered) => {
        const { observations, inspect } = watching(assert, answered)
        const session = await managerSession(client, adminPerson)
        const browser = cookieJar(client, await enterNeutralView(client, session, '/gifts'))
        await readAll(client, browser, addresses(ids), inspect)
        for (const answer of ['no', 'yes', 'hide']) {
          inspect(await browser.send('post', `${linkOf(ids.list)}/answer`, { answer }), 204)
          await readAll(client, browser, addresses(ids), inspect)
        }
        return observations
      },
      { fixedDraws: true }
    )
  )
  assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
})

// Positive control: these readers do learn something, and only which Wishes are taken.
test('SEC-5 no witness goes with what the sharing link tells {who}')
  .with([
    { who: 'a guest who is not the Recipient', person: null },
    { who: 'an Account without the List', person: adminPerson },
  ])
  .run(async ({ assert, client }, { person }) => {
    const ids = giftIds()
    await managerSession(client, memberPerson)
    await managerSession(client, member)
    if (person) await managerSession(client, person)
    const link = linkOf(ids.list)
    const told: { secrets: unknown }[] = []
    const worlds = await withFrozenClock(() =>
      observeTwoWorlds(
        (world) => prepareGifts(world, ids, memberPerson.id, member.id),
        async (answered) => {
          const { observations, inspect } = watching(assert, answered)
          const session = person ? await managerSession(client, person) : {}
          const browser = cookieJar(client, session)
          inspect(await browser.send('get', link), 200)
          inspect(await browser.send('post', `${link}/answer`, { answer: 'no' }), 204)
          inspect(await browser.send('get', link), 200)
          const page = await withSessionCookies(client.get(link), browser.cookies())
            .header('X-Inertia', 'true')
            .header('X-Inertia-Version', '1')
          inspect(page, 200)
          told.push(page.body().props)
          return observations
        },
        { fixedDraws: true }
      )
    )
    const [html, props] = [2, 3]
    for (const index of [html, props])
      assert.notEqual(worlds.withoutSecrets[index].body, worlds.withSecrets[index].body)
    const [{ secrets: before, ...pageBefore }, { secrets: after, ...pageAfter }] = told
    assert.deepEqual(before, { ...(before as object), taken: [] })
    const taken = [ids.reserved, ids.bought, ids.chosen]
    assert.deepEqual(after, { ...(before as object), taken })
    // Nothing else moves: neither an order, nor a count, nor another word.
    assert.deepEqual(pageAfter, pageBefore)
    for (const id of [ids.reservedGift, ids.giver, ids.surpriseFree, ids.surpriseImage])
      assert.notInclude(JSON.stringify(told), id)
  })
