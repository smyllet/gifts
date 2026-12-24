import { router, usePage } from '@inertiajs/vue3'
import type { Page } from '@inertiajs/core'

type Marker = string | null | undefined

declare global {
  interface Window {
    /** Set by the `<head>` of `resources/views/inertia_layout.edge`, before any script loads. */
    accountGuard: {
      check(): void
      admits(marker: Marker): boolean
      show(marker: Marker): void
    }
  }
}

/** Resolves once Inertia may show the page; never does if the page belongs to another session. */
export async function admitPage({ props }: Page) {
  if (!window.accountGuard.admits(props.accountMarker as Marker)) await new Promise<never>(() => {})
}

/**
 * For Inertia's `App`: Vue calls it once the page is in the document, before the browser paints.
 * An admitted page is not yet on screen, and a visit left on the way never will be.
 */
export const reportPage = {
  onVnodeUpdated: () => window.accountGuard.show(usePage().props.accountMarker as Marker),
}

// The session can close although the page that follows never arrives.
router.on('finish', () => window.accountGuard.check())
