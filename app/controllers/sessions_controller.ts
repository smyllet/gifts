import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import db from '@adonisjs/lucid/services/db'
import Account from '#models/account'
import { instanceBrand } from '#services/instance_brand'
import { guestSessionAge } from '#services/session_store'
import { openAccountSession } from '#services/account_session'
import { authenticationOptions, verifyAuthentication } from '#services/passkey_service'

export default class SessionsController {
  async create({ auth, inertia, response, i18n }: HttpContext) {
    if (await auth.check()) return response.redirect().withQs(false).toRoute('home')
    return inertia.render('auth/login', {
      ...instanceBrand(),
      title: i18n.t('auth.sign_in_title'),
      busyLabel: i18n.t('auth.confirming'),
      optionsUrl: router.urlBuilder.urlFor('sessions.options'),
      submitUrl: router.urlBuilder.urlFor('sessions.store'),
      label: i18n.t('auth.sign_in'),
      failure: i18n.t('auth.sign_in_failed'),
      unsupported: i18n.t('auth.unsupported'),
      copyLabel: i18n.t('auth.copy_address'),
      copied: i18n.t('auth.copied'),
    })
  }

  async options({ session, response, i18n }: HttpContext) {
    const options = await authenticationOptions(session.sessionId)
    return options ?? response.status(503).send({ message: i18n.t('auth.try_again_later') })
  }

  async store(ctx: HttpContext) {
    const id = await verifyAuthentication(ctx.session.sessionId, ctx.request.body())
    const account = id && (await Account.find(id))
    if (!account)
      return ctx.response.status(401).send({ message: ctx.i18n.t('auth.sign_in_failed') })
    return { redirect: await openAccountSession(ctx, account) }
  }

  async destroy(ctx: HttpContext) {
    await db.from('login_challenges').where('session_id', ctx.session.sessionId).delete()
    await ctx.auth.use('web').logout()
    ctx.session.clear()
    ctx.session.regenerate()
    ctx.session.config.cookie.maxAge = guestSessionAge
    ctx.inertia.clearHistory()
    return ctx.response.redirect().withQs(false).status(303).toRoute('sessions.create')
  }
}
