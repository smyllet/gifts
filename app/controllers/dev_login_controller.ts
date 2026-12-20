import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import Account from '#models/account'
import { openAccountSession } from '#services/account_session'
import { tokenDigest } from '#services/one_time_link_service'

export default class DevLoginController {
  async show(ctx: HttpContext) {
    const [link] = await db.rawQuery<{ account_id: string }[]>(
      'DELETE FROM dev_login_links WHERE token_hash = ? AND expires_at > ? RETURNING account_id',
      [tokenDigest(ctx.params.token), Date.now()]
    )
    const account = link && (await Account.find(link.account_id))
    if (!account) return ctx.response.status(404).send({ message: ctx.i18n.t('auth.link_invalid') })
    const destination = await openAccountSession(ctx, account)
    return ctx.response.redirect().withQs(false).toPath(destination)
  }
}
