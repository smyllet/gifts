import type { HttpContext } from '@adonisjs/core/http'
import { SecrecyService } from '#secrecy/secrecy_service'
import { giveGift } from '#services/give_gift'

export default class SurpriseReservationsController {
  store(ctx: HttpContext) {
    return giveGift(
      ctx,
      (...gift) => SecrecyService.giftableSurprise(...gift),
      'surprises.closed',
      {
        secret: true,
      }
    )
  }
}
