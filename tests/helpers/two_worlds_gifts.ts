import { randomUUIDv7, type UUID } from 'node:crypto'
import limiter from '@adonisjs/limiter/services/main'
import db from '@adonisjs/lucid/services/db'
import { demoPeople } from '#services/demo_account'
import { appoint, joinGroup, makeList, openAccount } from './lists.js'
import { makeNotification } from './notifications.js'
import { makeReservation } from './reservations.js'
import { makeShareLink } from './shares.js'
import { makeSurprise } from './surprises.js'
import { makeImage, makeVariants, makeWish } from './wishes.js'

const names = [
  'group',
  'otherGroup',
  'giver',
  'gone',
  'ward',
  'list',
  'draft',
  'archived',
  'doomed',
  'theirList',
  'free',
  'reserved',
  'bought',
  'chosen',
  'unshared',
  'old',
  'lost',
  'theirs',
  'image',
  'variantImage',
  'keptImage',
  'red',
  'green',
  'blue',
  'reservedGift',
  'boughtGift',
  'chosenGift',
  'unsharedGift',
  'oldGift',
  'lostGift',
  'withdrawnGift',
  'surpriseFree',
  'surpriseReserved',
  'surpriseBought',
  'surpriseUnshared',
  'surpriseOld',
  'surpriseLost',
  'surpriseImage',
  'surpriseKeptImage',
  'surpriseReservedGift',
  'surpriseBoughtGift',
  'surpriseOldGift',
  'surpriseLostGift',
  'surpriseWithdrawnGift',
  'notice',
  'giftNotice',
] as const
export type GiftIds = Record<(typeof names)[number], UUID>

/** The same identifiers serve both worlds. */
export const giftIds = () =>
  Object.fromEntries(names.map((name) => [name, randomUUIDv7()])) as GiftIds

/** The address by which a List is shared, the same in both worlds. */
export const linkOf = (listId: UUID) => `/p/${tokenOf(listId)}`
const tokenOf = (listId: UUID) => listId.replaceAll('-', '').padEnd(43, 'x')

/** The Surprises of the Lists of the Recipient, which only exist in world B. */
export const surpriseIds = (ids: GiftIds) => [
  ids.surpriseFree,
  ids.surpriseReserved,
  ids.surpriseBought,
  ids.surpriseUnshared,
  ids.surpriseOld,
  ids.surpriseLost,
]

/** The Reservations of what is given to the Recipient, which only exist in world B. */
export const reservationIds = (ids: GiftIds) => [
  ids.reservedGift,
  ids.boughtGift,
  ids.chosenGift,
  ids.unsharedGift,
  ids.oldGift,
  ids.lostGift,
  ids.withdrawnGift,
  ids.surpriseReservedGift,
  ids.surpriseBoughtGift,
  ids.surpriseOldGift,
  ids.surpriseLostGift,
  ids.surpriseWithdrawnGift,
]

/** What the copy of a Reservation holds: nothing of it may reach the Recipient. */
const witnesses = {
  recipientName: 'CANARY-RECIPIENT',
  recipientColor: 'CANARY-COLOR',
  recipientShape: 'CANARY-SHAPE',
  listName: 'CANARY-LIST',
  title: 'CANARY-TITLE',
  note: 'CANARY-NOTE',
  url: 'https://canary.test/CANARY-URL',
  variant: { name: 'CANARY-VARIANT', priceCents: 100, url: null, imageId: null },
}

/** An unread notification of `personId` on a gift for `recipientId`. */
export const makeGiftNotice = (personId: string, recipientId: string, ids: GiftIds) =>
  makeNotification(personId, {
    id: ids.giftNotice,
    type: 'wish_received',
    reservation_id: ids.reservedGift,
    recipient_person_id: recipientId,
    list_id: ids.list,
    data: JSON.stringify({ author: 'CANARY-AUTHOR', title: 'CANARY-NOTICE' }),
  })

const surprise = {
  note: 'CANARY-SURPRISE-NOTE',
  url: 'https://canary.test/CANARY-SURPRISE-URL',
  price_cents: 4321,
}

/**
 * Lists of `recipientId` in every state, seen by a member and a giver of their Group, and by another
 * giver who has left it. World B adds the Reservations, the Surprises and a notification about one of
 * them, and nothing else.
 */
export async function prepareGifts(
  world: 'A' | 'B',
  ids: GiftIds,
  recipientId: string,
  memberId: string,
  { managed = false, account = false, admin = false } = {}
) {
  const clear = async () => {
    // The tests of the suite all sign in from the same address.
    await limiter.clear()
    for (const table of [
      'notifications',
      'push_subscriptions',
      'reservations',
      'surprises',
      'managers',
      'lists',
      'images',
      'groups',
      'sessions',
      'passkeys',
    ])
      await db.from(table).delete()
    const accounts = db.from('accounts').select('person_id')
    await db.from('people').whereNotIn('id', accounts).orWhere('id', ids.giver).delete()
    for (const person of demoPeople) await db.from('people').where('id', person.id).update(person)
  }
  // Both worlds start from the same rows, whatever the tests before them have left.
  await clear()
  await db.table('people').multiInsert([
    { id: ids.giver, name: 'Rosétoile', color: 'mint' },
    // Only an Admin meets this name anywhere: for the others it is one more witness.
    { id: ids.gone, name: admin ? 'Fuselune' : 'CANARY-GIVER', color: 'sky' },
    { id: ids.ward, name: 'Plumevent', color: 'lime' },
  ])
  await db.table('groups').multiInsert([
    { id: ids.group, name: 'Rives', name_key: ids.group },
    { id: ids.otherGroup, name: 'Ailleurs', name_key: ids.otherGroup },
  ])
  for (const id of [recipientId, memberId, ids.giver, ids.ward]) await joinGroup(id, ids.group)
  await joinGroup(recipientId, ids.otherGroup)
  if (account) await openAccount(ids.giver)
  if (managed) await appoint(recipientId, ids.giver)
  await appoint(recipientId, ids.ward)

  for (const id of [ids.image, ids.variantImage, ids.keptImage]) await makeImage(recipientId, id)
  await makeList(recipientId, [ids.group], { id: ids.list, name: 'Brumefête' })
  await makeList(recipientId, [], { id: ids.draft, name: 'Brouillon' })
  await makeList(recipientId, [ids.group], { id: ids.archived, name: 'Passée', archived: true })
  await makeList(recipientId, [ids.group], {
    id: ids.doomed,
    name: 'Retirée',
    // Past, so that its page proposes to put it away.
    occasionOn: '2020-06-21',
  })
  await makeList(ids.giver, [ids.group], { id: ids.theirList, name: 'Autre fête' })
  for (const id of [ids.list, ids.archived]) await makeShareLink(id, tokenOf(id))
  await makeWish(ids.list, 'Libre', { id: ids.free })
  await makeWish(ids.list, 'Théière', {
    id: ids.reserved,
    image_id: ids.image,
    note: 'En fonte',
    url: 'https://exemple.test/theiere',
    price_cents: 4200,
  })
  await makeWish(ids.list, 'Bouilloire', { id: ids.bought, is_favorite: true })
  await makeWish(ids.list, 'Écharpe', { id: ids.chosen })
  await makeVariants(ids.chosen, ['Rouge', 'Verte', 'Bleue'], {}, [ids.red, ids.green, ids.blue])
  await db.from('wish_variants').where('id', ids.red).update({ image_id: ids.variantImage })
  await makeWish(ids.draft, 'Lampe', { id: ids.unshared })
  await makeWish(ids.archived, 'Vase', { id: ids.old })
  await makeWish(ids.doomed, 'Panier', { id: ids.lost })
  await makeWish(ids.theirList, 'Carnet', { id: ids.theirs })

  // The Recipient has one of their own in both worlds: a number, a page and an action to compare.
  await makeNotification(recipientId, {
    id: ids.notice,
    type: 'manager_added',
    data: JSON.stringify({ author: 'Rosétoile', managed: 'Plumevent' }),
  })

  if (world === 'B') {
    const add = makeReservation
    await add(ids.giver, ids.reserved, { id: ids.reservedGift }, witnesses)
    await add(ids.gone, ids.bought, { id: ids.boughtGift, status: 'bought' }, witnesses)
    await add(ids.giver, ids.chosen, { id: ids.chosenGift, variantId: ids.red }, witnesses)
    await add(ids.giver, ids.unshared, { id: ids.unsharedGift }, witnesses)
    await add(ids.giver, ids.old, { id: ids.oldGift, status: 'bought' }, witnesses)
    await add(ids.giver, ids.lost, { id: ids.lostGift }, witnesses)
    // A Wish that was withdrawn, whose image only its giver still has.
    const withdrawn = await makeWish(ids.list, 'Retiré')
    const kept = { ...witnesses, imageId: ids.keptImage }
    await add(ids.giver, withdrawn, { id: ids.withdrawnGift }, kept)
    await db
      .from('reservations')
      .where('id', ids.withdrawnGift)
      .update({ wish_id: null, withdrawn_at: new Date().toISOString() })
    await db.from('wishes').where('id', withdrawn).delete()

    await makeImage(ids.giver, ids.surpriseImage)
    await makeImage(ids.giver, ids.surpriseKeptImage)
    const propose = (list: string, author: string | null, id: UUID, title: string, more = {}) =>
      makeSurprise(list, author, `CANARY-${title}`, { ...surprise, id, ...more })
    const pictured = { image_id: ids.surpriseImage }
    await propose(ids.list, ids.giver, ids.surpriseFree, 'SURPRISE-FREE', pictured)
    await propose(ids.list, ids.gone, ids.surpriseReserved, 'SURPRISE-RESERVED')
    await propose(ids.list, ids.ward, ids.surpriseBought, 'SURPRISE-BOUGHT')
    await propose(ids.draft, ids.giver, ids.surpriseUnshared, 'SURPRISE-UNSHARED')
    await propose(ids.archived, null, ids.surpriseOld, 'SURPRISE-OLD')
    await propose(ids.doomed, ids.giver, ids.surpriseLost, 'SURPRISE-LOST')
    // Reserved by the one who proposes, by another member, and in the name of another.
    await add(ids.giver, ids.surpriseReserved, { id: ids.surpriseReservedGift }, witnesses)
    const bought = { id: ids.surpriseBoughtGift, status: 'bought' as const }
    await add(ids.gone, ids.surpriseBought, bought, witnesses)
    await add(ids.ward, ids.surpriseOld, { id: ids.surpriseOldGift }, witnesses)
    await add(ids.giver, ids.surpriseLost, { id: ids.surpriseLostGift }, witnesses)
    const removed = await makeSurprise(ids.list, ids.giver, 'CANARY-SURPRISE-REMOVED')
    const copy = { ...witnesses, imageId: ids.surpriseKeptImage }
    await add(ids.giver, removed, { id: ids.surpriseWithdrawnGift }, copy)
    await db
      .from('reservations')
      .where('id', ids.surpriseWithdrawnGift)
      .update({ surprise_id: null, withdrawn_at: new Date().toISOString() })
    await db.from('surprises').where('id', removed).delete()
    // Never written by the application: what if it reached the Recipient all the same?
    await makeGiftNotice(recipientId, recipientId, ids)
  }
  return clear
}
