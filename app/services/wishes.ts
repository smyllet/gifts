import { randomUUIDv7 } from 'node:crypto'
import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database'
import { visibleLists } from '#services/lists'

export type Wish = {
  id: string
  list_id: string
  title: string
  note: string | null
  url: string | null
  price_cents: number | null
  image_id: string | null
  is_favorite: number
  received_at: string | null
}
export type Variant = {
  id: string
  wish_id: string
  name: string
  price_cents: number | null
  url: string | null
  image_id: string | null
  is_preferred: number
}
type VariantInput = {
  id?: string
  name: string
  url: string | null
  priceCents: number | null
  imageId: string | null
  isPreferred: boolean
}
export type WishInput = {
  title: string
  note: string | null
  url: string | null
  priceCents: number | null
  imageId: string | null
  isFavorite: boolean
  variants: VariantInput[]
}

/** The form names something the Account cannot use: `field` says which part of it. */
export class WishRefusal extends Error {
  constructor(
    readonly field: string,
    readonly reason: 'image' | 'variants'
  ) {
    super(reason)
  }
}

/** A Wish is seen by whoever sees its List. */
export function visibleWishes(client: QueryClientContract, me: string) {
  return client
    .query<Wish>()
    .from('wishes')
    .whereIn('wishes.list_id', visibleLists(client, me).clearSelect().select('lists.id'))
    .select(
      'wishes.id',
      'wishes.list_id',
      'wishes.title',
      'wishes.note',
      'wishes.url',
      'wishes.price_cents',
      'wishes.image_id',
      'wishes.is_favorite',
      'wishes.received_at'
    )
}

export function variantsOf(client: QueryClientContract, wishIds: string[]) {
  return client
    .query<Variant>()
    .from('wish_variants')
    .whereIn('wish_id', wishIds)
    .select('id', 'wish_id', 'name', 'price_cents', 'url', 'image_id', 'is_preferred')
    .orderBy(['position', 'id'])
}

/** Claims an image once: only its sender can, and only while nothing ever referenced it. */
async function attach(trx: TransactionClientContract, me: string, imageId: string, field: string) {
  const claimed = await trx
    .from('images')
    .where({ id: imageId, uploaded_by_id: me })
    .whereNull('attached_at')
    .update({ attached_at: new Date().toISOString() })
  if (Number(claimed) !== 1) throw new WishRefusal(field, 'image')
}

/** What a Wish, a Variant and a Surprise share. A new image is claimed by its sender. */
export async function columns(
  trx: TransactionClientContract,
  me: string,
  input: Pick<WishInput, 'url' | 'priceCents' | 'imageId'>,
  current: string | null,
  field: string
) {
  if (input.imageId && input.imageId !== current) await attach(trx, me, input.imageId, field)
  return { url: input.url, price_cents: input.priceCents, image_id: input.imageId }
}

export async function addWish(
  trx: TransactionClientContract,
  me: string,
  listId: string,
  input: WishInput
) {
  const id = randomUUIDv7()
  const last = await trx.from('wishes').where('list_id', listId).max('position as position').first()
  await trx.table('wishes').insert({
    id,
    list_id: listId,
    title: input.title,
    note: input.note,
    is_favorite: input.isFavorite,
    position: (last?.position ?? -1) + 1,
    ...(await columns(trx, me, input, null, 'imageId')),
  })
  await saveVariants(trx, me, id, input.variants)
}

export async function changeWish(
  trx: TransactionClientContract,
  me: string,
  wish: Wish,
  input: WishInput
) {
  await trx
    .from('wishes')
    .where('id', wish.id)
    .update({
      title: input.title,
      note: input.note,
      is_favorite: input.isFavorite,
      updated_at: new Date().toISOString(),
      ...(await columns(trx, me, input, wish.image_id, 'imageId')),
    })
  await saveVariants(trx, me, wish.id, input.variants)
}

/** A Variant that is kept keeps its identifier, even renamed or moved. */
async function saveVariants(
  trx: TransactionClientContract,
  me: string,
  wishId: string,
  variants: VariantInput[]
) {
  const rows = await variantsOf(trx, [wishId])
  const current = new Map(rows.map((row) => [row.id, row]))
  const kept = variants.flatMap(({ id }) => id ?? [])
  if (new Set(kept).size !== kept.length || kept.some((id) => !current.has(id)))
    throw new WishRefusal('variants', 'variants')
  await trx.from('wish_variants').where('wish_id', wishId).whereNotIn('id', kept).delete()
  // Two Variants are never preferred, not even between two updates.
  await trx.from('wish_variants').where('wish_id', wishId).update({ is_preferred: false })
  for (const [position, variant] of variants.entries()) {
    const row = {
      name: variant.name,
      is_preferred: variant.isPreferred,
      position,
      ...(await columns(
        trx,
        me,
        variant,
        current.get(variant.id ?? '')?.image_id ?? null,
        `variants.${position}.imageId`
      )),
    }
    if (variant.id)
      await trx
        .from('wish_variants')
        .where('id', variant.id)
        .update({ ...row, updated_at: new Date().toISOString() })
    else await trx.table('wish_variants').insert({ id: randomUUIDv7(), wish_id: wishId, ...row })
  }
}

/**
 * Copies these Wishes at the end of another List, in the order of their own. A picture is shared by
 * both: it stays as long as one of them shows it.
 */
export async function copyWishes(
  trx: TransactionClientContract,
  from: string,
  to: string,
  wishIds: string[]
) {
  const wishes = await trx
    .from('wishes')
    .where('list_id', from)
    .whereIn('id', wishIds)
    .orderBy(['position', 'id'])
    .select('id', 'title', 'note', 'url', 'price_cents', 'image_id', 'is_favorite')
  const variants = await variantsOf(trx, wishIds)
  const last = await trx.from('wishes').where('list_id', to).max('position as position').first()
  let position = last?.position ?? -1
  for (const { id: source, ...wish } of wishes) {
    const id = randomUUIDv7()
    await trx.table('wishes').insert({ ...wish, id, list_id: to, position: ++position })
    const own = variants.filter(({ wish_id: wishId }) => wishId === source)
    for (const [rank, variant] of own.entries())
      await trx
        .table('wish_variants')
        .insert({ ...variant, id: randomUUIDv7(), wish_id: id, position: rank })
  }
}

/** Applies an order that names each current Wish of the List exactly once. */
export async function orderWishes(
  trx: TransactionClientContract,
  listId: string,
  wishIds: string[]
) {
  const current = await trx.from('wishes').where('list_id', listId).select('id')
  const given = new Set(wishIds)
  if (wishIds.length !== current.length || !current.every(({ id }) => given.has(id))) return false
  for (const [position, id] of wishIds.entries())
    await trx.from('wishes').where('id', id).update({ position })
  return true
}
