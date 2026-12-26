import { randomBytes } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'

/**
 * An opaque value drawn for each Account session. The browser's scripts read it in a cookie, and
 * each page carries that of the session it was made for: a tab shows a page only if both match.
 * It is neither derived from the session identifier nor from the Account, and opens nothing.
 */
export const accountMarkerCookie = 'gifts-account-marker'
const sessionKey = 'auth.marker'

export function receivedAccountMarker({ request }: HttpContext): string | undefined {
  return request.plainCookie(accountMarkerCookie, { encoded: false })
}

/** The marker a page must carry: `null` when no Account is signed in. */
export function pageAccountMarker({ auth, session }: HttpContext): string | null {
  return auth?.isAuthenticated ? session.get(sessionKey) : null
}

/** Sessions opened before markers existed receive theirs at their next request. */
export function sendAccountMarker({ response, session }: HttpContext) {
  const marker = session.get(sessionKey) ?? randomBytes(32).toString('base64url')
  session.put(sessionKey, marker)
  response.plainCookie(accountMarkerCookie, marker, {
    ...session.config.cookie,
    httpOnly: false,
    encode: false,
  })
}

export function clearAccountMarker({ response, session }: HttpContext) {
  response.clearCookie(accountMarkerCookie, { ...session.config.cookie, httpOnly: false })
}
