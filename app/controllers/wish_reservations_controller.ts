import type { HttpContext } from '@adonisjs/core/http'
import { SecrecyService } from '#secrecy/secrecy_service'
import { personViewer } from '#secrecy/viewer'
import { accountTransaction } from '#services/account_session'
import { notFound } from '#services/list_change'
import { inNeutralView } from '#services/neutral_view'
import { createReservationValidator } from '#validators/reservation'

export default class WishReservationsController {
  async store(ctx: HttpContext) {
    const { i18n, params, request, response } = ctx
    return accountTransaction(ctx, async (trx, { person_id: me }) => {
      const viewer = personViewer(me)
      // The Recipient, or their Manager in their name, leaves here: before the state and the form.
      const named = request.body().giverId
      const found = await SecrecyService.giftable(trx, viewer, params.id, named)
      if (!found) return notFound(ctx)
      if (await inNeutralView(ctx, trx))
        return response.conflict({ message: i18n.t('neutral.refused') })
      const { giverId, variantId } = await createReservationValidator.validate(request.body(), {
        messagesProvider: i18n.createMessagesProvider('reservation_validation'),
      })
      const refusal = await SecrecyService.reserve(trx, viewer, found, {
        giverId: giverId ?? me,
        variantId: variantId ?? null,
      })
      if (!refusal) {
        const recipient = await trx.from('people').where('id', found.list.person_id).firstOrFail()
        return response.created({ message: i18n.t('reservations.given', { name: recipient.name }) })
      }
      if (refusal.reason === 'giver') {
        const message = i18n.t('reservations.choose_giver')
        return response.unprocessableEntity({ errors: [{ field: 'giverId', message }] })
      }
      if (refusal.reason === 'variant') {
        const message = i18n.t('reservations.choose_variant')
        return response.unprocessableEntity({ errors: [{ field: 'variantId', message }] })
      }
      if (refusal.reason === 'closed')
        return response.conflict({ message: i18n.t('reservations.closed') })
      return response.conflict({
        message: refusal.mine
          ? i18n.t('reservations.already_mine')
          : i18n.t('reservations.taken', { name: refusal.by }),
      })
    })
  }
}
