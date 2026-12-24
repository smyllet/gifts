import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { isLivenessRoute } from '#middleware/session_middleware'
import { adoptFormerCookie, alignCopies } from '#services/neutral_view'
import { returnPath } from '#services/return_path'

/**
 * Keeps the copies of the neutral view held by the browser in step with the session, before any page
 * is made: like the marker of the Account, a wrong one is put right by a redirect to the same address.
 */
export default class NeutralViewMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    if (isLivenessRoute(ctx) || !ctx.auth.isAuthenticated) return next()
    await adoptFormerCookie(ctx)
    if (['GET', 'HEAD'].includes(ctx.request.method()) && (await alignCopies(ctx)))
      return ctx.response
        .redirect()
        .withQs(false)
        .toPath(returnPath(ctx.request.url(true)))
    return next()
  }
}
