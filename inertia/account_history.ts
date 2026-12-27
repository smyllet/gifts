import { router, usePage } from '@inertiajs/vue3'
import type { Page } from '@inertiajs/core'
import type { NeutralView } from '~/types'

type Marker = string | null | undefined

declare global {
  interface Window {
    /** Set by the `<head>` of `resources/views/inertia_layout.edge`, before any script loads. */
    accountGuard: {
      check(): void
      admits(
        marker: Marker,
        neutral: boolean | undefined,
        revealed: string | null | undefined,
        lasts: number | null | undefined,
        asked: readonly [date: number, elapsed: number],
        address: string
      ): boolean
      show(marker: Marker, neutral?: boolean, revealed?: string | null): void
    }
  }
}

function shownPage({ accountMarker, neutral, revealed, unread }: Page['props']) {
  const { active } = (neutral as Pick<NeutralView, 'active'> | null | undefined) ?? {}
  return [
    accountMarker as Marker,
    // A page that tells what is new is an ordinary one, whatever it is about. One that only offers
    // to be told says it itself.
    active ?? (unread ? false : undefined),
    revealed as string | null | undefined,
  ] as const
}

// When the page to come was asked for: by the oldest visit under way, or with the document.
const opened = [performance.timeOrigin, 0] as const
let running = 0
let asked: readonly [date: number, elapsed: number] = opened
router.on('start', () => {
  if (running++ === 0) asked = [Date.now(), performance.now()]
})
router.on('finish', () => {
  running = Math.max(0, running - 1)
  if (running === 0) asked = opened
})

/** Resolves once Inertia may show the page; never does if the page belongs to another session. */
export async function admitPage({ props, url }: Page) {
  const lasts = props.revealedFor as number | null | undefined
  if (!window.accountGuard.admits(...shownPage(props), lasts, asked, url))
    await new Promise<never>(() => {})
}

/**
 * For Inertia's `App`: Vue calls it once the page is in the document, before the browser paints.
 * An admitted page is not yet on screen, and a visit left on the way never will be.
 */
export const reportPage = {
  onVnodeUpdated: () => window.accountGuard.show(...shownPage(usePage().props)),
}

// The session can close, or the neutral view open, although the page that follows never arrives.
router.on('finish', () => window.accountGuard.check())
