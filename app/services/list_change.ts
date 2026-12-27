import type { HttpContext } from '@adonisjs/core/http'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { accountTransaction } from '#services/account_session'
import { peopleActedFor, visibleLists, type List } from '#services/lists'
import { inNeutralView } from '#services/neutral_view'
import { visibleWishes, WishRefusal, type Wish } from '#services/wishes'

export function actedFor(
  client: Parameters<typeof peopleActedFor>[0],
  me: string,
  personId: string
): Promise<{ id: string } | null> {
  return peopleActedFor(client, me).where('people.id', personId).select('people.id').first()
}

export function notFound({ response, i18n }: HttpContext) {
  return response.notFound({ message: i18n.t('interface.not_found') })
}

/** The transaction is already undone when a refusal reaches the form. */
export async function formRefusals<T>(ctx: HttpContext, run: () => Promise<T>) {
  try {
    return await run()
  } catch (error) {
    if (!(error instanceof WishRefusal)) throw error
    const message = ctx.i18n.t(`wishes.refused_${error.reason}`)
    return ctx.response.unprocessableEntity({ errors: [{ field: error.field, message }] })
  }
}

/**
 * Runs a change on a List: 404 when the Account does not see it, 403 when it can only read it, 409
 * from the neutral view, which the Recipient does not have, or when it is archived. Everything is
 * checked again inside the transaction.
 */
export function changeList<T>(
  ctx: HttpContext,
  run: (trx: TransactionClientContract, list: List, me: string) => Promise<T>,
  { archived = false } = {}
) {
  return accountTransaction(ctx, async (trx, { person_id: me }) => {
    const list = await visibleLists(trx, me).where('lists.id', ctx.params.id).first()
    return list ? checked(ctx, trx, list, me, archived, () => run(trx, list, me)) : notFound(ctx)
  })
}

/** The same rule for a Wish: it belongs to its List. */
export function changeListOfWish<T>(
  ctx: HttpContext,
  run: (trx: TransactionClientContract, wish: Wish, me: string) => Promise<T>
) {
  return accountTransaction(ctx, async (trx, { person_id: me }) => {
    const wish = await visibleWishes(trx, me).where('wishes.id', ctx.params.id).first()
    if (!wish) return notFound(ctx)
    const list = await visibleLists(trx, me).where('lists.id', wish.list_id).firstOrFail()
    return checked(ctx, trx, list, me, false, () => run(trx, wish, me))
  })
}

async function checked<T>(
  ctx: HttpContext,
  trx: TransactionClientContract,
  list: List,
  me: string,
  archived: boolean,
  run: () => Promise<T>
) {
  if (!(await actedFor(trx, me, list.person_id)))
    return ctx.response.forbidden({ message: ctx.i18n.t('lists.forbidden') })
  if (list.person_id !== me && (await inNeutralView(ctx, trx)))
    return ctx.response.conflict({ message: ctx.i18n.t('neutral.refused') })
  if (list.archived_at && !archived)
    return ctx.response.conflict({ message: ctx.i18n.t('lists.archived_help') })
  return run()
}
