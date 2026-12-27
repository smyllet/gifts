import type { HttpContext } from '@adonisjs/core/http'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { SecrecyService, type OpenReservation } from '#secrecy/secrecy_service'
import { personViewer, type Viewer } from '#secrecy/viewer'
import { accountTransaction } from '#services/account_session'
import { notFound } from '#services/list_change'
import { inNeutralView } from '#services/neutral_view'
import { updateReservationValidator } from '#validators/reservation'

export default class ReservationsController {
  update(ctx: HttpContext) {
    const { i18n, request, response } = ctx
    return this.change(ctx, async (trx, reservation, viewer) => {
      const { status, variantId } = await updateReservationValidator.validate(request.body(), {
        messagesProvider: i18n.createMessagesProvider('reservation_validation'),
      })
      const refusal =
        variantId && (await SecrecyService.setVariant(trx, viewer, reservation, variantId))
      if (refusal === 'archived' || refusal === 'received')
        return response.conflict({ message: i18n.t(`reservations.variant_${refusal}`) })
      if (refusal) {
        const message = i18n.t('reservations.choose_variant')
        return response.unprocessableEntity({ errors: [{ field: 'variantId', message }] })
      }
      if (!status) return { message: i18n.t('reservations.variant_changed') }
      await SecrecyService.setStatus(trx, reservation, status)
      return { message: i18n.t(`reservations.${status === 'bought' ? 'bought' : 'unbought'}`) }
    })
  }

  destroy(ctx: HttpContext) {
    return this.change(
      ctx,
      async (trx, reservation, _viewer, admin) => {
        await SecrecyService.release(trx, reservation, admin)
        return { message: ctx.i18n.t('reservations.released') }
      },
      { admin: true }
    )
  }

  /**
   * A neutral browser gets one refusal, the identifier unread: a 404 beside it would tell which
   * Reservations exist. Else 404 for the Recipient as for an unknown one, before the body.
   */
  private change<T>(
    ctx: HttpContext,
    run: (
      trx: TransactionClientContract,
      reservation: OpenReservation['reservation'],
      viewer: Viewer,
      /** The Admin, when they act on what someone else gives. */
      admin?: string
    ) => Promise<T>,
    { admin = false } = {}
  ) {
    return accountTransaction(ctx, async (trx, { person_id: me, is_admin: isAdmin }) => {
      if (await inNeutralView(ctx, trx))
        return ctx.response.conflict({ message: ctx.i18n.t('neutral.refused') })
      const viewer = personViewer(me)
      const found = await SecrecyService.reservation(trx, viewer, ctx.params.id)
      if (!found) return notFound(ctx)
      if (!found.acted && !(admin && isAdmin))
        return ctx.response.forbidden({ message: ctx.i18n.t('reservations.forbidden') })
      return run(trx, found.reservation, viewer, found.acted ? undefined : me)
    })
  }
}
