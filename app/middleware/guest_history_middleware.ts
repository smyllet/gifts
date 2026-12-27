import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { isStatelessRoute } from '#middleware/session_middleware'

export default class GuestHistoryMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    if (!isStatelessRoute(ctx) && ['GET', 'HEAD'].includes(ctx.request.method())) {
      if (!(await ctx.auth.check())) {
        ctx.inertia.clearHistory()
        ctx.view.share({ clearGuestHistory: true })
      }
    }
    return next()
  }
}
