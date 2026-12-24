import { randomUUIDv7 } from 'node:crypto'
import db from '@adonisjs/lucid/services/db'

/** Writes a Reservation without a request. `described` replaces parts of its copy. */
export async function makeReservation(
  giverId: string,
  wishId: string,
  { id = randomUUIDv7(), status = 'reserved', variantId = null as string | null } = {},
  described: Record<string, unknown> = {}
) {
  const wish = await db.from('wishes').where('id', wishId).firstOrFail()
  const list = await db.from('lists').where('id', wish.list_id).firstOrFail()
  await db.table('reservations').insert({
    id,
    giver_person_id: giverId,
    recipient_person_id: list.person_id,
    list_id: list.id,
    wish_id: wishId,
    variant_id: variantId,
    status,
    snapshot: JSON.stringify({
      recipientName: 'Destinataire',
      listName: list.name,
      occasionOn: list.occasion_on,
      title: wish.title,
      note: wish.note,
      url: wish.url,
      priceCents: wish.price_cents,
      imageId: wish.image_id,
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

export async function onlyReservation() {
  const row = await db.from('reservations').firstOrFail()
  return { ...row, snapshot: JSON.parse(row.snapshot) }
}

/** Removes them first: emptying `people` alone would break their constraint. */
export async function clearPeople() {
  await db.from('reservations').delete()
  for (const table of ['people', 'groups', 'images', 'sessions']) await db.from(table).delete()
}
