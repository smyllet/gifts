import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { SecrecyService } from '#secrecy/secrecy_service'
import { personViewer } from '#secrecy/viewer'
import { accountTransaction } from '#services/account_session'
import { notFound } from '#services/list_change'
import { listLabels } from '#services/list_presenter'
import { visibleLists } from '#services/lists'
import { inNeutralView, isNeutral, neutralGifts, readPage, toNeutral } from '#services/neutral_view'
import { notificationsPage } from '#services/notification_presenter'
import { pageShell } from '#services/page_shell'

const { urlFor } = router.urlBuilder

/** A notification speaks of a Secret: next to a Recipient, the center only holds the way out. */
export default class NotificationsController {
  async index(ctx: HttpContext) {
    const { auth, i18n, inertia, request } = ctx
    const path = urlFor('notifications.index')
    const page = await readPage(ctx, async (trx) => {
      if (isNeutral(ctx))
        return {
          title: i18n.t('notifications.title'),
          neutral: await neutralGifts(ctx, trx, path),
          labels: listLabels(ctx),
        }
      if (await inNeutralView(ctx, trx)) return toNeutral(ctx, path)
      const asked = Number(request.qs().page)
      const number = Number.isSafeInteger(asked) && asked > 0 ? asked : 1
      const me = personViewer(auth.user!.personId)
      const found = await SecrecyService.notifications(trx, me, number)
      const unread = await SecrecyService.unreadNotifications(trx, me)
      return notificationsPage(ctx, trx, found, { number, unread })
    })
    return page && inertia.render('notifications/index', { ...pageShell(ctx), ...page })
  }

  open(ctx: HttpContext) {
    return this.change(ctx, async (trx, me) => {
      const viewer = personViewer(me)
      const found = await SecrecyService.openNotification(trx, viewer, ctx.params.id)
      if (!found) return notFound(ctx)
      const { type, reservation_id: giftId, list_id: listId } = found
      if (type === 'manager_added') return { href: urlFor('me.show') }
      const list = listId && (await visibleLists(trx, me).where('lists.id', listId).first())
      // Released: the gift is to be taken again, which only makes sense where the List is seen.
      const leadsToGift = type !== 'reservation_released' || list
      if (giftId && leadsToGift && (await SecrecyService.gift(trx, viewer, giftId)))
        return { href: urlFor('gifts.show', { reservationId: giftId }) }
      return { href: list ? urlFor('lists.show', { id: listId }) : urlFor('notifications.index') }
    })
  }

  readAll(ctx: HttpContext) {
    return this.change(ctx, async (trx, me) => {
      await SecrecyService.readNotifications(trx, personViewer(me))
      return { message: ctx.i18n.t('notifications.all_read') }
    })
  }

  /** The identifier is not even read in the neutral view: a 404 would tell which ones exist. */
  private change<T>(
    ctx: HttpContext,
    run: (trx: TransactionClientContract, me: string) => Promise<T>
  ) {
    return accountTransaction(ctx, async (trx, { person_id: me }) => {
      if (await inNeutralView(ctx, trx))
        return ctx.response.conflict({ message: ctx.i18n.t('neutral.refused') })
      return run(trx, me)
    })
  }
}
