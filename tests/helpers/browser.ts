import type { ApiClient, ApiResponse } from '@japa/api-client'
import { neutralViewCookie } from '#services/neutral_view'
import { sessionCookies, withSessionCookies } from './auth.js'

type Kept = { value: string; expiresAt: number }

/**
 * A browser whose cookies end with the clock of the test. An answer only counts once received, which
 * a test can do late: that is all the order there is between the answers to two requests.
 */
export function cookieJar(client: ApiClient, signedIn: Record<string, string> = {}) {
  const kept = new Map<string, Kept>(
    Object.entries(signedIn).map(([name, value]) => [name, { value, expiresAt: Infinity }])
  )
  const cookies = () => {
    for (const [name, { expiresAt }] of kept) if (expiresAt <= Date.now()) kept.delete(name)
    return Object.fromEntries([...kept].map(([name, { value }]) => [name, value]))
  }
  const receive = (answer: ApiResponse) => {
    for (const [name, { value, maxAge }] of Object.entries(answer.cookies()))
      if (maxAge === undefined) kept.set(name, { value, expiresAt: Infinity })
      else if (maxAge > 0) kept.set(name, { value, expiresAt: Date.now() + maxAge * 1000 })
      else kept.delete(name)
    return answer
  }
  const ask = async (method: 'get' | 'post' | 'put' | 'delete', path: string, body = {}) => {
    const sent = cookies()
    const request = withSessionCookies(client[method](path), sent).redirects(0)
    if (method !== 'get') request.header('X-CSRF-TOKEN', sent['XSRF-TOKEN']).accept('json')
    return method === 'get' ? request : request.json(body)
  }
  return {
    cookies,
    forget: (names: string[]) => names.forEach((name) => kept.delete(name)),
    /** Sends a request without receiving its answer yet. */
    ask,
    receive,
    send: async (...request: Parameters<typeof ask>) => receive(await ask(...request)),
    /** Opens an address and follows it to a page, as many times as a browser would. */
    async open(address: string) {
      let path = address
      for (let hop = 0; hop < 20; hop++) {
        const answer = receive(await ask('get', path))
        if (![302, 303].includes(answer.status())) return { path, page: answer }
        path = answer.header('location')!
      }
      throw new Error(`${address} never stops redirecting`)
    },
  }
}

/** What a browser sends in the neutral view, entered by the List or the Wish of `path`. */
export async function enterNeutralView(
  client: ApiClient,
  cookies: Record<string, string>,
  path: string
) {
  const entry = await client.get(`${path}?view=neutral`).cookies(cookies).redirects(0)
  entry.assertStatus(200)
  const copies = Object.entries(sessionCookies(entry)).filter(([name]) =>
    name.startsWith(neutralViewCookie)
  )
  return { ...cookies, ...Object.fromEntries(copies) }
}
