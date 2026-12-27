import type { HttpContext } from '@adonisjs/core/http'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { changeList } from '#services/list_change'
import { inNeutralView } from '#services/neutral_view'
import { createShareLink } from '#services/share_links'

/**
 * The neutral view hides the sharing of a List from its Managers: a panel opened before it changes
 * nothing either. The Recipient has nothing to hide from themself.
 */
function changeShareLink(
  ctx: HttpContext,
  message: 'share.created' | 'share.revoked',
  run: (trx: TransactionClientContract, listId: string) => Promise<unknown>
) {
  return changeList(ctx, async (trx, list, me) => {
    if (list.person_id !== me && (await inNeutralView(ctx, trx)))
      return ctx.response.conflict({ message: ctx.i18n.t('neutral.refused') })
    await run(trx, list.id)
    return { message: ctx.i18n.t(message) }
  })
}

/** The answers never tell whether there was a link: the page of the List does, to those it concerns. */
export default class ShareLinksController {
  store(ctx: HttpContext) {
    return changeShareLink(ctx, 'share.created', createShareLink)
  }

  destroy(ctx: HttpContext) {
    return changeShareLink(ctx, 'share.revoked', (trx, listId) =>
      trx.from('share_links').where('list_id', listId).delete()
    )
  }
}
