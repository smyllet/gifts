import { randomUUIDv7 } from 'node:crypto'
import db from '@adonisjs/lucid/services/db'
import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database'

type Person = { id: string; name: string }

function peers(client: QueryClientContract, personId: string) {
  return client
    .from('group_people as peer')
    .join('group_people as mine', 'mine.group_id', 'peer.group_id')
    .where('mine.person_id', personId)
    .select('peer.person_id')
}

export function managerChoices(personId: string, sharedGroupOnly = false) {
  const query = db
    .query<Person>()
    .from('people')
    .join('accounts', 'accounts.person_id', 'people.id')
    .whereNot('people.id', personId)
    .whereNotIn(
      'people.id',
      db.from('managers').where('managed_person_id', personId).select('manager_person_id')
    )
    .select('people.id', 'people.name')
    .orderBy(['people.name', 'people.id'])
  if (sharedGroupOnly) query.whereIn('people.id', peers(db.connection(), personId))
  return query
}

export function managersFor(personId: string) {
  return db
    .query<Person>()
    .from('managers')
    .join('people', 'people.id', 'managers.manager_person_id')
    .where('managed_person_id', personId)
    .select('people.id', 'people.name')
    .orderBy(['people.name', 'people.id'])
}

export function managedBy(personId: string) {
  return db
    .query<Person>()
    .from('managers')
    .join('people', 'people.id', 'managers.managed_person_id')
    .where('manager_person_id', personId)
    .select('people.id', 'people.name')
    .orderBy(['people.name', 'people.id'])
}

export async function appointManager(
  trx: TransactionClientContract,
  managedId: string,
  managerId: string,
  sharedGroupOnly: boolean
) {
  const managed = await trx.from('people').where('id', managedId).select('id').first()
  if (!managed) return 'not_found'
  if (managedId === managerId) return 'self'
  const candidate = trx
    .from('people')
    .leftJoin('accounts', 'accounts.person_id', 'people.id')
    .where('people.id', managerId)
    .select('accounts.id as account_id')
  if (sharedGroupOnly) candidate.whereIn('people.id', peers(trx, managedId))
  const person = await candidate.first()
  if (!person) return 'not_found'
  if (!person.account_id) return 'no_account'

  const inserted = await trx.rawQuery<{ id: string }[]>(
    `INSERT INTO managers (id, managed_person_id, manager_person_id)
     VALUES (?, ?, ?)
     ON CONFLICT (manager_person_id, managed_person_id) DO NOTHING
     RETURNING id`,
    [randomUUIDv7(), managedId, managerId]
  )
  return inserted.length ? 'added' : 'duplicate'
}

export async function removeManager(
  trx: TransactionClientContract,
  managedId: string,
  managerId: string
) {
  const deleted = await trx.rawQuery<{ id: string }[]>(
    `DELETE FROM managers WHERE managed_person_id = ? AND manager_person_id = ? RETURNING id`,
    [managedId, managerId]
  )
  return deleted.length > 0
}
