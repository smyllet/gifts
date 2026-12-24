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
      if (variantId && !(await SecrecyService.setVariant(trx, viewer, reservation, variantId))) {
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
      async (trx, reservation) => {
        await SecrecyService.release(trx, reservation)
        return { message: ctx.i18n.t('reservations.released') }
      },
      { admin: true }
    )
  }

  /** 404 for the Recipient as for an unknown identifier, before looking at the body. */
  private change<T>(
    ctx: HttpContext,
    run: (
      trx: TransactionClientContract,
      reservation: OpenReservation['reservation'],
      viewer: Viewer
    ) => Promise<T>,
    { admin = false } = {}
  ) {
    return accountTransaction(ctx, async (trx, { person_id: me, is_admin: isAdmin }) => {
      const viewer = personViewer(me)
      const found = await SecrecyService.reservation(trx, viewer, ctx.params.id)
      if (!found) return notFound(ctx)
      if (await inNeutralView(ctx, trx))
        return ctx.response.conflict({ message: ctx.i18n.t('neutral.refused') })
      // Once the Wish or the Surprise is withdrawn, its Reservation is only the giver's own trace.
      const { wishId, surpriseId } = found.reservation
      if (!found.acted && !(admin && isAdmin && (wishId || surpriseId)))
        return ctx.response.forbidden({ message: ctx.i18n.t('reservations.forbidden') })
      return run(trx, found.reservation, viewer)
    })
  }
}
