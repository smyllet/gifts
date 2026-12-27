/** What this browser was shown on the page of a sharing link, as the guard of the `<head>` reads it. */
export const shownEntry = () =>
  /(?:^|; )gifts-shared-view=([\da-f-]{36})(?:;|$)/.exec(document.cookie)?.[1] ?? null

/**
 * Ends an entry without waiting for the server, which reads this cookie as well: neither « Précédent »
 * nor a later visit shows it again. `path` is the address of the link, where its cookies stay.
 */
export function endSharedView(path: string, entry: string | null) {
  if (!entry) return
  const options = `Path=${path}; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`
  document.cookie = `gifts-shared-ended-${entry}=1; Max-Age=3600; ${options}`
  document.cookie = `gifts-shared-view=; Max-Age=0; ${options}`
}
