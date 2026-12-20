import app from '@adonisjs/core/services/app'
import { configProvider } from '@adonisjs/core'
import sessionConfig from '#config/session'
import { withGuestSessions } from '#services/session_store'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import SessionMiddleware from '@adonisjs/session/session_middleware'

export function isLivenessRoute(ctx: HttpContext) {
  return ctx.route?.name === 'health_checks.live' && ctx.route.pattern === '/health/live'
}

let resolveSessionConfig:
  Promise<Awaited<ReturnType<typeof sessionConfig.resolver>> | null> | undefined

export default class ApplicationSessionMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    if (isLivenessRoute(ctx)) {
      return next()
    }

    resolveSessionConfig ??= configProvider.resolve(app, sessionConfig)
    const config = await resolveSessionConfig
    if (!config) throw new Error('Missing session configuration')
    if (config.store !== 'database') {
      const middleware = await ctx.containerResolver.make(SessionMiddleware)
      return middleware.handle(ctx, next)
    }

    const emitter = await ctx.containerResolver.make('emitter')
    const middleware = new SessionMiddleware(
      {
        ...config,
        cookie: { ...config.cookie },
        stores: {
          ...config.stores,
          database: withGuestSessions(config.stores.database, config.stores.cookie),
        },
      },
      emitter
    )
    return middleware.handle(ctx, next)
  }
}
