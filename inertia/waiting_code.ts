/** Also read by the offline page, `resources/views/offline.edge`. */
const key = 'deviceCode'

/**
 * Reloads the page at `address`, with this code. The browser ties it to this very entry of its
 * history: going anywhere else leaves it behind, and it never shows in the address.
 */
export function reloadWithCode(address: string, code: string) {
  history.replaceState({ ...history.state, [key]: code }, '', address)
  location.reload()
}

/**
 * Takes the code away from the history, whatever happens next. Coming back to the entry that held
 * it is not that reload: someone else may be there by then.
 */
function takeCode() {
  if (import.meta.env.SSR || !history.state?.[key]) return
  const { [key]: code, ...state } = history.state
  history.replaceState(state, '')
  const [load] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
  if (load?.type === 'reload') return String(code)
}

let waiting = takeCode()

/** The code this page was reloaded with, once. */
export function waitingCode() {
  const code = waiting
  waiting = undefined
  return code
}
