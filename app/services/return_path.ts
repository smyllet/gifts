export function returnPath(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2048) return '/'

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
