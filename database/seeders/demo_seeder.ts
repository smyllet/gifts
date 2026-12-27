import { randomBytes, randomUUIDv7 } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { BaseSeeder } from '@adonisjs/lucid/seeders'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { demoPeople } from '#services/demo_account'
import { createInvitation } from '#services/one_time_link_service'
import app from '@adonisjs/core/services/app'
import router from '@adonisjs/core/services/router'
import { convertImage, storeImage } from '#services/images'
import { today } from '#services/list_presenter'
import env from '#start/env'
import { createShareLink } from '#services/share_links'
import { SecrecyService } from '#secrecy/secrecy_service'
import { personViewer } from '#secrecy/viewer'
import {
  demoFollowed,
  demoReservations,
  demoSurprises,
  demoWishes,
  type DemoWish,
} from '../demo_wishes.js'

const demoInvitee = {
  id: '019b3f42-8500-7010-8000-000000000003',
  name: 'Célestambre',
  color: 'rose',
  shape: 'clover',
}

const demoGroups = {
  banks: '019b3f42-8500-7010-8000-000000000020',
  path: '019b3f42-8500-7010-8000-000000000021',
  clearing: '019b3f42-8500-7010-8000-000000000022',
  workshop: '019b3f42-8500-7010-8000-000000000023',
}
const demoId = (kind: string, rank: number) =>
  `019b3f42-8500-7010-8000-0000000${kind}${String(rank).padStart(3, '0')}`
const managedPersonId = '019b3f42-8500-7010-8000-000000000004'

/** Ondéliane has no List and « Idées en vrac » is a draft: both states show without a click. */
function demoLists() {
  const inDays = (days: number) =>
    new Date(Date.parse(today()) + days * 86_400_000).toISOString().slice(0, 10)
  const year = Number(today().slice(0, 4))
  const next = today() > `${year}-12-25` ? year + 1 : year
  const christmas = `${next}-12-25`
  const lastChristmas = `${next - 1}-12-25`
  const [first, second, third] = demoPeople
  const { banks, path, clearing, workshop } = demoGroups
  const lists: Array<{
    person: { id: string }
    name: string
    day: string | null
    groups: string[]
    archived?: true
  }> = [
    { person: first, name: 'Noël', day: christmas, groups: [banks, clearing] },
    { person: first, name: 'Anniversaire', day: inDays(45), groups: [clearing] },
    { person: first, name: 'Idées en vrac', day: null, groups: [] },
    { person: second, name: 'Anniversaire', day: inDays(12), groups: [banks, path] },
    { person: second, name: 'Envies de lecture', day: null, groups: [clearing] },
    { person: third, name: 'Noël', day: christmas, groups: [clearing, workshop] },
    { person: { id: managedPersonId }, name: 'Noël', day: christmas, groups: [clearing] },
    // The first Account only sees these two through the Person it manages: the second one once the
    // List has left a Group they share, after they had reserved there.
    { person: third, name: 'Crémaillère', day: inDays(30), groups: [workshop] },
    { person: third, name: 'Fête de l’atelier', day: inDays(60), groups: [clearing, workshop] },
    // After the occasion.
    { person: first, name: 'Fête du jardin', day: inDays(-4), groups: [clearing] },
    { person: first, name: 'Noël dernier', day: lastChristmas, groups: [clearing], archived: true },
    { person: second, name: 'Noël dernier', day: lastChristmas, groups: [banks], archived: true },
  ]
  return lists.map((list, index) => ({ id: demoId('00', 30 + index), ...list }))
}

export default class DemoSeeder extends BaseSeeder {
  static environment = ['development']

  async run() {
    router.commit()
    const created: string[] = []
    const token = await db.transaction(async (trx) => {
      const adminExists = await trx.from('accounts').where('person_id', demoPeople[0].id).first()
      for (const person of demoPeople) {
        await trx.table('people').insert(person).onConflict('id').ignore()
        await trx
          .table('accounts')
          .insert({
            id: randomUUIDv7(),
            person_id: person.id,
            webauthn_user_id: randomBytes(32).toString('base64url'),
            is_admin: person === demoPeople[0],
          })
          .onConflict('person_id')
          .ignore()
      }
      if (!adminExists) {
        const demoAccount = await trx
          .from('accounts')
          .where('person_id', demoPeople[0].id)
          .select('id')
          .firstOrFail()
        for (const [index, label] of ['Tablette d’Églantelle', 'Ordinateur de démo'].entries()) {
          await trx
            .table('passkeys')
            .insert({
              id: `019b3f42-8500-7010-8000-00000000001${index}`,
              account_id: demoAccount.id,
              credential_id: Buffer.from(`demo-device-${index}`).toString('base64url'),
              public_key: Buffer.alloc(0),
              counter: 0,
              transports: '[]',
              label,
            })
            .onConflict('id')
            .ignore()
        }
      }
      const [person] = await trx.rawQuery<{ id: string }[]>(
        'INSERT INTO people (id, name, color, shape) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING RETURNING id',
        [demoInvitee.id, demoInvitee.name, demoInvitee.color, demoInvitee.shape]
      )
      const unclaimed = {
        id: managedPersonId,
        name: 'Saugebrume',
        color: 'sage',
        shape: 'shield',
      }
      await trx.table('people').insert(unclaimed).onConflict('id').ignore()
      const managerDemoGroup = {
        id: demoGroups.clearing,
        name: 'Clairière des Aulnes',
        name_key: 'clairière des aulnes',
      }
      // The first Account only sees this Group through the Person it manages.
      const managedOnlyGroup = {
        id: demoGroups.workshop,
        name: 'Atelier des Fougères',
        name_key: 'atelier des fougères',
      }
      const groups = [
        managedOnlyGroup,
        {
          id: demoGroups.banks,
          name: 'Rives de Brume',
          name_key: 'rives de brume',
        },
        managerDemoGroup,
        {
          id: demoGroups.path,
          name: 'Sentier des Saules',
          name_key: 'sentier des saules',
        },
      ]
      for (const group of groups) {
        const existing = await trx
          .from('groups')
          .where('id', group.id)
          .orWhere('name_key', group.name_key)
          .select('id')
          .first()
        if (existing) continue
        await trx.table('groups').insert(group)
        const members =
          group === managerDemoGroup
            ? [...demoPeople, unclaimed]
            : group === managedOnlyGroup
              ? [demoPeople[2], unclaimed]
              : demoPeople.slice(0, 2)
        await trx
          .table('group_people')
          .multiInsert(members.map(({ id }) => ({ group_id: group.id, person_id: id })))
        if (group === managerDemoGroup) {
          for (const [manager, managed] of [
            [demoPeople[1], demoPeople[0]],
            [demoPeople[0], unclaimed],
          ]) {
            await trx
              .table('managers')
              .insert({
                id: randomUUIDv7(),
                manager_person_id: manager.id,
                managed_person_id: managed.id,
              })
              .onConflict(['manager_person_id', 'managed_person_id'])
              .ignore()
          }
        }
      }
      for (const { id, person: recipient, name, day, groups: sharedWith } of demoLists()) {
        if (await trx.from('lists').where('id', id).first()) continue
        await trx.table('lists').insert({ id, person_id: recipient.id, name, occasion_on: day })
        created.push(id)
        const memberships = await trx
          .from('group_people')
          .where('person_id', recipient.id)
          .whereIn('group_id', sharedWith)
          .select('group_id')
        for (const { group_id: groupId } of memberships)
          await trx.table('list_groups').insert({ list_id: id, group_id: groupId })
        // The first List is also open to whoever holds its link.
        if (id === demoLists()[0]!.id) await createShareLink(trx, id)
      }
      return person ? createInvitation(trx, person.id, false) : null
    })
    for (const [rank, wish] of demoWishes.entries()) await this.addWish(rank, wish)
    await db.transaction((trx) => this.addReservations(trx))
    await this.addSurprises()
    await this.addFollowed()
    // Last: nothing can be given in a List once put away. Once, since a demo reader can open it again.
    const past = demoLists()
      .filter(({ id, archived }) => archived && created.includes(id))
      .map(({ id }) => id)
    await db.from('lists').whereIn('id', past).update({ archived_at: new Date().toISOString() })
    if (token) {
      const path = router.urlBuilder.urlFor('invitations.show', { token })
      process.stdout.write(`${new URL(path, env.get('APP_URL')).href}\n`)
    }
  }

  private async addWish(rank: number, wish: DemoWish) {
    const id = demoId('10', rank)
    const list = demoLists()[wish.list]!
    if (await db.from('wishes').where('id', id).first()) return
    const imageId = await this.addImage(rank * 10, list.person.id, wish.image)
    const variantImageIds: Array<string | null> = []
    for (const [index, { image }] of (wish.variants ?? []).entries())
      variantImageIds.push(await this.addImage(rank * 10 + index + 1, list.person.id, image))
    await db.transaction(async (trx) => {
      await trx.table('wishes').insert({
        id,
        list_id: list.id,
        title: wish.title,
        note: wish.note ?? null,
        url: wish.url ?? null,
        price_cents: wish.price ?? null,
        image_id: imageId,
        is_favorite: wish.favorite ?? false,
        received_at: wish.received ? new Date().toISOString() : null,
        position: rank,
      })
      for (const [position, variant] of (wish.variants ?? []).entries())
        await trx.table('wish_variants').insert({
          id: demoId('30', rank * 10 + position),
          wish_id: id,
          name: variant.name,
          price_cents: variant.price ?? null,
          image_id: variantImageIds[position],
          is_preferred: variant.preferred ?? false,
          position,
        })
    })
  }

  /** Through the same service as the application, once: what a demo reader released stays free. */
  private async addReservations(trx: TransactionClientContract) {
    if (await trx.from('reservations').first()) return
    for (const { wish, giver, managed, variant, bought } of demoReservations) {
      const actor = personViewer(demoPeople[giver]!.id)
      const giverId = managed ? managedPersonId : demoPeople[giver]!.id
      const wishId = demoId('10', wish)
      const gift = await SecrecyService.giftable(trx, actor, wishId)
      if (!gift) continue
      const variantId = variant === undefined ? null : demoId('30', wish * 10 + variant)
      await SecrecyService.reserve(trx, actor, gift, { giverId, variantId })
      if (bought)
        await trx.from('reservations').where('wish_id', wishId).update({ status: 'bought' })
    }
    await trx
      .from('list_groups')
      .where({ list_id: demoLists()[8]!.id, group_id: demoGroups.clearing })
      .delete()
  }

  /** Once too, and by their own rule: a demo made before the Surprises already has Reservations. */
  private async addSurprises() {
    if (await db.from('surprises').first()) return
    const imageIds: Array<string | null> = []
    for (const [rank, { author, image }] of demoSurprises.entries())
      imageIds.push(await this.addImage(900 + rank, demoPeople[author]!.id, image))
    await db.transaction(async (trx) => {
      for (const [rank, surprise] of demoSurprises.entries()) {
        const id = demoId('40', rank)
        const list = demoLists()[surprise.list]!
        await trx.table('surprises').insert({
          id,
          list_id: list.id,
          author_person_id: surprise.managed ? managedPersonId : demoPeople[surprise.author]!.id,
          title: surprise.title,
          note: surprise.note ?? null,
          url: surprise.url ?? null,
          price_cents: surprise.price ?? null,
          image_id: imageIds[rank],
        })
        if (surprise.reserved === undefined) continue
        const giverId = demoPeople[surprise.reserved]!.id
        const actor = personViewer(giverId)
        const gift = await SecrecyService.giftableSurprise(trx, actor, id)
        if (!gift) continue
        await SecrecyService.reserve(trx, actor, gift, { giverId, variantId: null })
        if (surprise.bought)
          await trx.from('reservations').where('surprise_id', id).update({ status: 'bought' })
      }
    })
  }

  /** Once: a Wish removed since must not come back. Ranks start far from those of `demoWishes`. */
  private async addFollowed() {
    const rank = (index: number) => 80 + index
    const ids = demoFollowed.map((_, index) => demoId('10', rank(index)))
    if (await db.from('wishes').whereIn('id', ids).first()) return
    for (const [index, wish] of demoFollowed.entries()) await this.addWish(rank(index), wish)
    await db.transaction(async (trx) => {
      const giverId = demoPeople[0].id
      const actor = personViewer(giverId)
      for (const [index, { variant, bought, now }] of demoFollowed.entries()) {
        const id = ids[index]!
        const variantOf = (position: number) => demoId('30', rank(index) * 10 + position)
        const gift = await SecrecyService.giftable(trx, actor, id)
        if (!gift) continue
        const variantId = variant === undefined ? null : variantOf(variant)
        await SecrecyService.reserve(trx, actor, gift, { giverId, variantId })
        if (bought) await trx.from('reservations').where('wish_id', id).update({ status: 'bought' })
        // By the Recipient, so that the giver finds each of them in their notifications.
        const recipientId = gift.list.person_id
        if (now.removed) {
          await SecrecyService.withdrawWish(trx, id, recipientId)
          await trx.from('wishes').where('id', id).delete()
          continue
        }
        const changed = {
          ...(now.title && { title: now.title }),
          ...(now.price && { price_cents: now.price }),
        }
        await SecrecyService.changingWish(trx, recipientId, id, async () => {
          if (now.withoutVariant !== undefined)
            await trx.from('wish_variants').where('id', variantOf(now.withoutVariant)).delete()
          if (Object.keys(changed).length) await trx.from('wishes').where('id', id).update(changed)
        })
        if (now.received) await SecrecyService.receiveWish(trx, id, true, recipientId)
      }
    })
  }

  private async addImage(rank: number, personId: string, name?: string) {
    if (!name) return null
    const id = demoId('20', rank)
    if (await db.from('images').where('id', id).first()) return id
    const image = await convertImage(await readFile(app.makePath(`docs/mockups/img/${name}.jpg`)))
    if (typeof image === 'string') throw new Error(`Unreadable demo picture: ${name}`)
    const now = new Date().toISOString()
    const row = { uploaded_by_id: personId, attached_at: now }
    return storeImage(image, (file) => db.table('images').insert({ ...file, ...row }), id)
  }
}
