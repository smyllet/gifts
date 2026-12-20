import shield from '#config/shield'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { cspFactory, frameGuardFactory, hstsFactory, noSniffFactory } from '@adonisjs/shield/guards'

const guards = [
  cspFactory(shield.csp),
  frameGuardFactory(shield.xFrame),
  hstsFactory(shield.hsts),
  noSniffFactory(shield.contentTypeSniffing),
]

export default class PageHeadersMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    ctx.response.header('X-Robots-Tag', 'noindex, nofollow')
    ctx.response.header('Referrer-Policy', 'same-origin')
    ctx.response.header('Cache-Control', 'private, no-store')
    for (const guard of guards) await guard(ctx)
    return next()
  }
}
