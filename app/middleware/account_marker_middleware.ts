import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { isStatelessRoute } from '#middleware/session_middleware'
import { toSameAddress } from '#services/return_path'
import {
  clearAccountMarker,
  pageAccountMarker,
  receivedAccountMarker,
  sendAccountMarker,
} from '#services/account_marker'

/**
 * Keeps the marker cookie in step with the session. Its value never travels with the content of a
 * page: an answer that arrives late could otherwise bring back both the page and its marker.
 */
export default class AccountMarkerMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    if (isStatelessRoute(ctx)) return next()

    const received = receivedAccountMarker(ctx)
    if (!(await ctx.auth.check())) {
      if (received) clearAccountMarker(ctx)
      return next()
    }
    const marked = received && received === pageAccountMarker(ctx)
    if (!marked && ['GET', 'HEAD'].includes(ctx.request.method())) {
      sendAccountMarker(ctx)
      return toSameAddress(ctx)
    }
    return next()
  }
}
