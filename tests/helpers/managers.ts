import { randomUUIDv7 } from 'node:crypto'
import type { ApiClient } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import { demoPeople } from '#services/demo_account'
import { demoSession, sessionCookies, withSessionCookies } from './auth.js'

export const [adminPerson, memberPerson] = demoPeople

export async function managerSession(client: ApiClient, person = adminPerson) {
  const signedIn = await demoSession(client, person)
  signedIn.assertStatus(302)
  const cookies = sessionCookies(signedIn)
  return { ...cookies, ...sessionCookies(await client.get('/').cookies(cookies)) }
}

export function managerApi(client: ApiClient, cookies: Record<string, string>) {
  return (method: 'post' | 'put' | 'delete', path: string, body = {}) =>
    withSessionCookies(client[method](path), cookies)
      .header('X-CSRF-TOKEN', cookies['XSRF-TOKEN'])
      .accept('json')
      .redirects(0)
      .json(body)
}

export async function managerGroup(...people: string[]) {
  const id = randomUUIDv7()
  await db.table('groups').insert({ id, name: 'Rives', name_key: id })
  await db
    .table('group_people')
    .multiInsert(people.map((person_id) => ({ group_id: id, person_id })))
  return id
}

export function managerRows(personId: string) {
  return db.from('managers').where('managed_person_id', personId)
}
