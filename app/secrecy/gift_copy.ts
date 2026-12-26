import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { Description, ReservationStatus, Snapshot } from './reservation.js'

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

/**
 * Pairs the Variants of a copy with others, one to one. Without the identifier that older copies
 * did not keep, those alike in everything go first, so that a name used twice confuses nothing.
 */
function paired(before: Description[], after: Description[]) {
  const pairs = new Map<Description, Description>()
  const left = new Set(after)
  const alike: Array<(a: Description, b: Description) => boolean> = [
    (a, b) => a.id === b.id,
    (a, b) => !a.id && variantFields.every((field) => a[field] === b[field]),
    (a, b) => !a.id && a.name === b.name,
  ]
  for (const same of alike)
    for (const variant of before) {
      const other = !pairs.has(variant) && [...left].find((candidate) => same(variant, candidate))
      if (!other) continue
      pairs.set(variant, other)
      left.delete(other)
    }
  return pairs
}

/** Only one entry is the chosen Variant, whatever the others are called. */
function without(variants: Description[], chosen: Description | null) {
  const index = variants.findIndex((variant) => isDeepStrictEqual(variant, chosen))
  return variants.filter((_, rank) => rank !== index)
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
  const before = without(copy.variants, kept)
  const after = current.variants.filter((variant) => variant !== chosen)
  const pairs = paired(before, after)
  const known = new Set(pairs.values())
  for (const [variant, now] of pairs) changes.push(...compare(variant, now, false))
  for (const variant of after)
    if (!known.has(variant)) changes.push({ field: 'variant', before: null, after: variant })
  for (const variant of before)
    if (!pairs.has(variant)) changes.push({ field: 'variant', before: variant, after: null })
  return changes
}

/**
 * The chosen Variant was taken away, and its giver still has to answer. Only a gift already bought
 * can keep it: one that no longer is has to be answered again.
 */
export function lostVariant(
  { variant, variantKept }: Snapshot,
  variantId: string | null,
  status: ReservationStatus
) {
  return variant !== null && variantId === null && !(variantKept && status === 'bought')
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

/**
 * The copy once `chosen`, one of the `current` Variants, replaces the one of `variantId`: what else
 * changed is still to be seen.
 */
export function withVariant(
  copy: Snapshot,
  current: Description[],
  variantId: string | null,
  chosen: Description
): Snapshot {
  const others = without(copy.variants, copy.variant)
  // All are paired, as in `changesOf`: the name of `chosen` alone could designate another.
  const pairs = paired(
    others,
    current.filter(({ id }) => id !== variantId)
  )
  const variants = (variantId === null ? others : copy.variants).filter(
    (variant) => pairs.get(variant) !== chosen
  )
  return { ...copy, variant: chosen, variantKept: false, variants: [...variants, chosen] }
}
