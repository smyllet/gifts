import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { pageAccountMarker } from '#services/account_marker'
import i18nManager from '@adonisjs/i18n/services/main'
import BaseInertiaMiddleware from '@adonisjs/inertia/inertia_middleware'

export default class InertiaMiddleware extends BaseInertiaMiddleware {
  share(ctx: HttpContext) {
    return {
      errors: ctx.inertia.always(this.getValidationErrors(ctx)),
      accountMarker: ctx.inertia.always(pageAccountMarker(ctx)),
      networkFailure: i18nManager.locale().t('interface.network_failure'),
    }
  }

  flash(ctx: HttpContext) {
    const { session } = ctx as Partial<HttpContext>

    const success: string | undefined = session?.flashMessages.get('success')
    const error: string | undefined = session?.flashMessages.get('error')

    return { success, error }
  }

  async handle(ctx: HttpContext, next: NextFn) {
    await this.init(ctx)

    const output = await next()
    if (ctx.response.getStatus() < 400) {
      const target = ctx.response.getHeader('location')
      this.dispose(ctx)
      // A visit made for an older version: it goes where it was sent, not back to its own address,
      // which can hold what was typed.
      if (target && ctx.response.getStatus() === 409) {
        ctx.response.header('x-inertia-location', target)
        ctx.response.removeHeader('location')
      }
    }

    return output
  }
}

declare module '@adonisjs/inertia/types' {
  type MiddlewareSharedProps = InferSharedProps<InertiaMiddleware>
  export interface SharedProps extends MiddlewareSharedProps {}
}
