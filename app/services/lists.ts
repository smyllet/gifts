import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import type { Avatar } from '../../inertia/avatar_palette.js'

export type Person = Avatar & { id: string; name: string }
export type Group = { id: string; name: string }
export type List = {
  id: string
  person_id: string
  name: string
  occasion_on: string | null
  archived_at: string | null
  reminder_dismissed_at: string | null
}

/**
 * The People an Account acts for: its own Person and those it manages directly.
 * Being an Admin gives nothing here.
 */
export function peopleActedFor(client: QueryClientContract, me: string) {
  return client
    .query<Person>()
    .from('people')
    .where((query) =>
      query
        .where('people.id', me)
        .orWhereIn(
          'people.id',
          client.from('managers').where('manager_person_id', me).select('managed_person_id')
        )
    )
}

/**
 * The visibility rule of docs/features/05-lists.md. Every route and the home go through it.
 * Changing a List only takes acting for its Recipient: see `peopleActedFor`.
 *
 * `evenArchived` tells, to who offers a gift on it, an archived List from one they lost.
 * `alone` leaves out what this Person only sees through someone they manage, as `giversFor` does.
 */
export function visibleLists(
  client: QueryClientContract,
  me: string,
  { evenArchived = false, alone = false } = {}
) {
  const readers = () => peopleActedFor(client, me).select('people.id')
  const sharedWithReader = client
    .from('list_groups')
    .join('group_people as recipient', 'recipient.group_id', 'list_groups.group_id')
    .join('group_people as reader', 'reader.group_id', 'list_groups.group_id')
    .whereColumn('list_groups.list_id', 'lists.id')
    .whereColumn('recipient.person_id', 'lists.person_id')
    .where((query) =>
      alone ? query.where('reader.person_id', me) : query.whereIn('reader.person_id', readers())
    )
    .select('list_groups.list_id')
  return client
    .query<List>()
    .from('lists')
    .where((query) =>
      query
        .whereIn('lists.person_id', readers())
        .orWhere((shared) =>
          shared
            .if(!evenArchived, (open) => open.whereNull('lists.archived_at'))
            .whereExists(sharedWithReader)
        )
    )
    .select(
      'lists.id',
      'lists.person_id',
      'lists.name',
      'lists.occasion_on',
      'lists.archived_at',
      'lists.reminder_dismissed_at'
    )
}

/**
 * The People this Account may give for on a List: those it acts for who see the List themselves,
 * not through someone they manage. Never its Recipient.
 */
export async function giversFor(client: QueryClientContract, me: string, list: List) {
  const managers = client
    .from('managers')
    .where('managed_person_id', list.person_id)
    .select('manager_person_id')
  const members = client
    .from('list_groups')
    .join('group_people as recipient', 'recipient.group_id', 'list_groups.group_id')
    .join('group_people as reader', 'reader.group_id', 'list_groups.group_id')
    .where('list_groups.list_id', list.id)
    .where('recipient.person_id', list.person_id)
    .select('reader.person_id')
  const people = await peopleActedFor(client, me)
    .whereNot('people.id', list.person_id)
    .where((query) =>
      query
        .whereIn('people.id', managers)
        .if(!list.archived_at, (open) => open.orWhereIn('people.id', members))
    )
    .select('people.id', 'people.name', 'people.color', 'people.shape')
  return people.sort((a, b) => Number(b.id === me) - Number(a.id === me) || byName(a, b))
}

/** The Groups each List is shared with. One the Recipient has left no longer counts. */
export async function sharedGroups(client: QueryClientContract, listIds: string[]) {
  const rows = await client
    .query<Group & { list_id: string }>()
    .from('list_groups')
    .join('lists', 'lists.id', 'list_groups.list_id')
    .join('group_people', (join) =>
      join
        .on('group_people.group_id', 'list_groups.group_id')
        .andOn('group_people.person_id', 'lists.person_id')
    )
    .join('groups', 'groups.id', 'list_groups.group_id')
    .whereIn('list_groups.list_id', listIds)
    .select('list_groups.list_id', 'groups.id', 'groups.name')
  const byList = new Map<string, Group[]>()
  for (const { list_id: listId, id, name } of rows.sort(byName))
    byList.set(listId, [...(byList.get(listId) ?? []), { id, name }])
  return byList
}

export async function groupsOf(client: QueryClientContract, personId: string) {
  const groups = await client
    .query<Group>()
    .from('groups')
    .join('group_people', 'group_people.group_id', 'groups.id')
    .where('group_people.person_id', personId)
    .select('groups.id', 'groups.name')
  return groups.sort(byName)
}

export function byName(a: { name: string; id: string }, b: { name: string; id: string }) {
  return a.name.localeCompare(b.name, 'fr') || a.id.localeCompare(b.id)
}
