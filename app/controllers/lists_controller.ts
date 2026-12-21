import { randomUUIDv7 } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { accountTransaction } from '#services/account_session'
import { listLabels, occasion, ofPerson } from '#services/list_presenter'
import { groupsOf, peopleActedFor, sharedGroups, visibleLists, type Person } from '#services/lists'
import { managersFor } from '#services/managers'
import { pageShell } from '#services/page_shell'
import { createListValidator, updateListValidator } from '#validators/list'

const url = router.urlBuilder

export default class ListsController {
  async show(ctx: HttpContext) {
    const { i18n } = ctx
    const me = ctx.auth.user!.personId
    const client = db.connection()
    const list = await visibleLists(client, me).where('lists.id', ctx.params.id).firstOrFail()
    const person = await db
      .query<Person>()
      .from('people')
      .where('id', list.person_id)
      .select('id', 'name', 'color', 'shape')
      .firstOrFail()
    const own = person.id === me
    const manages = Boolean(await this.recipient(client, me, person.id))
    const archived = list.archived_at !== null
    const shared = await sharedGroups(client, manages ? [list.id] : [])
    const groups = shared.get(list.id) ?? []
    const sharing = async () => {
      if (archived) return i18n.t('lists.archived_help')
      if (groups.length)
        return i18n.t('lists.shared_with', {
          groups: new Intl.ListFormat('fr').format(groups.map((group) => group.name)),
        })
      if (!own) return i18n.t('lists.draft_managed', { name: person.name })
      const managers = await managersFor(me)
      return i18n.t(managers.length ? 'lists.draft_with_managers' : 'lists.draft_own')
    }
    return ctx.inertia.render('lists/show', {
      ...pageShell(ctx),
      person: { name: person.name, color: person.color, shape: person.shape },
      name: list.name,
      ...occasion(ctx, list.occasion_on),
      own,
      manages,
      owner: i18n.t('lists.owner', { person: ofPerson(person.name) }),
      // Someone else's reader learns nothing about the Groups of this List.
      sharing: manages ? await sharing() : null,
      edit:
        manages && !archived
          ? {
              url: url.urlFor('lists.update', { id: list.id }),
              occasionOn: list.occasion_on,
              groups: await groupsOf(client, person.id),
              selectedGroups: groups.map((group) => group.id),
            }
          : null,
      removal: manages
        ? {
            url: url.urlFor('lists.destroy', { id: list.id }),
            title: i18n.t('lists.delete_title', { name: list.name }),
          }
        : null,
      labels: listLabels(ctx),
    })
  }

  async store(ctx: HttpContext) {
    const { personId, name, occasionOn, groupIds } = await createListValidator.validate(
      ctx.request.body(),
      this.messages(ctx)
    )
    return accountTransaction(ctx, async (trx, account) => {
      if (!(await this.recipient(trx, account.person_id, personId))) return this.notFound(ctx)
      if (!(await this.recipientGroups(trx, personId, groupIds))) return this.wrongGroups(ctx)
      const id = randomUUIDv7()
      await trx.table('lists').insert({ id, person_id: personId, name, occasion_on: occasionOn })
      await this.share(trx, id, groupIds)
      return ctx.response.created({
        href: url.urlFor('lists.show', { id }),
        message: ctx.i18n.t('lists.created'),
      })
    })
  }

  async update(ctx: HttpContext) {
    const { name, occasionOn, groupIds } = await updateListValidator.validate(
      ctx.request.body(),
      this.messages(ctx)
    )
    return this.change(ctx, async (trx, list) => {
      if (list.archived_at)
        return ctx.response.conflict({ message: ctx.i18n.t('lists.archived_help') })
      if (!(await this.recipientGroups(trx, list.person_id, groupIds))) return this.wrongGroups(ctx)
      await trx
        .from('lists')
        .where('id', list.id)
        .update({ name, occasion_on: occasionOn, updated_at: new Date().toISOString() })
      await trx.from('list_groups').where('list_id', list.id).delete()
      await this.share(trx, list.id, groupIds)
      return { message: ctx.i18n.t('lists.saved') }
    })
  }

  destroy(ctx: HttpContext) {
    return this.change(ctx, async (trx, list) => {
      await trx.from('lists').where('id', list.id).delete()
      return { href: url.urlFor('my_lists.index'), message: ctx.i18n.t('lists.deleted') }
    })
  }

  /** Runs a change on a List the Account may change: 404 when hidden, 403 when only readable. */
  private change<T>(
    ctx: HttpContext,
    run: (
      trx: TransactionClientContract,
      list: Awaited<ReturnType<typeof visibleLists>>[number]
    ) => Promise<T>
  ) {
    return accountTransaction(ctx, async (trx, { person_id: me }) => {
      const list = await visibleLists(trx, me).where('lists.id', ctx.params.id).first()
      if (!list) return this.notFound(ctx)
      if (!(await this.recipient(trx, me, list.person_id)))
        return ctx.response.forbidden({ message: ctx.i18n.t('lists.forbidden') })
      return run(trx, list)
    })
  }

  private recipient(
    client: Parameters<typeof peopleActedFor>[0],
    me: string,
    personId: string
  ): Promise<{ id: string } | null> {
    return peopleActedFor(client, me).where('people.id', personId).select('people.id').first()
  }

  private async recipientGroups(
    trx: TransactionClientContract,
    personId: string,
    groupIds: string[]
  ) {
    const groups = await groupsOf(trx, personId)
    const allowed = new Set(groups.map((group) => group.id))
    return groupIds.every((id) => allowed.has(id))
  }

  private async share(trx: TransactionClientContract, listId: string, groupIds: string[]) {
    if (!groupIds.length) return
    await trx
      .table('list_groups')
      .multiInsert(groupIds.map((group_id) => ({ list_id: listId, group_id })))
  }

  private messages({ i18n }: HttpContext) {
    return { messagesProvider: i18n.createMessagesProvider('list_validation') }
  }

  private notFound({ response, i18n }: HttpContext) {
    return response.notFound({ message: i18n.t('interface.not_found') })
  }

  private wrongGroups({ response, i18n }: HttpContext) {
    return response.unprocessableEntity({ message: i18n.t('lists.wrong_groups') })
  }
}
