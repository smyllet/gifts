import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { returnPath } from '#services/return_path'
import db from '@adonisjs/lucid/services/db'

export default class AccountMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    if (!(await ctx.auth.check())) {
      if (['GET', 'HEAD'].includes(ctx.request.method())) {
        ctx.session.put('auth.return', returnPath(ctx.request.url(true)))
      }
      return ctx.response.redirect().withQs(false).toRoute('sessions.create')
    }

    const now = new Date()
    await db
      .from('accounts')
      .where('id', ctx.auth.user!.id)
      .where((query) => {
        query
          .whereNull('last_seen_at')
          .orWhere('last_seen_at', '<=', new Date(now.getTime() - 3_600_000).toISOString())
      })
      .update({ last_seen_at: now.toISOString() })

    return next()
  }
}
