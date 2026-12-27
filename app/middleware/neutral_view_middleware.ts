import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { isStatelessRoute } from '#middleware/session_middleware'
import { alignCopies } from '#services/neutral_view'
import { toSameAddress } from '#services/return_path'

/**
 * Keeps the copies of the neutral view held by the browser in step with the session, before any page
 * is made: like the marker of the Account, a wrong one is put right by a redirect to the same address.
 */
export default class NeutralViewMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    if (isStatelessRoute(ctx) || !ctx.auth.isAuthenticated) return next()
    if (['GET', 'HEAD'].includes(ctx.request.method()) && (await alignCopies(ctx)))
      return toSameAddress(ctx)
    return next()
  }
}
