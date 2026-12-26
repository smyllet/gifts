import type { HttpContext } from '@adonisjs/core/http'
import { SecrecyService } from '#secrecy/secrecy_service'
import { giveGift } from '#services/give_gift'

export default class WishReservationsController {
  store(ctx: HttpContext) {
    return giveGift(ctx, (...wish) => SecrecyService.giftable(...wish), 'reservations.closed')
  }
}
