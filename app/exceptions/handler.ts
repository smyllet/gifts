import { instanceBrand } from '#services/instance_brand'
import { isPrivateLinkPath } from '#services/private_link_path'
import type { HttpError } from '@adonisjs/core/types/http'
import { ExceptionHandler, type HttpContext } from '@adonisjs/core/http'
import { InertiaManager } from '@adonisjs/inertia'
import i18nManager from '@adonisjs/i18n/services/main'
import router from '@adonisjs/core/services/router'
import edge from 'edge.js'

export default class HttpExceptionHandler extends ExceptionHandler {
  protected debug = false

  async report(error: unknown, ctx: HttpContext) {
    if (!isPrivateLinkPath(ctx.request.url())) return super.report(error, ctx)
    const httpError = this.toHttpError(error)
    if (httpError.status >= 500) {
      ctx.logger.error(
        { status: httpError.status, route: ctx.route?.name },
        'Private link request failed'
      )
    }
  }

  async handle(error: unknown, ctx: HttpContext) {
    const httpError = this.toHttpError(error)
    if (isPrivateLinkPath(ctx.request.url())) {
      ctx.response.header('Referrer-Policy', 'no-referrer')
      if (httpError.code !== 'E_TOO_MANY_REQUESTS') return this.renderError(httpError, ctx)
    }
    return super.handle(error, ctx)
  }

  async renderError(error: HttpError, ctx: HttpContext) {
    const status =
      Number.isInteger(error.status) && error.status >= 400 && error.status < 500
        ? error.status
        : 500
    const titles: Partial<Record<number, string>> = {
      400: 'bad_request',
      404: 'not_found',
      413: 'request_too_large',
      415: 'unsupported_media',
      429: 'too_many_requests',
      500: 'internal_error',
    }
    const i18n = i18nManager.locale()
    const title = i18n.t(`interface.${titles[status] ?? 'request_error'}`)
    const response = ctx.response.status(status)
    response.vary('X-Inertia').vary('Accept')

    if (!ctx.request.header('X-Inertia') && ctx.request.accepts(['html', 'json']) === 'json') {
      return response.send({ message: title })
    }

    const props = {
      title,
      ...instanceBrand(),
      homeLabel: i18n.t('interface.back_to_home'),
      homeUrl: router.urlBuilder.urlFor('home'),
    }

    if (isPrivateLinkPath(ctx.request.url())) {
      if (ctx.request.header('X-Inertia')) return response.send({ message: title })
      return response.send(
        await ctx.view.render('invitation_status', {
          ...props,
          label: props.homeLabel,
          url: props.homeUrl,
        })
      )
    }

    try {
      const inertiaManager = await ctx.containerResolver.make(InertiaManager)
      const inertia = inertiaManager.createForRequest(ctx)
      return response.send(
        await inertia.render('error', {
          title: inertia.always(props.title),
          brand: inertia.always(props.brand),
          brandInitial: inertia.always(props.brandInitial),
          homeLabel: inertia.always(props.homeLabel),
          homeUrl: inertia.always(props.homeUrl),
        })
      )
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
