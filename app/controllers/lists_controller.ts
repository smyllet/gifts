import { randomUUIDv7 } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { SecrecyService } from '#secrecy/secrecy_service'
import { accountTransaction } from '#services/account_session'
import { actedFor, changeList, notFound } from '#services/list_change'
import { isPast, listLabels, occasion, ofPerson, reminder } from '#services/list_presenter'
import { groupsOf, sharedGroups, visibleLists, type Person } from '#services/lists'
import { managersFor } from '#services/managers'
import { neutralView, readPage, strays, toNeutral } from '#services/neutral_view'
import { pageShell } from '#services/page_shell'
import { giftContext, giftSecrets } from '#services/reservation_presenter'
import { shareLink } from '#services/share_links'
import { surpriseSection } from '#services/surprise_presenter'
import { wishCards, wishLabels, wishWarning } from '#services/wish_presenter'
import { archiveListValidator, createListValidator, updateListValidator } from '#validators/list'

const url = router.urlBuilder

export default class ListsController {
  async show(ctx: HttpContext) {
    const page = await readPage(ctx, (trx) => this.page(ctx, trx))
    return page && ctx.inertia.render('lists/show', { ...pageShell(ctx), ...page })
  }

  /** Nothing but a redirection for a browser in the neutral view that asks for the ordinary page. */
  private async page(ctx: HttpContext, trx: TransactionClientContract) {
    const { i18n } = ctx
    const me = ctx.auth.user!.personId
    const list = await visibleLists(trx, me).where('lists.id', ctx.params.id).firstOrFail()
    const person = await trx
      .query<Person>()
      .from('people')
      .where('id', list.person_id)
      .select('id', 'name', 'color', 'shape')
      .firstOrFail()
    const own = person.id === me
    const path = url.urlFor('lists.show', { id: list.id })
    if (await strays(ctx, trx, person)) return toNeutral(ctx, path)
    const neutral = await neutralView(ctx, trx, person, path)
    const manages = Boolean(await actedFor(trx, me, person.id))
    // The neutral view only browses: nothing of the List changes from there.
    const changes = manages && !neutral?.active
    const archived = list.archived_at !== null
    const editable = changes && !archived
    const gifts = neutral?.active ? null : await giftContext(ctx, trx, list, person)
    const shared = await sharedGroups(trx, manages ? [list.id] : [])
    const groups = shared.get(list.id) ?? []
    const sharing = async () => {
      if (archived) return i18n.t('lists.archived_help')
      if (groups.length)
        return i18n.t('lists.shared_with', {
          groups: new Intl.ListFormat('fr').format(groups.map((group) => group.name)),
        })
      if (!own) return i18n.t('lists.draft_managed', { name: person.name })
      const managers = await managersFor(trx, me)
      return i18n.t(managers.length ? 'lists.draft_with_managers' : 'lists.draft_own')
    }
    return {
      person: { name: person.name, color: person.color, shape: person.shape },
      name: list.name,
      ...occasion(ctx, list.occasion_on),
      own,
      manages,
      owner: i18n.t('lists.owner', { person: ofPerson(person.name) }),
      // Someone else's reader learns nothing about the Groups of this List.
      sharing: changes ? await sharing() : null,
      edit: editable
        ? {
            url: url.urlFor('lists.update', { id: list.id }),
            occasionOn: list.occasion_on,
            groups: await groupsOf(trx, person.id),
            selectedGroups: groups.map((group) => group.id),
          }
        : null,
      share: editable ? await shareLink(ctx, trx, list) : null,
      removal: changes
        ? {
            url: url.urlFor('lists.destroy', { id: list.id }),
            title: i18n.t('lists.delete_title', { name: list.name }),
          }
        : null,
      archive: changes
        ? {
            url: url.urlFor('lists.archive', { id: list.id }),
            body: { isArchived: !archived },
            text: i18n.t(archived ? 'lists.reopen' : 'lists.archive'),
            title: i18n.t(archived ? 'lists.reopen_title' : 'lists.archive_title'),
            help: i18n.t(archived ? 'lists.reopen_help' : 'lists.archive_help'),
            submit: i18n.t(archived ? 'lists.reopen_submit' : 'lists.archive'),
          }
        : null,
      copyUrl: changes ? url.urlFor('list_copies.create', { id: list.id }) : null,
      reminder: editable ? reminder(ctx, list, person, own) : null,
      wishes: await wishCards(ctx, trx, list.id, editable),
      wishActions: editable
        ? {
            storeUrl: url.urlFor('wishes.store', { id: list.id }),
            orderUrl: url.urlFor('list_orders.update', { id: list.id }),
            warning: await wishWarning(ctx, trx, person),
          }
        : null,
      neutral,
      secrets: gifts && {
        ...(await giftSecrets(ctx, trx, list, gifts)),
        surprises: await surpriseSection(ctx, trx, list, person, gifts),
      },
      imagesUrl: url.urlFor('images.store'),
      previewUrl: url.urlFor('link_previews.store'),
      labels: listLabels(ctx),
      wishLabels: wishLabels(ctx),
    }
  }

  async store(ctx: HttpContext) {
    const { personId, name, occasionOn, groupIds } = await createListValidator.validate(
      ctx.request.body(),
      this.messages(ctx)
    )
    return accountTransaction(ctx, async (trx, account) => {
      if (!(await actedFor(trx, account.person_id, personId))) return notFound(ctx)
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
    return changeList(ctx, async (trx, list) => {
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

  async archive(ctx: HttpContext) {
    const { isArchived } = await archiveListValidator.validate(
      ctx.request.body(),
      this.messages(ctx)
    )
    return changeList(
      ctx,
      async (trx, list) => {
        if (isArchived !== (list.archived_at !== null)) {
          const now = new Date().toISOString()
          await trx
            .from('lists')
            .where('id', list.id)
            .update({ archived_at: isArchived ? now : null, updated_at: now })
        }
        return { message: ctx.i18n.t(isArchived ? 'lists.archived_done' : 'lists.reopened') }
      },
      { archived: true }
    )
  }

  /** For good. A List whose date was moved to a later day in the meantime keeps its reminder. */
  dismissReminder(ctx: HttpContext) {
    return changeList(ctx, async (trx, list) => {
      if (isPast(list.occasion_on))
        await trx
          .from('lists')
          .where('id', list.id)
          .whereNull('reminder_dismissed_at')
          .update({ reminder_dismissed_at: new Date().toISOString() })
      return { message: ctx.i18n.t('lists.reminder_dismissed') }
    })
  }

  destroy(ctx: HttpContext) {
    return changeList(
      ctx,
      async (trx, list, me) => {
        await SecrecyService.withdrawList(trx, list.id, me)
        await trx.from('lists').where('id', list.id).delete()
        return { href: url.urlFor('my_lists.index'), message: ctx.i18n.t('lists.deleted') }
      },
      { archived: true }
    )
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

  private wrongGroups({ response, i18n }: HttpContext) {
    return response.unprocessableEntity({ message: i18n.t('lists.wrong_groups') })
  }
}
