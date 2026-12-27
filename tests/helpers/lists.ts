import { randomBytes, randomUUIDv7 } from 'node:crypto'
import type { ApiClient, ApiResponse } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import type { ListCard } from '#services/list_presenter'

type HomePerson = { name: string; lists: ListCard[] }
export type HomeGroup = { owner: string | null; name: string; people: HomePerson[] }

export async function makePerson(name: string, groupIds: string[] = []) {
  const id = randomUUIDv7()
  await db.table('people').insert({ id, name, color: 'mint' })
  for (const groupId of groupIds) await joinGroup(id, groupId)
  return id
}

export async function openAccount(personId: string) {
  await db.table('accounts').insert({
    id: randomUUIDv7(),
    person_id: personId,
    webauthn_user_id: randomBytes(32).toString('base64url'),
  })
}

export async function joinGroup(personId: string, groupId: string) {
  await db.table('group_people').insert({ group_id: groupId, person_id: personId })
}

export function leaveGroup(personId: string, groupId: string) {
  return db.from('group_people').where({ group_id: groupId, person_id: personId }).delete()
}

export async function makeGroup(name: string, ...people: string[]) {
  const id = randomUUIDv7()
  await db.table('groups').insert({ id, name, name_key: id })
  for (const personId of people) await joinGroup(personId, id)
  return id
}

export async function appoint(managerId: string, managedId: string) {
  await db
    .table('managers')
    .insert({ id: randomUUIDv7(), manager_person_id: managerId, managed_person_id: managedId })
}

export async function makeList(
  personId: string,
  groupIds: string[] = [],
  {
    id = randomUUIDv7(),
    name = 'Brumefête',
    occasionOn = null as string | null,
    archived = false,
  } = {}
) {
  await db.table('lists').insert({
    id,
    person_id: personId,
    name,
    occasion_on: occasionOn,
    archived_at: archived ? new Date().toISOString() : null,
  })
  for (const groupId of groupIds)
    await db.table('list_groups').insert({ list_id: id, group_id: groupId })
  return id
}

export async function sharedWith(listId: string) {
  const rows = await db.from('list_groups').where('list_id', listId).select('group_id')
  return rows.map((row) => row.group_id as string)
}

/** Reads a page as Inertia does. */
export function visit(client: ApiClient, cookies: Record<string, string>, path: string) {
  return client
    .get(path)
    .cookies(cookies)
    .header('X-Inertia', 'true')
    .header('X-Inertia-Version', '1')
    .redirects(0)
}

export async function pageProps(client: ApiClient, cookies: Record<string, string>, path: string) {
  const page = await visit(client, cookies, path)
  page.assertStatus(200)
  return page.body().props
}

/** When only the status of the answer matters. */
export async function answers(response: PromiseLike<ApiResponse>, status: number) {
  const answer = await response
  answer.assertStatus(status)
}

export async function homeOutline(client: ApiClient, cookies: Record<string, string>) {
  const { groups } = (await pageProps(client, cookies, '/')) as { groups: HomeGroup[] }
  return groups.map(({ owner, name, people }) => ({
    owner,
    name,
    people: people.map((person) => [person.name, ...person.lists.map((list) => list.name)]),
  }))
}
