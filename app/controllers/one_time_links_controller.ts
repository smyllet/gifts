import type { HttpContext } from '@adonisjs/core/http'
import { acceptInvitation, findInvitation } from '#services/one_time_link_service'
import { registrationOptions, verifyRegistration } from '#services/passkey_service'
import { openAccountSession } from '#services/account_session'

export default class OneTimeLinksController {
  async options(ctx: HttpContext) {
    const invitation = await findInvitation(ctx.params.token)
    if (!invitation)
      return ctx.response.status(404).send({ message: ctx.i18n.t('auth.link_invalid') })
    if (await ctx.auth.check()) {
      return ctx.response.status(403).send({ message: ctx.i18n.t('auth.sign_out_first') })
    }
    const options = await registrationOptions(ctx.session.sessionId, invitation.id, invitation.name)
    return options ?? ctx.response.status(503).send({ message: ctx.i18n.t('auth.try_again_later') })
  }

  async accept(ctx: HttpContext) {
    const invitation = await findInvitation(ctx.params.token)
    if (!invitation)
      return ctx.response.status(404).send({ message: ctx.i18n.t('auth.link_invalid') })
    if (await ctx.auth.check()) {
      return ctx.response.status(403).send({ message: ctx.i18n.t('auth.sign_out_first') })
    }

    const verification = await verifyRegistration(
      ctx.session.sessionId,
      invitation.id,
      ctx.request.body()
    )
    if (!verification) {
      return ctx.response.status(400).send({ message: ctx.i18n.t('auth.registration_failed') })
    }

    const agent = ctx.request.header('user-agent') ?? ''
    const device = /iPhone/i.test(agent)
      ? 'iphone'
      : /iPad/i.test(agent)
        ? 'ipad'
        : /Android/i.test(agent)
          ? 'android'
          : /Macintosh/i.test(agent)
            ? 'mac'
            : /Windows/i.test(agent)
              ? 'windows'
              : 'other'
    const account = await acceptInvitation(
      invitation.id,
      verification.credential,
      verification.userHandle,
      ctx.i18n.t(`auth.device_${device}`)
    )
    if (account === false) {
      return ctx.response.status(400).send({ message: ctx.i18n.t('auth.registration_failed') })
    }
    if (!account) return ctx.response.status(404).send({ message: ctx.i18n.t('auth.link_invalid') })
    return { redirect: await openAccountSession(ctx, account) }
  }
}
