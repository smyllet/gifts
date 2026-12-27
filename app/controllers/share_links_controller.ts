import type { HttpContext } from '@adonisjs/core/http'
import { changeList } from '#services/list_change'
import { createShareLink } from '#services/share_links'

/** The answers never tell whether there was a link: the page of the List does, to those it concerns. */
export default class ShareLinksController {
  store(ctx: HttpContext) {
    return changeList(ctx, async (trx, list) => {
      await createShareLink(trx, list.id)
      return { message: ctx.i18n.t('share.created') }
    })
  }

  destroy(ctx: HttpContext) {
    return changeList(ctx, async (trx, list) => {
      await trx.from('share_links').where('list_id', list.id).delete()
      return { message: ctx.i18n.t('share.revoked') }
    })
  }
}
