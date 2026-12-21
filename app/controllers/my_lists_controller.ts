import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import db from '@adonisjs/lucid/services/db'
import { bySoonest, listCard, listLabels, ofPerson, wishSummaries } from '#services/list_presenter'
import {
  byName,
  groupsOf,
  peopleActedFor,
  sharedGroups,
  visibleLists,
  type Person,
} from '#services/lists'
import { loneManagedPeople } from '#services/managers'
import { pageShell } from '#services/page_shell'

export default class MyListsController {
  async index(ctx: HttpContext) {
    const { i18n } = ctx
    const me = ctx.auth.user!.personId
    const client = db.connection()
    const people = await peopleActedFor(client, me).select('id', 'name', 'color', 'shape')
    const recipient = people.find((person) => person.id === me)!
    const managed = people.filter((person) => person.id !== me).sort(byName)
    const lists = await visibleLists(client, me).whereIn(
      'lists.person_id',
      people.map((person) => person.id)
    )
    lists.sort(bySoonest)
    const listIds = lists.map((list) => list.id)
    const shared = await sharedGroups(client, listIds)
    const wishes = await wishSummaries(client, listIds)
    const lone = await loneManagedPeople(me)

    const cards = (person: Person) =>
      lists
        .filter((list) => list.person_id === person.id && !list.archived_at)
        .map((list) => listCard(ctx, list, wishes.get(list.id), !shared.has(list.id)))
    const creation = async (person: Person) => {
      const groups = await groupsOf(client, person.id)
      return {
        title:
          person.id === me
            ? i18n.t('lists.create')
            : i18n.t('lists.create_for', { name: person.name }),
        personId: person.id,
        groups,
        selectedGroups: groups.map((group) => group.id),
      }
    }
    const tiles = []
    for (const person of managed)
      tiles.push({
        ...person,
        ofPerson: ofPerson(person.name),
        lists: cards(person),
        warning: lone.has(person.id) ? i18n.t('managers.warning', { name: person.name }) : null,
        creation: await creation(person),
      })

    return ctx.inertia.render('lists/mine', {
      ...pageShell(ctx),
      title: i18n.t('lists.mine'),
      color: recipient.color,
      lists: cards(recipient),
      creation: await creation(recipient),
      managed: tiles,
      archived: [recipient, ...managed].flatMap((person) =>
        lists
          .filter((list) => list.person_id === person.id && list.archived_at)
          .map((list) => ({
            ...listCard(ctx, list, wishes.get(list.id)),
            owner: person.id === me ? null : person.name,
            ofOwner: person.id === me ? null : ofPerson(person.name),
          }))
      ),
      storeUrl: router.urlBuilder.urlFor('lists.store'),
      labels: listLabels(ctx),
    })
  }
}
