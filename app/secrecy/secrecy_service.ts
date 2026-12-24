import { randomUUIDv7 } from 'node:crypto'
import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database'
import { giversFor, peopleActedFor, visibleLists, type List } from '#services/lists'
import { variantsOf, visibleWishes, type Variant, type Wish } from '#services/wishes'
import type { Avatar } from '../../inertia/avatar_palette.js'
import Reservation, { type ReservationStatus, type Snapshot } from './reservation.js'
import type { Viewer } from './viewer.js'

export type WishReservation = {
  id: string
  wishId: string
  status: ReservationStatus
  giver: Avatar & { id: string; name: string }
  /** Whether this reader gives it, or manages the Person who does. */
  acted: boolean
  variantId: string | null
  variant: string | null
}
export type GiftableWish = { wish: Wish; list: List; received: boolean }
export type OpenReservation = { reservation: Reservation; acted: boolean }
export type ReservationRefusal =
  | { reason: 'closed' }
  | { reason: 'giver' }
  | { reason: 'variant' }
  | { reason: 'taken'; by: string; mine: boolean }

/**
 * The only reader and writer of Secrets: see docs/secrecy.md. Reading takes a `Viewer`, and the
 * Recipient gets `null`, whatever the state. What the Recipient does returns nothing at all.
 */
export class SecrecyService {
  /** The Reservations of a List, by Wish, or `null` when this reader may not know about them. */
  static async forList(client: QueryClientContract, viewer: Viewer, listId: string) {
    const me = this.person(viewer)
    if (!me) return null
    const list = await visibleLists(client, me).where('lists.id', listId).first()
    if (!list || list.person_id === me) return null
    const acted = await this.actedFor(client, me)
    const rows = await client
      .from('reservations')
      .join('people', 'people.id', 'reservations.giver_person_id')
      .leftJoin('wish_variants', 'wish_variants.id', 'reservations.variant_id')
      .where('reservations.list_id', listId)
      .whereNotNull('reservations.wish_id')
      .select(
        'reservations.id',
        'reservations.wish_id',
        'reservations.status',
        'reservations.variant_id',
        'people.id as giver_id',
        'people.name',
        'people.color',
        'people.shape'
      )
      // A Variant that was taken away is still the one being given.
      .select(
        client.raw(
          "coalesce(wish_variants.name, json_extract(reservations.snapshot, '$.variant.name')) as variant"
        )
      )
    return new Map<string, WishReservation>(
      rows.map((row) => [
        row.wish_id,
        {
          id: row.id,
          wishId: row.wish_id,
          status: row.status,
          giver: { id: row.giver_id, name: row.name, color: row.color, shape: row.shape },
          acted: acted.has(row.giver_id),
          variantId: row.variant_id,
          variant: row.variant,
        },
      ])
    )
  }

  /**
   * A Wish this reader could offer, before any look at its state. Never one of their own, nor one
   * offered in the name of its Recipient by who manages them: `giverId` is what the request says,
   * not checked yet. Someone who does not manage the Recipient is refused later, like for anyone.
   */
  static async giftable(
    client: QueryClientContract,
    viewer: Viewer,
    wishId: string,
    giverId?: unknown
  ): Promise<GiftableWish | null> {
    const me = this.person(viewer)
    if (!me) return null
    const wish = await visibleWishes(client, me)
      .where('wishes.id', wishId)
      .select('wishes.received_at')
      .first()
    const list =
      wish && (await visibleLists(client, me).where('lists.id', wish.list_id).firstOrFail())
    if (!wish || !list || list.person_id === me) return null
    if (typeof giverId === 'string' && giverId.toLowerCase() === list.person_id) {
      const acted = await this.actedFor(client, me)
      if (acted.has(list.person_id)) return null
    }
    return { wish, list, received: Reflect.get(wish, 'received_at') !== null }
  }

  /**
   * Gives as `giverId`, who must be one of the People this reader may give for on this List.
   * The unique constraint decides between two givers, not an earlier read.
   */
  static async reserve(
    trx: TransactionClientContract,
    viewer: Viewer,
    { wish, list, received }: GiftableWish,
    { giverId, variantId }: { giverId: string; variantId: string | null }
  ): Promise<ReservationRefusal | null> {
    const me = this.person(viewer)
    if (received || list.archived_at) return { reason: 'closed' }
    const givers = me ? await giversFor(trx, me, list) : []
    if (!givers.some(({ id }) => id === giverId)) return { reason: 'giver' }
    const variants = await variantsOf(trx, [wish.id])
    const variant = variants.find(({ id }) => id === variantId)
    if (variants.length ? !variant : variantId) return { reason: 'variant' }
    const recipient = await trx.from('people').where('id', list.person_id).firstOrFail()
    const id = randomUUIDv7()
    const snapshot: Snapshot = {
      recipientName: recipient.name,
      listName: list.name,
      occasionOn: list.occasion_on,
      title: wish.title,
      note: wish.note,
      url: wish.url,
      priceCents: wish.price_cents,
      imageId: wish.image_id,
      variant: variant ? description(variant) : null,
      variantKept: false,
      variants: variants.map(description),
    }
    await trx
      .table('reservations')
      .insert({
        id,
        giver_person_id: giverId,
        recipient_person_id: list.person_id,
        list_id: list.id,
        wish_id: wish.id,
        variant_id: variant?.id ?? null,
        status: 'reserved',
        snapshot: JSON.stringify(snapshot),
      })
      .onConflict('wish_id')
      .ignore()
    const winner = await trx
      .from('reservations')
      .join('people', 'people.id', 'reservations.giver_person_id')
      .where('reservations.wish_id', wish.id)
      .select('reservations.id', 'people.id as giver_id', 'people.name')
      .firstOrFail()
    if (winner.id === id) return null
    return { reason: 'taken', by: winner.name, mine: winner.giver_id === me }
  }

  /**
   * A Reservation, for whoever may know it exists: its giver and their Managers, even without
   * access to the List any more, and the readers of the List. For anyone else, and always for the Recipient, `null`.
   */
  static async reservation(
    client: QueryClientContract,
    viewer: Viewer,
    id: string
  ): Promise<OpenReservation | null> {
    const me = this.person(viewer)
    if (!me) return null
    const reservation = await Reservation.query({ client }).where('id', id).first()
    if (!reservation || reservation.recipientPersonId === me) return null
    const people = await this.actedFor(client, me)
    const acted = people.has(reservation.giverPersonId)
    if (acted) return { reservation, acted }
    const known =
      reservation.listId &&
      (await visibleLists(client, me).where('lists.id', reservation.listId).first())
    return known ? { reservation, acted } : null
  }

  static async setStatus(
    trx: TransactionClientContract,
    { id }: Reservation,
    status: ReservationStatus
  ) {
    await trx.from('reservations').where('id', id).update({ status, updated_at: now() })
  }

  /** Follows the Wish as it is now, so only while the giver sees it themselves. */
  static async setVariant(
    trx: TransactionClientContract,
    viewer: Viewer,
    { id, wishId, giverPersonId, snapshot }: Reservation,
    variantId: string
  ) {
    const found = wishId && (await this.giftable(trx, viewer, wishId))
    const me = this.person(viewer)
    if (!found || !me) return false
    const givers = await giversFor(trx, me, found.list)
    if (!givers.some((giver) => giver.id === giverPersonId)) return false
    const variants = await variantsOf(trx, [found.wish.id])
    const variant = variants.find((row) => row.id === variantId)
    if (!variant) return false
    const changed: Snapshot = { ...snapshot, variant: description(variant), variantKept: false }
    await trx
      .from('reservations')
      .where('id', id)
      .update({
        variant_id: variant.id,
        snapshot: JSON.stringify(changed),
        updated_at: now(),
      })
    return true
  }

  static async release(trx: TransactionClientContract, { id }: Reservation) {
    await trx.from('reservations').where('id', id).delete()
  }

  /** The giver keeps the images of the description they reserved, even once the Wish is gone. */
  static async keepsImage(client: QueryClientContract, viewer: Viewer, imageId: string) {
    const me = this.person(viewer)
    if (!me) return false
    const kept = await client
      .from('reservations')
      .joinRaw('join json_tree(reservations.snapshot) as part')
      .where('reservations.giver_person_id', me)
      .where((query) =>
        query
          .whereNull('reservations.recipient_person_id')
          .orWhereNot('reservations.recipient_person_id', me)
      )
      .where('part.key', 'imageId')
      .where('part.value', imageId)
      .select('reservations.id')
      .first()
    return kept !== null
  }

  // Called before a deletion that empties `wish_id`. They return nothing, so that the caller
  // cannot answer differently when something was reserved.

  static withdrawWish(trx: TransactionClientContract, wishId: string): Promise<void> {
    return this.withdraw(trx, trx.from('wishes').where('id', wishId))
  }

  static withdrawList(trx: TransactionClientContract, listId: string): Promise<void> {
    return this.withdraw(trx, trx.from('wishes').where('list_id', listId))
  }

  static withdrawPerson(trx: TransactionClientContract, personId: string): Promise<void> {
    const lists = trx.from('lists').where('person_id', personId).select('id')
    return this.withdraw(trx, trx.from('wishes').whereIn('list_id', lists))
  }

  private static async withdraw(
    trx: TransactionClientContract,
    wishes: ReturnType<TransactionClientContract['from']>
  ): Promise<void> {
    await trx
      .from('reservations')
      .whereIn('wish_id', wishes.select('id'))
      .update({ withdrawn_at: now(), updated_at: now() })
  }

  private static async actedFor(client: QueryClientContract, me: string) {
    const people = await peopleActedFor(client, me).select('people.id')
    return new Set(people.map(({ id }) => id))
  }

  /** Guests come with the sharing links: until then they learn nothing. */
  private static person(viewer: Viewer) {
    return viewer.kind === 'person' ? viewer.personId : null
  }
}

function now() {
  return new Date().toISOString()
}

function description({ name, price_cents: priceCents, url, image_id: imageId }: Variant) {
  return { name, priceCents, url, imageId }
}
