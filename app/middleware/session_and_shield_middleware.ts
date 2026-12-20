import shield from '#config/shield'
import app from '@adonisjs/core/services/app'
import encryption from '@adonisjs/core/services/encryption'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import SessionMiddleware from '@adonisjs/session/session_middleware'
import { csrfFactory } from '@adonisjs/shield/guards'
import edge from 'edge.js'

const csrf = csrfFactory(shield.csrf, encryption.use(), edge)

/** Starts the session and verifies CSRF for every matched application route except liveness. */
export default class SessionAndShieldMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    if (ctx.route?.name === 'health_checks.live' && ctx.route?.pattern === '/health/live') {
      return next()
    }

    const sessionMiddleware = await app.container.make(SessionMiddleware)
    return sessionMiddleware.handle(ctx, async () => {
      await csrf(ctx)
      await next()
    })
  }
}
