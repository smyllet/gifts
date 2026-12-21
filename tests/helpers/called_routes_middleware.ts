import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { calledRoutes } from './called_routes.js'

export default class CalledRoutesMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    try {
      await next()
    } finally {
      if (ctx.route?.name) calledRoutes.add(ctx.route.name)
    }
  }
}
