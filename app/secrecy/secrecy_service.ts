import { randomUUIDv7 } from 'node:crypto'
import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database'
import { giversFor, peopleActedFor, visibleLists, type List } from '#services/lists'
import { columns, variantsOf, visibleWishes, type Variant, type WishInput } from '#services/wishes'
import type { Avatar } from '../../inertia/avatar_palette.js'
import {
  changesOf,
  fingerprint,
  lostVariant,
  renewed,
  withVariant,
  type Current,
} from './gift_copy.js'
import {
  countUnread,
  markRead,
  readNotifications,
  tellAppointment,
  tellGivers,
} from './notifications.js'
import Reservation, { type ReservationStatus, type Snapshot } from './reservation.js'
import type { ReadSurprise, Surprise } from './surprise.js'
import type { Viewer } from './viewer.js'

export type { ReadSurprise } from './surprise.js'

export type GiftReservation = {
  id: string
  status: ReservationStatus
  giver: Avatar & { id: string; name: string }
  /** Whether this reader gives it, or manages the Person who does. */
  acted: boolean
  variantId: string | null
  variant: string | null
}
type Described = Pick<Surprise, 'id' | 'title' | 'note' | 'url' | 'price_cents' | 'image_id'>
/** A Wish or a Surprise. `closed` when nobody may reserve it any more. */
export type Giftable = {
  column: 'wish_id' | 'surprise_id'
  gift: Described
  list: List
  closed: boolean
}
/** A Reservation as its giver finds it in « Mes cadeaux ». */
export type KeptGift = {
  id: string
  status: ReservationStatus
  copy: Snapshot
  variantId: string | null
  isSurprise: boolean
  recipient: (Avatar & { id: string; name: string }) | null
  /** The List as it is now, only while its page answers this reader: else the copy says it all. */
  list: List | null
  state: 'open' | 'received' | 'archived' | 'withdrawn' | 'inaccessible'
  acknowledged: boolean
  /** What the Wish or the Surprise says now. Only an open gift is compared to its copy. */
  now: ReturnType<typeof compared> | null
  /** The Wish or the Surprise to open, only while its page answers this reader. */
  giftId: string | null
}
export type SurpriseInput = Pick<WishInput, 'title' | 'note' | 'url' | 'priceCents' | 'imageId'>
export type OpenReservation = { reservation: Reservation; acted: boolean }
export type ReservationRefusal =
  | { reason: 'closed' }
  | { reason: 'giver' }
  | { reason: 'variant' }
  | { reason: 'taken'; by: string; mine: boolean }

/**
 * The only reader and writer of Secrets: see docs/secrecy.md. Reading takes a `Viewer`, and the
 * Recipient gets `null`, whatever the state. What the Recipient does returns nothing at all.
 *
 * The access and the Secret are read in the same state of the database: in one query, or in one
 * transaction, that of the caller if there is one. Losing the List in between would else show what
 * came after.
 */
export class SecrecyService {
  /** The Reservations of a List, by Wish or Surprise, or `null` when this reader may not know about them. */
  static forList(client: QueryClientContract, viewer: Viewer, listId: string) {
    return client.transaction((trx) => this.readReservations(trx, viewer, listId))
  }

  /**
   * All a Guest who is not the Recipient learns: which Wishes of a List are taken, in its order. A
   * list of identifiers has no room for a name, a status, a Variant or a Surprise. A received Wish
   * is never in it: « Reçu » reads the same, reserved or not. `null` for everyone else, whatever
   * the state.
   */
  static async takenWishes(
    client: QueryClientContract,
    viewer: Viewer,
    listId: string
  ): Promise<string[] | null> {
    if (viewer.kind !== 'guest' || !viewer.confirmedNotRecipient) return null
    const wishes = await client
      .from('wishes')
      .where('list_id', listId)
      .whereNull('received_at')
      .whereIn('id', client.from('reservations').whereNotNull('wish_id').select('wish_id'))
      .orderBy(['position', 'id'])
      .select('id')
    return wishes.map(({ id }) => id)
  }

  /**
   * A List whose Secrets this reader may know, before any look at its state. Never one of their
   * own, nor one where who manages its Recipient acts in their name: `actorId` is what the request
   * says, not checked yet. Someone who does not manage the Recipient is refused later, like for
   * anyone.
   */
  static async openList(
    trx: TransactionClientContract,
    viewer: Viewer,
    listId: string,
    actorId?: unknown
  ): Promise<List | null> {
    const me = this.person(viewer)
    if (!me) return null
    const list = await visibleLists(trx, me).where('lists.id', listId).first()
    if (!list || list.person_id === me) return null
    if (typeof actorId === 'string' && actorId.toLowerCase() === list.person_id) {
      const acted = await this.actedFor(trx, me)
      if (acted.has(list.person_id)) return null
    }
    return list
  }

  /** A Wish this reader could offer, with the same rule as for its List. */
  static async giftable(
    trx: TransactionClientContract,
    viewer: Viewer,
    wishId: string,
    giverId?: unknown
  ): Promise<Giftable | null> {
    const me = this.person(viewer)
    if (!me) return null
    const wish = await visibleWishes(trx, me).where('wishes.id', wishId).first()
    const list = wish && (await this.openList(trx, viewer, wish.list_id, giverId))
    if (!wish || !list) return null
    const closed = wish.received_at !== null || list.archived_at !== null
    return { column: 'wish_id', gift: wish, list, closed }
  }

  static async giftableSurprise(
    trx: TransactionClientContract,
    viewer: Viewer,
    surpriseId: string,
    giverId?: unknown
  ): Promise<Giftable | null> {
    const found = await this.surprise(trx, viewer, surpriseId)
    const list = found && (await this.openList(trx, viewer, found.list.id, giverId))
    if (!list) return null
    return {
      column: 'surprise_id',
      gift: found.surprise,
      list,
      closed: list.archived_at !== null,
    }
  }

  /**
   * Gives as `giverId`, who must be one of the People this reader may give for on this List.
   * The unique constraint decides between two givers, not an earlier read.
   */
  static async reserve(
    trx: TransactionClientContract,
    viewer: Viewer,
    { column, gift, list, closed }: Giftable,
    { giverId, variantId }: { giverId: string; variantId: string | null }
  ): Promise<ReservationRefusal | null> {
    const me = this.person(viewer)
    if (closed) return { reason: 'closed' }
    const givers = me ? await giversFor(trx, me, list) : []
    if (!givers.some(({ id }) => id === giverId)) return { reason: 'giver' }
    const variants = column === 'wish_id' ? await variantsOf(trx, [gift.id]) : []
    const variant = variants.find(({ id }) => id === variantId)
    if (variants.length ? !variant : variantId) return { reason: 'variant' }
    const recipient = await trx.from('people').where('id', list.person_id).firstOrFail()
    const id = randomUUIDv7()
    const snapshot: Snapshot = {
      recipientName: recipient.name,
      recipientColor: recipient.color,
      recipientShape: recipient.shape,
      listName: list.name,
      occasionOn: list.occasion_on,
      title: gift.title,
      note: gift.note,
      url: gift.url,
      priceCents: gift.price_cents,
      imageId: gift.image_id,
      variant: variant ? description(variant) : null,
      variantKept: false,
      variants: variants.map(description),
      ...(column === 'surprise_id' ? { surprise: true } : {}),
    }
    await trx
      .table('reservations')
      .insert({
        id,
        giver_person_id: giverId,
        recipient_person_id: list.person_id,
        list_id: list.id,
        [column]: gift.id,
        variant_id: variant?.id ?? null,
        status: 'reserved',
        snapshot: JSON.stringify(snapshot),
      })
      .onConflict(column)
      .ignore()
    const winner = await trx
      .from('reservations')
      .join('people', 'people.id', 'reservations.giver_person_id')
      .where(`reservations.${column}`, gift.id)
      .select('reservations.id', 'people.id as giver_id', 'people.name')
      .firstOrFail()
    if (winner.id === id) return null
    return { reason: 'taken', by: winner.name, mine: winner.giver_id === me }
  }

  /**
   * A Reservation, for whoever may know it exists: its giver and their Managers, even without
   * access to the List any more, and the readers of the List as long as the Wish or the Surprise is
   * there. For anyone else, and always for the Recipient, `null`.
   */
  static async reservation(
    trx: TransactionClientContract,
    viewer: Viewer,
    id: string
  ): Promise<OpenReservation | null> {
    const me = this.person(viewer)
    if (!me) return null
    const reservation = await Reservation.query({ client: trx }).where('id', id).first()
    if (!reservation || reservation.recipientPersonId === me) return null
    const people = await this.actedFor(trx, me)
    const acted = people.has(reservation.giverPersonId)
    if (acted) return { reservation, acted }
    // Once its gift is withdrawn, it is only the giver's own trace.
    const { listId, wishId, surpriseId } = reservation
    const known =
      listId &&
      (wishId || surpriseId) &&
      (await visibleLists(trx, me).where('lists.id', listId).first())
    return known ? { reservation, acted } : null
  }

  static async setStatus(
    trx: TransactionClientContract,
    { id }: Reservation,
    status: ReservationStatus
  ) {
    await trx.from('reservations').where('id', id).update({ status, updated_at: now() })
  }

  /** Follows the Wish as it is now, so only while it can be reserved and the giver sees it themselves. */
  static async setVariant(
    trx: TransactionClientContract,
    viewer: Viewer,
    { id, wishId, giverPersonId, variantId: current, snapshot }: Reservation,
    variantId: string
  ): Promise<'archived' | 'received' | 'variant' | null> {
    const found = wishId && (await this.giftable(trx, viewer, wishId))
    const me = this.person(viewer)
    if (!found || !me) return 'variant'
    if (found.list.archived_at) return 'archived'
    if (found.closed) return 'received'
    const givers = await giversFor(trx, me, found.list)
    if (!givers.some((giver) => giver.id === giverPersonId)) return 'variant'
    const variants = await variantsOf(trx, [found.gift.id])
    const descriptions = variants.map((row) => description(row))
    const chosen = descriptions.find((variant) => variant.id === variantId)
    if (!chosen) return 'variant'
    // Saved as it was: what changed about it is still to be seen.
    if (variantId === current) return null
    const changed = withVariant(snapshot, descriptions, current, chosen)
    await trx
      .from('reservations')
      .where('id', id)
      .update({
        variant_id: variantId,
        snapshot: JSON.stringify(changed),
        updated_at: now(),
      })
    return null
  }

  /** With `actorId`, an Admin releases what someone else gives: the giver has to know. */
  static async release(trx: TransactionClientContract, { id }: Reservation, actorId?: string) {
    const reservation = () => trx.from('reservations').where('id', id)
    if (actorId) await tellGivers(trx, actorId, 'reservation_released', reservation())
    await reservation().delete()
  }

  /**
   * What a Person gives, or `null` when this reader does not act for them. What is meant for the
   * reader is left out before anything is counted, whatever became of its List. The right and the
   * gifts are read in the same state.
   */
  static gifts(client: QueryClientContract, viewer: Viewer, giverId: string) {
    return client.transaction(async (trx) => {
      const me = this.person(viewer)
      if (!me) return null
      const people = await this.actedFor(trx, me)
      if (!people.has(giverId)) return null
      const reservations = await Reservation.query({ client: trx })
        .where('giverPersonId', giverId)
        .where((query) => query.whereNull('recipientPersonId').orWhereNot('recipientPersonId', me))
        .orderBy('id')
      return this.keptGifts(trx, me, giverId, reservations)
    })
  }

  /** One of these gifts and who gives it, or `null`, for the Recipient as for a reader of the List. */
  static gift(client: QueryClientContract, viewer: Viewer, id: string) {
    return client.transaction(async (trx) => {
      const me = this.person(viewer)
      const found = await this.reservation(trx, viewer, id)
      if (!me || !found?.acted) return null
      const giverId = found.reservation.giverPersonId
      const [gift] = await this.keptGifts(trx, me, giverId, [found.reservation])
      return { gift: gift!, giverId }
    })
  }

  /**
   * The giver has seen a change, a withdrawal, or keeps a Variant that was taken away. `seen` names
   * the state they were shown: `stale` when it is not the current one, whatever the reason.
   */
  static async acknowledge(
    trx: TransactionClientContract,
    viewer: Viewer,
    id: string,
    { seen, keepVariant }: { seen: unknown; keepVariant: boolean }
  ): Promise<'missing' | 'stale' | null> {
    const found = await this.gift(trx, viewer, id)
    if (!found) return 'missing'
    const { status, copy, list, recipient, now: current, state, variantId } = found.gift
    // Nothing here touches `updated_at`: the Reservation itself has not changed.
    const row = trx.from('reservations').where('id', id)
    if (state === 'withdrawn') {
      if (seen !== 'withdrawn' || keepVariant) return 'stale'
      await row.whereNull('acknowledged_at').update({ acknowledged_at: now() })
      return null
    }
    if (!current || !list || seen !== current.seen) return 'stale'
    if (keepVariant && !(current.lostVariant && status === 'bought')) return 'stale'
    const snapshot: Snapshot = keepVariant
      ? { ...copy, variantKept: true }
      : {
          ...renewed(copy, current.state, variantId),
          listName: list.name,
          occasionOn: list.occasion_on,
          ...(recipient && {
            recipientName: recipient.name,
            recipientColor: recipient.color,
            recipientShape: recipient.shape,
          }),
        }
    await row.update({ snapshot: JSON.stringify(snapshot) })
    return null
  }

  /**
   * The gifts of one giver next to the current state of their Wish or Surprise. It is only read
   * where the giver still sees the List themselves, and this reader too.
   */
  private static async keptGifts(
    trx: TransactionClientContract,
    me: string,
    giverId: string,
    reservations: Reservation[]
  ): Promise<KeptGift[]> {
    const lists = await visibleLists(trx, me, { evenArchived: true })
      .whereIn(
        'lists.id',
        reservations.flatMap(({ listId }) => listId ?? [])
      )
      .whereIn(
        'lists.id',
        visibleLists(trx, giverId, { evenArchived: true, alone: true })
          .clearSelect()
          .select('lists.id')
      )
    const listIds = lists.map(({ id }) => id)
    // Both must still open it by the ordinary rule, which leaves out most archived Lists.
    const rows = await visibleLists(trx, me)
      .whereIn('lists.id', listIds)
      .whereIn(
        'lists.id',
        visibleLists(trx, giverId, { alone: true }).clearSelect().select('lists.id')
      )
    const opened = new Set(rows.map(({ id }) => id))
    const wishIds = reservations.flatMap(({ wishId }) => wishId ?? [])
    const wishes = await trx
      .query<Described & { received_at: string | null }>()
      .from('wishes')
      .whereIn('id', wishIds)
      .whereIn('list_id', listIds)
    const surprises = await trx
      .query<Described>()
      .from('surprises')
      .whereIn(
        'id',
        reservations.flatMap(({ surpriseId }) => surpriseId ?? [])
      )
      .whereIn('list_id', listIds)
    const gifts = new Map(
      [...surprises.map((row) => ({ ...row, received_at: null })), ...wishes].map((row) => [
        row.id,
        row,
      ])
    )
    const variants = await variantsOf(trx, wishIds)
    const recipients = await trx
      .query<Avatar & { id: string; name: string }>()
      .from('people')
      .whereIn(
        'id',
        reservations.flatMap(({ recipientPersonId }) => recipientPersonId ?? [])
      )
      .select('id', 'name', 'color', 'shape')
    return reservations.map((reservation) => {
      const { id, status, snapshot: copy, variantId, wishId, surpriseId } = reservation
      const gift = gifts.get(wishId ?? surpriseId ?? '')
      const list = (gift && lists.find((row) => row.id === reservation.listId)) ?? null
      const state = reservation.withdrawnAt
        ? 'withdrawn'
        : !gift || !list
          ? 'inaccessible'
          : gift.received_at
            ? 'received'
            : list.archived_at
              ? 'archived'
              : 'open'
      const readable = list !== null && opened.has(list.id)
      return {
        id,
        status,
        copy,
        variantId,
        isSurprise: surpriseId !== null || copy.surprise === true,
        recipient: recipients.find((person) => person.id === reservation.recipientPersonId) ?? null,
        list: readable ? list : null,
        state,
        acknowledged: reservation.acknowledgedAt !== null,
        now:
          state === 'open'
            ? compared(
                gift!,
                variants.filter((variant) => variant.wish_id === wishId),
                reservation
              )
            : null,
        giftId: gift && readable ? gift.id : null,
      }
    })
  }

  /**
   * The Surprises of a List, oldest first, or `null` when this reader may not know about them. An
   * empty List of Surprises and the `null` of the Recipient must never be told apart by D.
   */
  static surprises(client: QueryClientContract, viewer: Viewer, listId: string) {
    return client.transaction(async (trx) => {
      const me = this.person(viewer)
      if (!me || !(await this.openList(trx, viewer, listId))) return null
      return this.readSurprises(trx, me, (query) => query.where('surprises.list_id', listId))
    })
  }

  /** A Surprise and its List, or `null`, for the Recipient as for an unknown identifier. */
  static surprise(client: QueryClientContract, viewer: Viewer, id: string) {
    return client.transaction(async (trx) => {
      const me = this.person(viewer)
      if (!me) return null
      const [surprise] = await this.readSurprises(trx, me, (query) =>
        query.where('surprises.id', id)
      )
      const list = surprise && (await this.openList(trx, viewer, surprise.list_id))
      return list ? { surprise, list } : null
    })
  }

  /** Whether `authorId` is one of the People this reader may give for, so propose for, on this List. */
  static async mayPropose(
    client: QueryClientContract,
    viewer: Viewer,
    list: List,
    authorId: string
  ) {
    const me = this.person(viewer)
    const authors = me ? await giversFor(client, me, list) : []
    return authors.some(({ id }) => id === authorId)
  }

  /**
   * Proposes as `authorId`, once `mayPropose` allows it in this transaction. With `giving`, the
   * author offers it too: both are written, or none.
   */
  static async addSurprise(
    trx: TransactionClientContract,
    viewer: Viewer,
    list: List,
    { authorId, giving, ...input }: SurpriseInput & { authorId: string; giving: boolean }
  ) {
    const me = this.person(viewer)
    if (!me) return
    const id = randomUUIDv7()
    await trx.table('surprises').insert({
      id,
      list_id: list.id,
      author_person_id: authorId,
      title: input.title,
      note: input.note,
      ...(await columns(trx, me, input, null, 'imageId')),
    })
    const gift = giving && (await this.giftableSurprise(trx, viewer, id))
    if (!gift) return
    const refusal = await this.reserve(trx, viewer, gift, { giverId: authorId, variantId: null })
    // Undoes the Surprise as well: the form promised both.
    if (refusal) throw new Error('The Surprise could not be reserved by its author')
  }

  static async changeSurprise(
    trx: TransactionClientContract,
    viewer: Viewer,
    { id, image_id: current }: Surprise,
    input: SurpriseInput
  ) {
    const me = this.person(viewer)
    if (!me) return
    await this.changing(trx, me, 'surprise_id', id, async () => {
      await trx
        .from('surprises')
        .where('id', id)
        .update({
          title: input.title,
          note: input.note,
          updated_at: now(),
          ...(await columns(trx, me, input, current, 'imageId')),
        })
    })
  }

  /** Whoever offered it keeps what they reserved, as for a Wish. */
  static async removeSurprise(trx: TransactionClientContract, viewer: Viewer, { id }: Surprise) {
    const me = this.person(viewer)
    if (!me) return
    await this.withdraw(trx, me, 'surprise_id', trx.from('surprises').where('id', id))
    await trx.from('surprises').where('id', id).delete()
  }

  /**
   * Whether a Secret shows this image to the reader: a Surprise they see, or the description they
   * or someone they manage reserved, which they keep even once the gift is gone. Each query checks
   * the right it reads by.
   */
  static async showsImage(client: QueryClientContract, viewer: Viewer, imageId: string) {
    const me = this.person(viewer)
    if (!me) return false
    const seen = await visibleLists(client, me)
      .join('surprises', 'surprises.list_id', 'lists.id')
      .whereNot('lists.person_id', me)
      .where('surprises.image_id', imageId)
      .first()
    if (seen) return true
    const kept = await client
      .from('reservations')
      .joinRaw('join json_tree(reservations.snapshot) as part')
      .whereIn('reservations.giver_person_id', peopleActedFor(client, me).select('people.id'))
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

  /** The images a Surprise or a copy keeps, for the maintenance only: no reader ever sees them. */
  static heldImages(client: QueryClientContract) {
    return client
      .from('surprises')
      .whereNotNull('image_id')
      .select('image_id')
      .union((query) =>
        query
          .from('reservations')
          .joinRaw('join json_tree(reservations.snapshot) as part')
          .where('part.key', 'imageId')
          .whereNotNull('part.value')
          .select('part.value')
      )
  }

  /**
   * Runs a change of a Wish and tells whoever offers it, unless nothing they compare has changed:
   * see `compared`. The queries are the same whether it is reserved or not.
   */
  static changingWish(
    trx: TransactionClientContract,
    actorId: string,
    wishId: string,
    change: () => Promise<void>
  ): Promise<void> {
    return this.changing(trx, actorId, 'wish_id', wishId, change)
  }

  private static async changing(
    trx: TransactionClientContract,
    actorId: string,
    column: Giftable['column'],
    id: string,
    change: () => Promise<void>
  ): Promise<void> {
    const state = async () => {
      const table = column === 'wish_id' ? 'wishes' : 'surprises'
      const gift = await trx.query<Described>().from(table).where('id', id).firstOrFail()
      return fingerprint(described(gift, await variantsOf(trx, [id])), null)
    }
    const before = await state()
    await change()
    if ((await state()) === before) return
    const reservations = trx.from('reservations').where(column, id)
    await tellGivers(trx, actorId, 'wish_changed', reservations, { onlyIfVisible: true })
  }

  /**
   * Notes a Wish as received, or takes it back. Whoever offers it keeps their Reservation: like the
   * methods below, it returns nothing that would tell the caller there is one.
   */
  static async receiveWish(
    trx: TransactionClientContract,
    wishId: string,
    received: boolean,
    actorId: string
  ): Promise<void> {
    const changed = await trx
      .from('wishes')
      .where('id', wishId)
      .if(received, (wish) => wish.whereNull('received_at'))
      .update({ received_at: received ? now() : null })
    if (!received || !Number(changed)) return
    const reservations = trx.from('reservations').where('wish_id', wishId)
    await tellGivers(trx, actorId, 'wish_received', reservations, { onlyIfVisible: true })
  }

  /** Tells the managed Person and their new Managers: nothing here is a Secret, but the center is. */
  static appointed(
    trx: TransactionClientContract,
    actorId: string,
    managedId: string,
    managerIds: string[]
  ) {
    return tellAppointment(trx, actorId, managedId, managerIds)
  }

  // Called before a deletion that empties `wish_id` or `surprise_id`. They return nothing, so that
  // the caller cannot answer differently when something was proposed or reserved.

  static withdrawWish(
    trx: TransactionClientContract,
    wishId: string,
    actorId: string
  ): Promise<void> {
    return this.withdraw(trx, actorId, 'wish_id', trx.from('wishes').where('id', wishId))
  }

  static withdrawList(
    trx: TransactionClientContract,
    listId: string,
    actorId: string
  ): Promise<void> {
    return this.withdrawLists(trx, actorId, trx.from('lists').where('id', listId))
  }

  /** Before their Recipient goes, all their gifts get one mark: see `recipientGone`. */
  static async withdrawPerson(
    trx: TransactionClientContract,
    personId: string,
    actorId: string
  ): Promise<void> {
    await this.withdrawLists(trx, actorId, trx.from('lists').where('person_id', personId))
    await trx
      .from('reservations')
      .where('recipient_person_id', personId)
      .update({
        snapshot: trx.raw("json_set(snapshot, '$.recipientGone', ?)", [randomUUIDv7()]),
      })
  }

  private static async withdrawLists(
    trx: TransactionClientContract,
    actorId: string,
    lists: ReturnType<TransactionClientContract['from']>
  ): Promise<void> {
    const rows = await lists.select('id')
    const ids = rows.map(({ id }) => id)
    await this.withdraw(trx, actorId, 'wish_id', trx.from('wishes').whereIn('list_id', ids))
    await this.withdraw(trx, actorId, 'surprise_id', trx.from('surprises').whereIn('list_id', ids))
  }

  private static async withdraw(
    trx: TransactionClientContract,
    actorId: string,
    column: Giftable['column'],
    gifts: ReturnType<TransactionClientContract['from']>
  ): Promise<void> {
    const reservations = trx.from('reservations').whereIn(column, gifts.select('id'))
    await tellGivers(trx, actorId, 'wish_withdrawn', reservations.clone())
    await reservations.update({
      withdrawn_at: now(),
      updated_at: now(),
      // Its identifier goes with the Surprise: the copy has to say what it was.
      ...(column === 'surprise_id' && {
        snapshot: trx.raw("json_set(snapshot, '$.surprise', json('true'))"),
      }),
    })
  }

  /** The notifications of this reader, the most recent first, 30 a page. */
  static async notifications(client: QueryClientContract, viewer: Viewer, page: number) {
    const me = this.person(viewer)
    return me ? readNotifications(client, me, page) : { more: false, notifications: [] }
  }

  static async unreadNotifications(client: QueryClientContract, viewer: Viewer) {
    const me = this.person(viewer)
    return me ? countUnread(client, me) : 0
  }

  /** Marks it as read, and returns what it leads to: `null` for one that is not theirs. */
  static async openNotification(trx: TransactionClientContract, viewer: Viewer, id: string) {
    const me = this.person(viewer)
    return me ? markRead(trx, me, id) : null
  }

  static async readNotifications(trx: TransactionClientContract, viewer: Viewer) {
    const me = this.person(viewer)
    if (me) await markRead(trx, me)
  }

  private static async readReservations(
    trx: TransactionClientContract,
    viewer: Viewer,
    listId: string
  ) {
    const me = this.person(viewer)
    if (!me || !(await this.openList(trx, viewer, listId))) return null
    const acted = await this.actedFor(trx, me)
    const rows = await trx
      .from('reservations')
      .join('people', 'people.id', 'reservations.giver_person_id')
      .leftJoin('wish_variants', 'wish_variants.id', 'reservations.variant_id')
      .where('reservations.list_id', listId)
      .whereNull('reservations.withdrawn_at')
      .select(
        'reservations.id',
        'reservations.wish_id',
        'reservations.surprise_id',
        'reservations.status',
        'reservations.variant_id',
        'people.id as giver_id',
        'people.name',
        'people.color',
        'people.shape'
      )
      // A Variant that was taken away is still the one being given.
      .select(
        trx.raw(
          "coalesce(wish_variants.name, json_extract(reservations.snapshot, '$.variant.name')) as variant"
        )
      )
    return new Map<string, GiftReservation>(
      rows.map((row) => [
        row.wish_id ?? row.surprise_id,
        {
          id: row.id,
          status: row.status,
          giver: { id: row.giver_id, name: row.name, color: row.color, shape: row.shape },
          acted: acted.has(row.giver_id),
          variantId: row.variant_id,
          variant: row.variant,
        },
      ])
    )
  }

  private static async readSurprises(
    trx: TransactionClientContract,
    me: string,
    scope: (query: ReturnType<TransactionClientContract['from']>) => unknown
  ): Promise<ReadSurprise[]> {
    const query = trx.from('surprises')
    scope(query)
    const rows = await query
      .leftJoin('people', 'people.id', 'surprises.author_person_id')
      .select('surprises.*', 'people.name', 'people.color', 'people.shape')
      .orderBy(['surprises.created_at', 'surprises.id'])
    const people = await this.actedFor(trx, me)
    return rows.map(({ name, color, shape, ...surprise }) => ({
      ...(surprise as Surprise),
      author: name === null ? null : { id: surprise.author_person_id, name, color, shape },
      acted: people.has(surprise.author_person_id),
    }))
  }

  private static async actedFor(client: QueryClientContract, me: string) {
    const people = await peopleActedFor(client, me).select('people.id')
    return new Set(people.map(({ id }) => id))
  }

  /** A Guest is nobody here: `takenWishes` is all they can read. */
  private static person(viewer: Viewer) {
    return viewer.kind === 'person' ? viewer.personId : null
  }
}

function now() {
  return new Date().toISOString()
}

function description({ id, name, price_cents: priceCents, url, image_id: imageId }: Variant) {
  return { id, name, priceCents, url, imageId }
}

function described(gift: Described, variants: Variant[]): Current {
  return {
    title: gift.title,
    note: gift.note,
    url: gift.url,
    priceCents: gift.price_cents,
    imageId: gift.image_id,
    variants: variants.map(description),
  }
}

function compared(gift: Described, variants: Variant[], reservation: Reservation) {
  const { snapshot, variantId, status } = reservation
  const state = described(gift, variants)
  return {
    state,
    variants,
    changes: changesOf(snapshot, state, variantId),
    lostVariant: lostVariant(snapshot, variantId, status),
    seen: fingerprint(state, variantId),
  }
}
