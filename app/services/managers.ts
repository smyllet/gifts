import { randomUUIDv7 } from 'node:crypto'
import db from '@adonisjs/lucid/services/db'
import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database'
import { SecrecyService } from '#secrecy/secrecy_service'
import type { Avatar } from '../../inertia/avatar_palette.js'

type Person = Avatar & { id: string; name: string }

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
    .select('people.id', 'people.name', 'people.color', 'people.shape')
    .orderBy(['people.name', 'people.id'])
  if (sharedGroupOnly) query.whereIn('people.id', peers(db.connection(), personId))
  return query
}

export function managersFor(client: QueryClientContract, personId: string) {
  return client
    .query<Person>()
    .from('managers')
    .join('people', 'people.id', 'managers.manager_person_id')
    .where('managed_person_id', personId)
    .select('people.id', 'people.name', 'people.color', 'people.shape')
    .orderBy(['people.name', 'people.id'])
}

export function managedBy(personId: string) {
  return db
    .query<Person>()
    .from('managers')
    .join('people', 'people.id', 'managers.managed_person_id')
    .where('manager_person_id', personId)
    .select('people.id', 'people.name', 'people.color', 'people.shape')
    .orderBy(['people.name', 'people.id'])
}

/** The People this Manager is alone to act for: no other Manager and no Account of their own. */
export async function loneManagedPeople(managerId: string) {
  const people = await db
    .query<{ id: string }>()
    .from('managers')
    .leftJoin('accounts', 'accounts.person_id', 'managers.managed_person_id')
    .where('managers.manager_person_id', managerId)
    .whereNull('accounts.id')
    .whereNotIn(
      'managers.managed_person_id',
      db.from('managers').whereNot('manager_person_id', managerId).select('managed_person_id')
    )
    .select('managers.managed_person_id as id')
  return new Set(people.map((person) => person.id))
}

export async function appointManagers(
  trx: TransactionClientContract,
  actorId: string,
  managedId: string,
  managerIds: string[],
  sharedGroupOnly: boolean
) {
  const managed = await trx.from('people').where('id', managedId).select('id').first()
  if (!managed) return 'not_found'

  const candidates = trx
    .from('people')
    .leftJoin('accounts', 'accounts.person_id', 'people.id')
    .leftJoin('managers', (join) => {
      join
        .on('managers.manager_person_id', 'people.id')
        .andOnVal('managers.managed_person_id', managedId)
    })
    .whereIn('people.id', managerIds)
    .select('people.id', 'accounts.id as account_id', 'managers.id as manager_id')
  if (sharedGroupOnly) {
    candidates.where((query) =>
      query.whereIn('people.id', peers(trx, managedId)).orWhere('people.id', managedId)
    )
  }
  const rows = await candidates
  const people = new Map(rows.map((person) => [person.id, person]))
  if (people.size !== managerIds.length) return 'not_found'
  for (const id of managerIds) {
    const person = people.get(id)!
    if (id === managedId) return 'self'
    if (!person.account_id) return 'no_account'
    if (person.manager_id) return 'duplicate'
  }

  await trx.table('managers').multiInsert(
    managerIds.map((manager_person_id) => ({
      id: randomUUIDv7(),
      managed_person_id: managedId,
      manager_person_id,
    }))
  )
  await SecrecyService.appointed(trx, actorId, managedId, managerIds)
  return 'added'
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
