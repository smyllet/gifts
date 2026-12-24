import { router } from '@inertiajs/vue3'

/**
 * Inertia keeps each tab's history readable with a key only that tab can delete, and « Back »
 * renders it without asking the server. All tabs therefore share an opaque marker, renewed
 * whenever the Account may change: a tab whose marker is out of date drops its history first.
 */
const key = 'gifts-account-marker'
const signedOut = 'signed-out'
let known: string | null = null

// A browser that refuses storage cannot sign in either, but must still show why.
function read(storage: () => Storage) {
  try {
    return storage().getItem(key)
  } catch {
    return null
  }
}

function write(storage: () => Storage, value: string) {
  try {
    storage().setItem(key, value)
  } catch {}
}

const shared = () => window.localStorage
const ownTab = () => window.sessionStorage

function remember() {
  known = read(shared)
  if (known) write(ownTab, known)
}

/** To call once a session is open, before leaving the page: every other tab starts over. */
export function accountChanged() {
  write(shared, crypto.randomUUID())
}

function markSignedOut() {
  write(shared, signedOut)
  remember()
}

function leaveOutdatedPage(event: Event) {
  if (read(shared) === known) return
  event.stopImmediatePropagation()
  document.documentElement.hidden = true
  router.clearHistory()
  window.location.reload()
}

/** Must run before Inertia starts: its own `popstate` listener renders the page it finds. */
export function guardAccountHistory() {
  if (read(shared) !== read(ownTab)) router.clearHistory()

  const source = document.querySelector('script[data-page="app"]')?.textContent
  const page = source ? JSON.parse(source) : null
  // The error page clears the history without knowing whether someone is signed in.
  const isGuest = (candidate: typeof page) =>
    Boolean(candidate?.clearHistory) && candidate.component !== 'error'
  if (isGuest(page)) markSignedOut()
  else if (page?.props.meUrl && [null, signedOut].includes(read(shared))) accountChanged()
  remember()

  router.on('success', ({ detail }) => {
    if (isGuest(detail.page)) markSignedOut()
  })
  window.addEventListener('popstate', leaveOutdatedPage, true)
  window.addEventListener('pageshow', leaveOutdatedPage, true)
  document.addEventListener('visibilitychange', (event) => {
    if (document.visibilityState === 'visible') leaveOutdatedPage(event)
  })
}
