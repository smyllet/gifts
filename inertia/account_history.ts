import { router } from '@inertiajs/vue3'
import type { Page } from '@inertiajs/core'

/**
 * Inertia renders « Back » from the tab itself, and an answer can arrive after another Account
 * signed in. Every page therefore carries the marker of the session it was made for, and the
 * server keeps the current one in a cookie: a tab only shows a page whose marker is current.
 * Any doubt counts as a difference.
 */
const cookie = 'gifts-account-marker='

/** The marker of the page on screen: `null` for a page without an Account. */
let shown: string | null | undefined

function current() {
  const entry = document.cookie.split('; ').find((value) => value.startsWith(cookie))
  return entry?.slice(cookie.length)
}

function leave(marker: string | null | undefined) {
  document.documentElement.hidden = true
  router.clearHistory()
  // The same page refused twice in a row would be refused for ever: it stays hidden.
  const refused = marker ?? ''
  if (window.history.state?.refused === refused) return
  window.history.replaceState({ refused }, '')
  window.location.reload()
}

function leaveOutdatedPage(event?: Event) {
  if (!shown || shown === current()) return
  event?.stopImmediatePropagation()
  leave(shown)
}

/** Resolves once Inertia may show the page; never does if the page belongs to another session. */
export function admitPage({ props }: Page) {
  const marker = props.accountMarker as string | null | undefined
  // A partial answer is merged into the page on screen: both must come from the same session.
  if (marker === null || (marker && marker === current() && (shown ?? marker) === marker)) {
    shown = marker
    return
  }
  leave(marker)
  return new Promise<never>(() => {})
}

/** Must run before Inertia starts: its own `popstate` listener renders the page it finds. */
export function guardAccountHistory() {
  // The window alone: capturing would also catch the focus of every link.
  for (const event of ['popstate', 'pageshow', 'focus'])
    window.addEventListener(event, leaveOutdatedPage)
  document.addEventListener('visibilitychange', leaveOutdatedPage)
  // The session can close although the page that follows never arrives.
  router.on('finish', () => leaveOutdatedPage())
}
