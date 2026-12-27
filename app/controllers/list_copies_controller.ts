import { randomUUIDv7 } from 'node:crypto'
import { Exception } from '@adonisjs/core/exceptions'
import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { imageUrl } from '#services/images'
import { actedFor, changeList } from '#services/list_change'
import { bySoonest, listLabels } from '#services/list_presenter'
import { visibleLists, type List, type Person } from '#services/lists'
import { isNeutral, readPage, strays, toNeutral } from '#services/neutral_view'
import { pageShell } from '#services/page_shell'
import { copyWishes, visibleWishes } from '#services/wishes'
import { copyListValidator } from '#validators/list'

const url = router.urlBuilder
const nameLimit = 80

/** Copies Wishes to another List of the same Person. Neither the page nor the answer reads a Secret. */
export default class ListCopiesController {
  async create(ctx: HttpContext) {
    const page = await readPage(ctx, (trx) => this.page(ctx, trx))
    return page && ctx.inertia.render('lists/copy', { ...pageShell(ctx), ...page })
  }

  private async page(ctx: HttpContext, trx: TransactionClientContract) {
    const me = ctx.auth.user!.personId
    const list = await visibleLists(trx, me).where('lists.id', ctx.params.id).firstOrFail()
    if (!(await actedFor(trx, me, list.person_id)))
      throw new Exception(ctx.i18n.t('lists.forbidden'), { status: 403 })
    const person = await trx
      .query<Person>()
      .from('people')
      .where('id', list.person_id)
      .select('id', 'name', 'color', 'shape')
      .firstOrFail()
    const path = url.urlFor('lists.show', { id: list.id })
    // The neutral view only browses: it has no page to change a List.
    if ((person.id !== me && isNeutral(ctx)) || (await strays(ctx, trx, person)))
      return toNeutral(ctx, path)
    const wishes = await visibleWishes(trx, me)
      .where('wishes.list_id', list.id)
      .orderBy(['wishes.position', 'wishes.id'])
    const targets = await this.targets(trx, me, list)
    return {
      person: { name: person.name, color: person.color, shape: person.shape },
      back: { href: path, text: list.name },
      wishes: wishes.map((wish) => ({
        id: wish.id,
        title: wish.title,
        image: wish.image_id && imageUrl(wish.image_id, 400),
        checked: wish.received_at === null,
      })),
      targets: targets.sort(bySoonest).map(({ id, name }) => ({ id, name })),
      storeUrl: url.urlFor('list_copies.store', { id: list.id }),
      labels: listLabels(ctx),
    }
  }

  async store(ctx: HttpContext) {
    const { i18n, request, response } = ctx
    const { wishIds, listId } = await copyListValidator.validate(request.body(), {
      messagesProvider: i18n.createMessagesProvider('list_validation'),
    })
    const refuse = (field: string, key: string) =>
      response.unprocessableEntity({ errors: [{ field, message: i18n.t(key) }] })
    return changeList(
      ctx,
      async (trx, list, me) => {
        const wishes = await trx.from('wishes').where('list_id', list.id).whereIn('id', wishIds)
        if (wishes.length !== wishIds.length) return refuse('wishIds', 'lists.wrong_wishes')
        // One refusal for all: it does not tell a List of someone else from an unknown one.
        const target = listId
          ? await this.targets(trx, me, list).where('lists.id', listId).first()
          : await this.next(ctx, trx, list)
        if (!target) return refuse('listId', 'lists.wrong_target')
        await copyWishes(trx, list.id, target.id, wishIds)
        return response.created({
          href: url.urlFor('lists.show', { id: target.id }),
          message: i18n.t('lists.copied', { count: wishIds.length }),
        })
      },
      { archived: true }
    )
  }

  /** The other open Lists of the same Person. */
  private targets(trx: TransactionClientContract, me: string, { id, person_id: personId }: List) {
    return visibleLists(trx, me)
      .where('lists.person_id', personId)
      .whereNot('lists.id', id)
      .whereNull('lists.archived_at')
  }

  /** A Draft, without the date nor the Groups of the first one. */
  private async next(ctx: HttpContext, trx: TransactionClientContract, list: List) {
    const id = randomUUIDv7()
    const suffix = [...ctx.i18n.t('lists.copy_name', { name: '' })].length
    const start = [...list.name].slice(0, nameLimit - suffix).join('')
    const name = ctx.i18n.t('lists.copy_name', { name: start.trimEnd() })
    await trx.table('lists').insert({ id, person_id: list.person_id, name })
    return { id }
  }
}
