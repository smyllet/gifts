import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import Account from '#models/account'
import { instanceBrand } from '#services/instance_brand'
import { guestSessionAge } from '#services/session_store'
import { clearAccountMarker } from '#services/account_marker'
import { leaveNeutralView } from '#services/neutral_view'
import { openAccountSession } from '#services/account_session'
import { authenticationOptions, verifyAuthentication } from '#services/passkey_service'

export default class SessionsController {
  async create({ auth, inertia, response, i18n }: HttpContext) {
    if (await auth.check()) return response.redirect().withQs(false).toRoute('home')
    return inertia.render('auth/login', {
      ...instanceBrand(),
      title: i18n.t('auth.sign_in_title'),
      heading: i18n.t('auth.welcome_back'),
      note: i18n.t('auth.invitation_note'),
      confirmation: i18n.t('auth.sign_in_help'),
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

  options({ session }: HttpContext) {
    return authenticationOptions(session)
  }

  async store(ctx: HttpContext) {
    const verified = await verifyAuthentication(ctx.session, ctx.request.body())
    const account = verified && (await Account.find(verified.accountId))
    if (!verified || !account)
      return ctx.response.status(401).send({ message: ctx.i18n.t('auth.sign_in_failed') })
    return { redirect: await openAccountSession(ctx, account, verified.credential) }
  }

  async destroy(ctx: HttpContext) {
    await ctx.auth.use('web').logout()
    ctx.session.clear()
    ctx.session.regenerate()
    ctx.session.config.cookie.maxAge = guestSessionAge
    clearAccountMarker(ctx)
    leaveNeutralView(ctx)
    ctx.inertia.clearHistory()
    return ctx.response.redirect().withQs(false).status(303).toRoute('sessions.create')
  }
}
