import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { bySoonest, listCard, ofPerson, wishSummaries } from '#services/list_presenter'
import {
  byName,
  groupsOf,
  sharedGroups,
  visibleLists,
  type Group,
  type Person,
} from '#services/lists'
import { installHelpOnce } from '#services/install_help'
import { managedBy } from '#services/managers'
import { pageShell } from '#services/page_shell'

export default class HomeController {
  async show(ctx: HttpContext) {
    const { auth, inertia, i18n } = ctx
    const me = auth.user!.personId
    const person = await db.from('people').where('id', me).select('name').firstOrFail()
    return inertia.render('home', {
      ...pageShell(ctx),
      greeting: i18n.t('auth.greeting', { name: person.name }),
      groups: await this.groups(ctx, me),
      installHelp: installHelpOnce(ctx),
      labels: {
        no_lists: i18n.t('lists.no_lists'),
        no_groups: i18n.t('lists.no_groups'),
        alone: i18n.t('lists.alone'),
      },
    })
  }

  private async groups(ctx: HttpContext, me: string) {
    const client = db.connection()
    const mine = await groupsOf(client, me)
    const sections: Array<{ group: Group; owner: Person | null }> = mine.map((group) => ({
      group,
      owner: null,
    }))
    const owners = await managedBy(me)
    for (const owner of owners.sort(byName))
      for (const group of await groupsOf(client, owner.id))
        if (!mine.some(({ id }) => id === group.id)) sections.push({ group, owner })

    const members = await db
      .query<Person & { group_id: string }>()
      .from('group_people')
      .join('people', 'people.id', 'group_people.person_id')
      .whereIn(
        'group_people.group_id',
        sections.map(({ group }) => group.id)
      )
      .select('group_people.group_id', 'people.id', 'people.name', 'people.color', 'people.shape')
    const lists = await visibleLists(client, me).whereNull('lists.archived_at')
    lists.sort(bySoonest)
    const listIds = lists.map((list) => list.id)
    const shared = await sharedGroups(client, listIds)
    const wishes = await wishSummaries(client, listIds)

    return sections.map(({ group, owner }) => {
      const sharedHere = lists.filter((list) =>
        shared.get(list.id)?.some(({ id }) => id === group.id)
      )
      const people = members
        .filter(
          ({ group_id: id, ...person }) => id === group.id && ![me, owner?.id].includes(person.id)
        )
        .sort(byName)
        .map(({ id, name, color, shape }) => ({
          person: { id, name, color, shape },
          lists: sharedHere.filter((list) => list.person_id === id),
        }))
        .sort((a, b) => {
          const [first, second] = [a.lists[0], b.lists[0]]
          // People without a List come last: which ones have a hidden List never shows.
          return first && second ? bySoonest(first, second) : Number(!first) - Number(!second)
        })
      return {
        id: group.id,
        name: group.name,
        owner: owner ? ctx.i18n.t('lists.groups_of', { person: ofPerson(owner.name) }) : null,
        people: people.map(({ person, lists: theirs }) => ({
          ...person,
          ofPerson: ofPerson(person.name),
          lists: theirs.map((list) => listCard(ctx, list, wishes.get(list.id))),
        })),
      }
    })
  }
}
