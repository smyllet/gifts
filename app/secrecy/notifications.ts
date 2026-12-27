import { randomUUIDv7 } from 'node:crypto'
import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database'
import { peopleActedFor, visibleLists } from '#services/lists'
import { pushAfterCommit } from '#services/push'

export type GiftNoticeType =
  'wish_changed' | 'wish_withdrawn' | 'wish_received' | 'reservation_released'
/** All it takes to be shown, once what it speaks of is gone. */
export type NotificationData = {
  author: string
  /** The gift, as its giver reserved it. */
  title?: string
  /** Who gives it, when the reader manages them. */
  giver?: string
  /** The Person the reader now manages, or who now manages the reader. */
  managed?: string
  manager?: string
}
export type Notification = {
  id: string
  type: GiftNoticeType | 'manager_added'
  reservation_id: string | null
  list_id: string | null
  data: NotificationData
  read_at: string | null
  updated_at: string
}
type Notice = Pick<Notification, 'type' | 'reservation_id' | 'list_id' | 'data'> & {
  /** Who it is for, whether they have an Account or not. */
  personId: string
  recipientId: string | null
}

export const pageSize = 30

/**
 * Tells the Person each notice is for, or their Managers when they have no Account: never the
 * Recipient of the gift, nor `actorId`, who has just done it.
 *
 * It returns nothing, and runs the same queries whether there is someone to tell or not: the
 * Recipient may be the one waiting for the answer.
 */
async function tell(
  trx: TransactionClientContract,
  actorId: string,
  notices: Notice[]
): Promise<void> {
  const people = notices.map(({ personId }) => personId)
  const accounts = await trx
    .query<{ id: string; person_id: string }>()
    .from('accounts')
    .whereIn('person_id', people)
    .select('id', 'person_id')
  const managers = await trx
    .query<{ id: string; person_id: string; managed_id: string; managed_name: string }>()
    .from('managers')
    .join('accounts', 'accounts.person_id', 'managers.manager_person_id')
    .join('people', 'people.id', 'managers.managed_person_id')
    .whereIn('managers.managed_person_id', people)
    .select('accounts.id', 'accounts.person_id')
    .select('people.id as managed_id', 'people.name as managed_name')

  const rows = notices.flatMap(({ personId, recipientId, data, ...notice }) => {
    const own = accounts.filter((account) => account.person_id === personId)
    const readers = own.length
      ? own.map((account) => ({ ...account, about: null, data }))
      : managers
          .filter((manager) => manager.managed_id === personId)
          .map((manager) => ({
            ...manager,
            about: personId,
            data: { ...data, giver: manager.managed_name },
          }))
    return readers
      .filter((reader) => reader.person_id !== recipientId && reader.person_id !== actorId)
      .map((reader) => ({
        ...notice,
        id: randomUUIDv7(),
        account_id: reader.id,
        about_person_id: reader.about,
        recipient_person_id: recipientId,
        data: JSON.stringify(reader.data),
      }))
  })
  await write(trx, rows)
  pushAfterCommit(
    trx,
    rows.map(({ account_id: id }) => id)
  )
}

type Row = Omit<Notice, 'personId' | 'recipientId' | 'data'> & {
  id: string
  account_id: string
  about_person_id: string | null
  recipient_person_id: string | null
  data: string
}

/** What is still unread about the same gift is put back on top instead of told twice. */
async function write(trx: TransactionClientContract, rows: Row[]) {
  const given = JSON.stringify(rows)
  const now = new Date().toISOString()
  await trx.rawQuery(
    `UPDATE notifications SET data = row.value ->> 'data', updated_at = ?
     FROM json_each(?) AS row
     WHERE notifications.account_id = row.value ->> 'account_id'
       AND notifications.type = row.value ->> 'type'
       AND notifications.reservation_id = row.value ->> 'reservation_id'
       AND notifications.read_at IS NULL`,
    [now, given]
  )
  const columns = [
    ...['id', 'account_id', 'type', 'about_person_id', 'reservation_id'],
    ...['recipient_person_id', 'list_id', 'data'],
  ]
  await trx.rawQuery(
    `INSERT INTO notifications (${columns.join(', ')}, created_at, updated_at)
     SELECT ${columns.map((column) => `row.value ->> '${column}'`).join(', ')}, ?, ?
     FROM json_each(?) AS row
     WHERE NOT EXISTS (
       SELECT 1 FROM notifications AS former
       WHERE former.account_id = row.value ->> 'account_id'
         AND former.type = row.value ->> 'type'
         AND former.reservation_id = row.value ->> 'reservation_id'
         AND former.read_at IS NULL
     )`,
    [now, now, given]
  )
}

/** Tells the givers of these Reservations. The title is the one of their copy: they know it. */
export async function tellGivers(
  trx: TransactionClientContract,
  actorId: string,
  type: GiftNoticeType,
  reservations: ReturnType<TransactionClientContract['from']>,
  { onlyIfVisible = false } = {}
): Promise<void> {
  const author = await nameOf(trx, actorId)
  const rows = await reservations
    .select('id', 'giver_person_id', 'recipient_person_id', 'list_id')
    .select(trx.raw("json_extract(snapshot, '$.title') as title"))
    .orderBy('id')
  // One gift, so one Reservation at most: the query is the same without any.
  const lost = onlyIfVisible && !(await seesList(trx, rows[0]))
  const notices = (lost ? [] : rows).map((row) => ({
    type,
    personId: row.giver_person_id,
    recipientId: row.recipient_person_id,
    reservation_id: row.id,
    list_id: row.list_id,
    data: { author, title: row.title },
  }))
  await tell(trx, actorId, notices)
}

/** The giver themselves, not through someone they manage: as « Mes cadeaux » decides. */
function seesList(
  trx: TransactionClientContract,
  { giver_person_id: giverId = '', list_id: listId = '' } = {}
) {
  return visibleLists(trx, giverId, { alone: true }).where('lists.id', listId).first()
}

/** Tells the managed Person, if they have an Account, and each of their new Managers. */
export async function tellAppointment(
  trx: TransactionClientContract,
  actorId: string,
  managedId: string,
  managerIds: string[]
): Promise<void> {
  const author = await nameOf(trx, actorId)
  const managed = await nameOf(trx, managedId)
  const account = await trx.from('accounts').where('person_id', managedId).select('id').first()
  const notices: Notice[] = []
  const common = {
    type: 'manager_added' as const,
    reservation_id: null,
    list_id: null,
    recipientId: null,
  }
  for (const managerId of managerIds) {
    const manager = await nameOf(trx, managerId)
    if (account) notices.push({ ...common, personId: managedId, data: { author, manager } })
    notices.push({ ...common, personId: managerId, data: { author, managed } })
  }
  await tell(trx, actorId, notices)
}

async function nameOf(trx: TransactionClientContract, id: string): Promise<string> {
  const { name } = await trx.from('people').where('id', id).select('name').firstOrFail()
  return name
}

/**
 * What this Person may read now: their own, but one about a gift for them, or about someone they no
 * longer manage. Every reading and every change of a notification starts here.
 */
function readable(client: QueryClientContract, me: string) {
  return client
    .query<Notification>()
    .from('notifications')
    .whereIn('account_id', client.from('accounts').where('person_id', me).select('id'))
    .where((query) => query.whereNull('recipient_person_id').orWhereNot('recipient_person_id', me))
    .where((query) =>
      query
        .whereNull('about_person_id')
        .orWhereIn('about_person_id', peopleActedFor(client, me).clearSelect().select('people.id'))
    )
}

/** One page, the most recent first, and whether there is another after it. */
export async function readNotifications(client: QueryClientContract, me: string, page: number) {
  const rows = await readable(client, me)
    .select('id', 'type', 'reservation_id', 'list_id', 'data', 'read_at', 'updated_at')
    .orderBy([
      { column: 'updated_at', order: 'desc' },
      { column: 'id', order: 'desc' },
    ])
    .offset((page - 1) * pageSize)
    .limit(pageSize + 1)
  return {
    more: rows.length > pageSize,
    notifications: rows.slice(0, pageSize).map((row) => ({
      ...row,
      data: JSON.parse(row.data as unknown as string) as NotificationData,
    })),
  }
}

export async function countUnread(client: QueryClientContract, me: string): Promise<number> {
  const rows = await readable(client, me).whereNull('read_at').select('id')
  return rows.length
}

/** Marks as read one notification, or all of them, and returns them. */
export async function markRead(trx: TransactionClientContract, me: string, id?: string) {
  const query = () => readable(trx, me).if(id, (one) => one.where('id', id!))
  await query().whereNull('read_at').update({ read_at: new Date().toISOString() })
  return id ? query().select('type', 'reservation_id', 'list_id').first() : null
}
