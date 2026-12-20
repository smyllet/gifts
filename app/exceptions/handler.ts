import env from '#start/env'
import { ExceptionHandler, type HttpContext } from '@adonisjs/core/http'
import { InertiaManager } from '@adonisjs/inertia'
import i18nManager from '@adonisjs/i18n/services/main'
import router from '@adonisjs/core/services/router'
import edge from 'edge.js'

export default class HttpExceptionHandler extends ExceptionHandler {
  protected debug = false

  async handle(error: unknown, ctx: HttpContext) {
    const { status } = this.toHttpError(error)
    if (status !== 404 && status < 500) return super.handle(error, ctx)

    const i18n = i18nManager.locale()
    const title = i18n.t(status === 404 ? 'interface.not_found' : 'interface.internal_error')
    const response = ctx.response.status(status === 404 ? 404 : 500)
    response.vary('X-Inertia').vary('Accept')

    if (!ctx.request.header('X-Inertia') && ctx.request.accepts(['html', 'json']) === 'json') {
      return response.send({ message: title })
    }

    const props = {
      title,
      brand: env.get('APP_NAME', i18n.t('interface.brand')),
      brandInitial: i18n.t('interface.brand_initial'),
      homeLabel: i18n.t('interface.back_to_home'),
      homeUrl: router.urlBuilder.urlFor('home'),
    }

    try {
      const inertiaManager = await ctx.containerResolver.make(InertiaManager)
      const inertia = inertiaManager.createForRequest(ctx)
      return response.send(await inertia.render('error', props))
    } catch (renderError) {
      ctx.logger.error({ err: renderError }, 'Unable to render the error page')
      return response
        .status(500)
        .type('html')
        .send(
          await edge.render('emergency_error', {
            ...props,
            title: i18n.t('interface.internal_error'),
          })
        )
    }
  }
}
