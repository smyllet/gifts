import type { HttpContext } from '@adonisjs/core/http'
import { leaveNeutralView } from '#services/neutral_view'
import { returnPath } from '#services/return_path'

export default class NeutralViewController {
  /** The only way out within a session: never a mere address, which anything can open. */
  async destroy(ctx: HttpContext) {
    await leaveNeutralView(ctx)
    const { page } = ctx.request.body()
    return ctx.response.redirect().withQs(false).status(303).toPath(returnPath(page))
  }
}
