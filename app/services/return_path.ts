import type { HttpContext } from '@adonisjs/core/http'

export function returnPath(value: unknown): string {
  // A longer one would not fit in the session cookie of a guest.
  return typeof value === 'string' && value.length <= 2048 ? localPath(value) : '/'
}

/** Has the browser ask for the same page again. Its address, already received, may be a long one. */
export function toSameAddress({ request, response }: HttpContext) {
  return response
    .redirect()
    .withQs(false)
    .toPath(localPath(request.url(true)))
}

function localPath(value: string): string {
  // Check encoded path separators as well. Query values never choose the host.
  let pathname = value.split(/[?#]/, 1)[0]
  while (true) {
    if (!pathname.startsWith('/') || pathname.startsWith('//') || /[\\\p{Cc}]/u.test(pathname))
      return '/'
    if (!pathname.includes('%')) break
    try {
      pathname = decodeURIComponent(pathname)
    } catch {
      return '/'
    }
  }
  return /[\p{Cc}]/u.test(value) ? '/' : value
}
