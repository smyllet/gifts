import { createHash } from 'node:crypto'
import type { Description, Snapshot } from './reservation.js'

export type { Description } from './reservation.js'

/** What a Wish or a Surprise says now, in the shape of the copy. */
export type Current = Pick<Snapshot, 'title' | 'note' | 'url' | 'priceCents' | 'imageId'> & {
  variants: Description[]
}
type Field = 'title' | 'name' | 'note' | 'url' | 'priceCents' | 'imageId'
export type Change =
  | {
      field: Field
      /** Which Variant changed: the chosen one, another by its name, or the gift itself. */
      variant: { chosen: boolean; name: string } | null
      before: string | number | null
      after: string | number | null
    }
  | { field: 'variant'; before: Description | null; after: Description | null }

const giftFields = ['title', 'note', 'url', 'priceCents', 'imageId'] as const
const variantFields = ['name', 'url', 'priceCents', 'imageId'] as const

/** Copies made before Variants kept their identifier are matched by name. */
function same(a: Description, b: Description) {
  return a.id && b.id ? a.id === b.id : a.name === b.name
}

/**
 * What changed since the copy, the chosen Variant before the others. A chosen Variant that was
 * taken away is told apart: see `lostVariant`.
 */
export function changesOf(copy: Snapshot, current: Current, variantId: string | null): Change[] {
  const changes: Change[] = giftFields
    .filter((field) => copy[field] !== current[field])
    .map((field) => ({ field, variant: null, before: copy[field], after: current[field] }))
  const compare = (before: Description, after: Description, chosen: boolean) =>
    variantFields
      .filter((field) => before[field] !== after[field])
      .map((field) => ({
        field,
        variant: { chosen, name: before.name },
        before: before[field],
        after: after[field],
      }))
  const kept = copy.variant
  const chosen = current.variants.find(({ id }) => id === variantId)
  if (kept && chosen) changes.push(...compare(kept, chosen, true))
  const before = copy.variants.filter((variant) => !kept || !same(variant, kept))
  const after = current.variants.filter((variant) => variant !== chosen)
  for (const variant of before) {
    const now = after.find((other) => same(variant, other))
    if (now) changes.push(...compare(variant, now, false))
  }
  for (const variant of after)
    if (!before.some((other) => same(variant, other)))
      changes.push({ field: 'variant', before: null, after: variant })
  for (const variant of before)
    if (!after.some((other) => same(variant, other)))
      changes.push({ field: 'variant', before: variant, after: null })
  return changes
}

/** The chosen Variant was taken away, and the giver has not said yet that they keep it. */
export function lostVariant({ variant, variantKept }: Snapshot, variantId: string | null) {
  return variant !== null && variantId === null && !variantKept
}

/** Names a state, so that a giver only accepts the one they were shown. */
export function fingerprint(current: Current, variantId: string | null) {
  const variants = current.variants.toSorted((a, b) => (a.id! < b.id! ? -1 : 1))
  return createHash('sha256')
    .update(JSON.stringify([variantId, giftFields.map((field) => current[field]), variants]))
    .digest('hex')
}

/** The copy once its giver has seen the current state. A Variant they lost stays described. */
export function renewed(copy: Snapshot, current: Current, variantId: string | null): Snapshot {
  const chosen = current.variants.find(({ id }) => id === variantId)
  return { ...copy, ...current, variant: chosen ?? copy.variant }
}

/** The copy once another Variant is chosen: what else changed is still to be seen. */
export function withVariant(copy: Snapshot, chosen: Description, lost: boolean): Snapshot {
  const { variant: previous } = copy
  const variants = copy.variants.filter(
    (variant) => !same(variant, chosen) && !(lost && previous && same(variant, previous))
  )
  return { ...copy, variant: chosen, variantKept: false, variants: [...variants, chosen] }
}
