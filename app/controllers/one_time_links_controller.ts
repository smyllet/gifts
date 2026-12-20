import db from '@adonisjs/lucid/services/db'
import type { HttpContext } from '@adonisjs/core/http'
import { acceptLink, findLink, linkConflicts, type LinkKind } from '#services/one_time_link_service'
import { registrationOptions, verifyRegistration } from '#services/passkey_service'
import { openAccountSession } from '#services/account_session'

export default class OneTimeLinksController {
  async options(ctx: HttpContext) {
    const kind = ctx.params.kind as LinkKind
    const invitation = await findLink(kind, ctx.params.token)
    if (!invitation)
      return ctx.response.status(404).send({ message: ctx.i18n.t('auth.link_invalid') })
    if (linkConflicts(invitation, (await ctx.auth.check()) ? ctx.auth.user : undefined)) {
      return ctx.response.status(403).send({ message: ctx.i18n.t('auth.sign_out_first') })
    }
    const keys =
      kind === 'device' && invitation.account_id
        ? await db
            .from('passkeys')
            .where('account_id', invitation.account_id)
            .select('credential_id')
        : []
    return registrationOptions(
      ctx.session,
      invitation.id,
      invitation.name,
      invitation.webauthn_user_id,
      keys.map(({ credential_id }) => ({ id: credential_id }))
    )
  }

  async accept(ctx: HttpContext) {
    const kind = ctx.params.kind as LinkKind
    const invitation = await findLink(kind, ctx.params.token)
    if (!invitation)
      return ctx.response.status(404).send({ message: ctx.i18n.t('auth.link_invalid') })
    const activeAccount = (await ctx.auth.check()) ? ctx.auth.user : undefined
    if (linkConflicts(invitation, activeAccount)) {
      return ctx.response.status(403).send({ message: ctx.i18n.t('auth.sign_out_first') })
    }

    const failure = ctx.i18n.t(
      kind === 'invitation' ? 'auth.registration_failed' : 'auth.device_registration_failed'
    )
    const verification = await verifyRegistration(ctx.session, invitation.id, ctx.request.body())
    if (!verification) {
      return ctx.response.status(400).send({ message: failure })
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
    const account = await acceptLink(
      kind,
      invitation.id,
      invitation.account_id,
      verification.credential,
      verification.userHandle,
      ctx.i18n.t(`auth.device_${device}`),
      activeAccount && { accountId: activeAccount.id, sessionId: ctx.session.sessionId }
    )
    if (account === 'revoked') {
      return ctx.response.unauthorized({ message: ctx.i18n.t('auth.sign_in_failed') })
    }
    if (account === false) {
      return ctx.response.status(400).send({ message: failure })
    }
    if (!account) return ctx.response.status(404).send({ message: ctx.i18n.t('auth.link_invalid') })
    return { redirect: await openAccountSession(ctx, account, verification.credential.id) }
  }
}
