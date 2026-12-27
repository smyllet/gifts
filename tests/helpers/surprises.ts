import { randomUUIDv7 } from 'node:crypto'
import type { ApiClient, ApiResponse } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import { demoPeople } from '#services/demo_account'
import type { SurpriseSecrets } from '#services/surprise_presenter'
import { appoint, makeGroup, makeList, makePerson, pageProps } from './lists.js'
import { managerApi, managerSession } from './managers.js'

/** Writes a Surprise without a request. Its author may be nobody, once deleted. */
export async function makeSurprise(
  listId: string,
  authorId: string | null,
  title = 'Kaléidoscope',
  { id = randomUUIDv7(), ...columns }: Record<string, unknown> & { id?: string } = {}
) {
  await db
    .table('surprises')
    .insert({ id, list_id: listId, author_person_id: authorId, title, ...columns })
  return id
}

export function surpriseRow(id: string) {
  return db.from('surprises').where('id', id).first()
}

/** Everything the form of a Surprise sends when it changes one. */
export function surpriseForm(changes = {}) {
  return { title: 'Kaléidoscope', note: null, url: null, price: null, imageId: null, ...changes }
}

const [admin, lea, paul, zoe] = demoPeople

async function signIn(client: ApiClient, person: (typeof demoPeople)[number]) {
  const cookies = await managerSession(client, person)
  return { cookies, send: managerApi(client, cookies) }
}
export type Member = Awaited<ReturnType<typeof signIn>>

/**
 * Léa owns the List. Paul, who manages Papy, and Zoé are members of its Group. The Admin is in none
 * of their Groups.
 */
export async function surpriseScene(client: ApiClient, options = {}) {
  const [boss, owner, author, member] = [
    await signIn(client, admin),
    await signIn(client, lea),
    await signIn(client, paul),
    await signIn(client, zoe),
  ]
  const group = await makeGroup('Rives', lea.id, paul.id, zoe.id)
  const papy = await makePerson('Papy', [group])
  await appoint(paul.id, papy)
  const list = await makeList(lea.id, [group], options)
  return { boss, owner, author, member, group, papy, list }
}

/** The Surprises of a List as this Account reads them, or `null` when nothing speaks of them. */
export async function surprisesOf(client: ApiClient, { cookies }: Member, listId: string) {
  const { secrets } = await pageProps(client, cookies, `/lists/${listId}`)
  return (secrets?.surprises ?? null) as SurpriseSecrets | null
}

/** An answer without what changes at each request. */
export function comparable(response: ApiResponse) {
  const headers = { ...response.headers() }
  for (const name of ['set-cookie', 'date', 'x-request-id', 'content-security-policy'])
    delete headers[name]
  return {
    status: response.status(),
    headers,
    body: response.text().replaceAll(/nonce="[^"]*"/g, 'nonce="nonce"'),
  }
}
