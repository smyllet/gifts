import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import db from '@adonisjs/lucid/services/db'
import { inNeutralView } from '#services/neutral_view'

/**
 * Refuses a browser in the neutral view before anything is counted or done, for a route that edits
 * nothing by itself. The others refuse in their own transaction.
 */
export default class OrdinaryViewMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    if (await inNeutralView(ctx, db.connection()))
      return ctx.response.conflict({ message: ctx.i18n.t('neutral.refused') })
    return next()
  }
}
