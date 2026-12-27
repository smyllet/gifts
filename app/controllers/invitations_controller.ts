import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import db from '@adonisjs/lucid/services/db'
import { instanceBrand } from '#services/instance_brand'
import { findLink, linkConflicts, type LinkKind } from '#services/one_time_link_service'

export default class InvitationsController {
  show(ctx: HttpContext) {
    return this.showLink(ctx, 'invitation')
  }

  recovery(ctx: HttpContext) {
    return this.showLink(ctx, 'recovery')
  }

  device(ctx: HttpContext) {
    return this.showLink(ctx, 'device')
  }

  private async showLink(ctx: HttpContext, kind: LinkKind) {
    const { request, response, params, i18n, inertia, auth, view } = ctx
    const invitation = await findLink(kind, params.token)
    const account = (await auth.check()) ? auth.user! : undefined

    if (!invitation || linkConflicts(invitation, account)) {
      const current =
        invitation && account
          ? await db.from('people').where('id', account.personId).select('name').firstOrFail()
          : null
      const title = current
        ? i18n.t('auth.account_open', { name: current.name })
        : i18n.t('auth.link_invalid')
      const status = current ? 403 : 404
      const visit = Boolean(request.header('X-Inertia'))
      response.status(status)
      if (!visit && request.accepts(['html', 'json']) === 'json') {
        return response.send({ message: title })
      }
      const props = {
        ...instanceBrand(),
        title,
        pageTitle: i18n.t(current ? 'auth.account_open_title' : 'auth.link_invalid'),
        instructions: i18n.t(current ? 'auth.sign_out_first' : 'auth.link_help'),
        url: router.urlBuilder.urlFor(current ? 'sessions.destroy' : 'sessions.create'),
        label: i18n.t(current ? 'auth.sign_out' : 'auth.sign_in'),
      }
      if (visit) {
        return inertia.render('auth/link_refused', { ...props, signsOut: Boolean(current) })
      }
      return response.send(
        await view.render('invitation_status', {
          ...props,
          csrf: current ? request.csrfToken : undefined,
        })
      )
    }

    const linkParams = { kind, token: params.token }
    return inertia.render('auth/invitation', {
      ...instanceBrand(),
      title: i18n.t(`auth.${kind}_title`),
      busyLabel: i18n.t('auth.confirming'),
      greeting: i18n.t('auth.greeting', { name: invitation.name }),
      person: { name: invitation.name, color: invitation.color, shape: invitation.shape },
      intro: i18n.t(`auth.${kind}_intro`),
      noteTitle: i18n.t('auth.invitation_note_title'),
      note: i18n.t('auth.invitation_note'),
      confirmation: i18n.t('auth.invitation_confirmation'),
      artLabel: i18n.t('auth.invitation_art'),
      optionsUrl: router.urlBuilder.urlFor('one_time_links.options', linkParams),
      submitUrl: router.urlBuilder.urlFor('one_time_links.accept', linkParams),
      label: i18n.t(kind === 'invitation' ? 'auth.enter' : `auth.${kind}_action`),
      failure: i18n.t(
        kind === 'invitation' ? 'auth.registration_failed' : 'auth.device_registration_failed'
      ),
      alreadyRegistered: kind === 'device' ? i18n.t('auth.device_already_registered') : undefined,
      unsupported: i18n.t('auth.unsupported'),
      copyLabel: i18n.t('auth.copy_address'),
      copied: i18n.t('auth.copied'),
    })
  }
}
