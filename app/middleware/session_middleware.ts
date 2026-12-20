import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import SessionMiddleware from '@adonisjs/session/session_middleware'

export function isLivenessRoute(ctx: HttpContext) {
  return ctx.route?.name === 'health_checks.live' && ctx.route.pattern === '/health/live'
}

export default class ApplicationSessionMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    if (isLivenessRoute(ctx)) {
      return next()
    }

    const middleware = await ctx.containerResolver.make(SessionMiddleware)
    return middleware.handle(ctx, next)
  }
}
