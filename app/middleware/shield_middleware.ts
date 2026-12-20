import { isLivenessRoute } from '#middleware/session_middleware'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import i18nManager from '@adonisjs/i18n/services/main'
import ShieldMiddleware from '@adonisjs/shield/shield_middleware'

declare module '@adonisjs/core/http' {
  interface HttpContext {
    i18n: ReturnType<typeof i18nManager.locale>
  }
}

export default class ApplicationShieldMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    if (isLivenessRoute(ctx)) return next()

    ctx.i18n = i18nManager.locale()
    const middleware = await ctx.containerResolver.make(ShieldMiddleware)
    return middleware.handle(ctx, next)
  }
}
