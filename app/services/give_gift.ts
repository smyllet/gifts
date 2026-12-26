import type { HttpContext } from '@adonisjs/core/http'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { SecrecyService, type Giftable } from '#secrecy/secrecy_service'
import { personViewer, type Viewer } from '#secrecy/viewer'
import { accountTransaction } from '#services/account_session'
import { notFound } from '#services/list_change'
import { inNeutralView } from '#services/neutral_view'
import { createReservationValidator } from '#validators/reservation'

type Open = (
  trx: TransactionClientContract,
  viewer: Viewer,
  id: string,
  giverId: unknown
) => Promise<Giftable | null>

/**
 * Reserves a Wish or a Surprise: `open` finds it, `closed` says why it takes no Reservation.
 * `secret`: its existence is one, so a neutral browser is refused before it is looked for.
 */
export function giveGift(ctx: HttpContext, open: Open, closed: string, { secret = false } = {}) {
  const { i18n, params, request, response } = ctx
  return accountTransaction(ctx, async (trx, { person_id: me }) => {
    const viewer = personViewer(me)
    const neutral = await inNeutralView(ctx, trx)
    const refuse = () => response.conflict({ message: i18n.t('neutral.refused') })
    if (secret && neutral) return refuse()
    // The Recipient, or their Manager in their name, leaves here: before the state and the form.
    const found = await open(trx, viewer, params.id, request.body().giverId)
    if (!found) return notFound(ctx)
    if (neutral) return refuse()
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
    if (refusal.reason === 'closed') return response.conflict({ message: i18n.t(closed) })
    return response.conflict({
      message: refusal.mine
        ? i18n.t('reservations.already_mine')
        : i18n.t('reservations.taken', { name: refusal.by }),
    })
  })
}
