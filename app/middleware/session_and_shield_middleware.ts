import app from '@adonisjs/core/services/app'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import SessionMiddleware from '@adonisjs/session/session_middleware'
import ShieldMiddleware from '@adonisjs/shield/shield_middleware'

/**
 * Applies session and shield (CSRF + security headers) to every route by default,
 * exempting only the stateless liveness endpoint `/health/live` (INS-5).
 */
export default class SessionAndShieldMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    if (ctx.route?.name === 'health_checks.live' && ctx.route?.pattern === '/health/live') {
      return next()
    }

    const sessionMiddleware = await app.container.make(SessionMiddleware)
    const shieldMiddleware = await app.container.make(ShieldMiddleware)

    return sessionMiddleware.handle(ctx, () => shieldMiddleware.handle(ctx, next))
  }
}
