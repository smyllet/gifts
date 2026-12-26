import { randomUUIDv7 } from 'node:crypto'
import db from '@adonisjs/lucid/services/db'

/**
 * Writes the Reservation of a Wish or of a Surprise without a request. `described` replaces parts
 * of its copy.
 */
export async function makeReservation(
  giverId: string,
  giftId: string,
  { id = randomUUIDv7(), status = 'reserved', variantId = null as string | null } = {},
  described: Record<string, unknown> = {}
) {
  const surprise = await db.from('surprises').where('id', giftId).first()
  const gift = surprise ?? (await db.from('wishes').where('id', giftId).firstOrFail())
  const list = await db.from('lists').where('id', gift.list_id).firstOrFail()
  await db.table('reservations').insert({
    id,
    giver_person_id: giverId,
    recipient_person_id: list.person_id,
    list_id: list.id,
    [surprise ? 'surprise_id' : 'wish_id']: giftId,
    variant_id: variantId,
    status,
    snapshot: JSON.stringify({
      recipientName: 'Destinataire',
      listName: list.name,
      occasionOn: list.occasion_on,
      title: gift.title,
      note: gift.note,
      url: gift.url,
      priceCents: gift.price_cents,
      imageId: gift.image_id,
      variant: null,
      variantKept: false,
      variants: [],
      ...described,
    }),
  })
  return id
}

export function reservationOf(wishId: string) {
  return db.from('reservations').where('wish_id', wishId).first()
}

export function reservationOfSurprise(surpriseId: string) {
  return db.from('reservations').where('surprise_id', surpriseId).first()
}

export async function onlyReservation() {
  const row = await db.from('reservations').firstOrFail()
  return { ...row, snapshot: JSON.parse(row.snapshot) }
}

/** Removes them first: emptying `people` alone would break their constraint. */
export async function clearPeople() {
  await db.from('reservations').delete()
  for (const table of ['people', 'groups', 'images', 'sessions']) await db.from(table).delete()
}
