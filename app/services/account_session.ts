import type { HttpContext } from '@adonisjs/core/http'
import type Account from '#models/account'
import { returnPath } from '#services/return_path'

export async function openAccountSession(ctx: HttpContext, account: Account) {
  const destination = returnPath(ctx.session.get('auth.return'))
  ctx.session.clear()
  await ctx.auth.use('web').login(account)
  await ctx.session.tag(account.id)
  return destination
}
