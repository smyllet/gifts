import { randomBytes, randomUUIDv7 } from 'node:crypto'
import type { ApiClient, ApiResponse } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import { neutralizeHeaders } from '#tests/secrecy/neutralized_values'
import { withSessionCookies } from './auth.js'
import type { cookieJar } from './browser.js'
import { pageProps } from './lists.js'

export type Browser = ReturnType<typeof cookieJar>

/** Opens the sharing link of a List without a request, and returns its address. */
export async function makeShareLink(listId: string, token = randomBytes(32).toString('base64url')) {
  await db.table('share_links').insert({ id: randomUUIDv7(), list_id: listId, token })
  return `/p/${token}`
}

/** The page of a link as Inertia reads it. The browser keeps what the answer gives it. */
export async function sharedPage(client: ApiClient, browser: Browser, path: string) {
  const page = browser.receive(
    await withSessionCookies(client.get(path), browser.cookies())
      .header('X-Inertia', 'true')
      .header('X-Inertia-Version', '1')
      .redirects(0)
  )
  page.assertStatus(200)
  // Whatever the reader, the tab forgets the pages it had before.
  page.assertBodyContains({ clearHistory: true })
  return page.body().props
}

/** The Secrets a browser reads on the page of a link: `null` when it says nothing of them. */
export async function secretsOf(client: ApiClient, browser: Browser, path: string) {
  const { secrets } = await sharedPage(client, browser, path)
  return secrets
}

export async function expectStatus(request: PromiseLike<ApiResponse>, status: number) {
  const response = await request
  response.assertStatus(status)
}

/** The answer to « C'est toi ? », from a page opened before it. */
export async function reply(browser: Browser, path: string, answer: unknown) {
  await browser.send('get', path)
  return browser.send('post', `${path}/answer`, { answer })
}

/** What the page of a List says of its sharing link. */
export async function sharingOf(
  client: ApiClient,
  { cookies }: { cookies: Record<string, string> },
  listId: string
): Promise<{ url: string; link: string | null } | null> {
  const { share } = await pageProps(client, cookies, `/lists/${listId}`)
  return share && { url: share.url, link: share.link }
}

/**
 * The cookies an answer sets, as headers. The session of a Guest travels in one, encrypted
 * differently each time: what it holds takes the place of its value, so that nothing is left out.
 */
export function receivedCookies(response: ApiResponse) {
  const kept = response.cookies()
  const cookies = [response.headers()['set-cookie'] ?? []]
    .flat()
    .map((cookie) =>
      String(cookie).replace(/^([^=]+)=e%3A[^;]+/, (whole, name) =>
        name === 'XSRF-TOKEN' ? whole : `${name}=${JSON.stringify(kept[name]!.value)}`
      )
    )
  return neutralizeHeaders({ 'set-cookie': cookies })['set-cookie']
}
