import type { ApiClient } from '@japa/api-client'
import type { GiftsPage } from '#services/kept_gift_presenter'
import { demoPeople } from '#services/demo_account'
import { appoint, makeGroup, makeList, makePerson, pageProps } from './lists.js'
import { managerApi, managerSession } from './managers.js'
import type { Member } from './surprises.js'

const [admin, lea, paul, zoe] = demoPeople

async function signIn(client: ApiClient, person: (typeof demoPeople)[number]): Promise<Member> {
  const cookies = await managerSession(client, person)
  return { cookies, send: managerApi(client, cookies) }
}

/**
 * Léa owns the List and manages Papy, as Paul does. All of them and Zoé share a Group. The Admin
 * is in none of their Groups.
 */
export async function giftScene(client: ApiClient, options = {}) {
  const [boss, owner, giver, member] = [
    await signIn(client, admin),
    await signIn(client, lea),
    await signIn(client, paul),
    await signIn(client, zoe),
  ]
  const group = await makeGroup('Rives', lea.id, paul.id, zoe.id)
  const papy = await makePerson('Papy', [group])
  await appoint(lea.id, papy)
  await appoint(paul.id, papy)
  const list = await makeList(lea.id, [group], options)
  return { boss, owner, giver, member, group, papy, list }
}

export type Card = GiftsPage['groups'][number]['gifts'][number]

export async function giftsPage(client: ApiClient, { cookies }: Member, query = '') {
  return (await pageProps(client, cookies, `/gifts${query}`)) as unknown as GiftsPage
}

/** The gifts of a page, without their groups. */
export async function giftCards(client: ApiClient, member: Member, query = '') {
  const { groups } = await giftsPage(client, member, query)
  return groups.flatMap(({ gifts }) => gifts)
}

export async function onlyCard(client: ApiClient, member: Member, query = '') {
  const cards = await giftCards(client, member, query)
  if (cards.length !== 1) throw new Error(`Expected one gift, got ${cards.length}`)
  return cards[0]!
}

/** What an alert shows, as « label: before → after ». */
export function changes(card: Card, kind = 'changed') {
  const alert = card.alerts.find((row) => row.kind === kind)
  return (alert?.changes ?? []).map(({ label, before, after }) => {
    const shown = (value: typeof before) => value.text ?? value.image?.split('/')[2] ?? '—'
    return `${label}: ${shown(before)} → ${shown(after)}`
  })
}

export function kinds(card: Card) {
  return card.alerts.map(({ kind }) => kind)
}

/** Answers an alert exactly as its button does. */
export function acknowledge({ send }: Member, card: Card, kind: string) {
  const alert = card.alerts.find((row) => row.kind === kind)
  if (!alert?.acknowledge) throw new Error(`No « ${kind} » to acknowledge`)
  return send('post', card.acknowledgeUrl, alert.acknowledge.body)
}
