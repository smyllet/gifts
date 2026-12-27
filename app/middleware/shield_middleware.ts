import { isStatelessRoute } from '#middleware/session_middleware'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import i18nManager from '@adonisjs/i18n/services/main'
import { errors as shieldErrors } from '@adonisjs/shield'
import ShieldMiddleware from '@adonisjs/shield/shield_middleware'

declare module '@adonisjs/core/http' {
  interface HttpContext {
    i18n: ReturnType<typeof i18nManager.locale>
  }
}

export default class ApplicationShieldMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    if (isStatelessRoute(ctx)) return next()

    ctx.i18n = i18nManager.locale()
    const middleware = await ctx.containerResolver.make(ShieldMiddleware)
    try {
      return await middleware.handle(ctx, next)
    } catch (error) {
      const providedSessionId = ctx.request.cookie(ctx.session.config.cookieName)
      const requiresAccount = Array.from(ctx.route?.middleware.all() ?? []).some(
        (entry) => typeof entry !== 'function' && entry.name === 'account'
      )
      if (
        error instanceof shieldErrors.E_BAD_CSRF_TOKEN &&
        requiresAccount &&
        providedSessionId &&
        providedSessionId !== ctx.session.sessionId
      ) {
        return ctx.response.redirect().withQs(false).toRoute('sessions.create')
      }
      throw error
    }
  }
}
