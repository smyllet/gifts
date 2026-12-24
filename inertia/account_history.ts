import { router, usePage } from '@inertiajs/vue3'
import type { Page } from '@inertiajs/core'
import type { NeutralMode } from '~/types'

type Marker = string | null | undefined

declare global {
  interface Window {
    /** Set by the `<head>` of `resources/views/inertia_layout.edge`, before any script loads. */
    accountGuard: {
      check(): void
      admits(marker: Marker, neutral: boolean | undefined, address: string): boolean
      show(marker: Marker, neutral?: boolean): void
      /** Whether this tab shows Lists in their neutral view. */
      neutral(active: boolean): void
    }
  }
}

function shownPage({ accountMarker, neutral }: Page['props']) {
  return [accountMarker as Marker, (neutral as NeutralMode | null | undefined)?.active] as const
}

/** Resolves once Inertia may show the page; never does if the page belongs to another session. */
export async function admitPage({ props, url }: Page) {
  if (!window.accountGuard.admits(...shownPage(props), url)) await new Promise<never>(() => {})
}

/**
 * For Inertia's `App`: Vue calls it once the page is in the document, before the browser paints.
 * An admitted page is not yet on screen, and a visit left on the way never will be.
 */
export const reportPage = {
  onVnodeUpdated: () => window.accountGuard.show(...shownPage(usePage().props)),
}

// The session can close, or the neutral view be left, although the page that follows never arrives.
router.on('finish', () => {
  const [, neutral] = shownPage(usePage().props)
  if (neutral !== undefined) window.accountGuard.neutral(neutral)
  window.accountGuard.check()
})
