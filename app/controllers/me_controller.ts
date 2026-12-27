import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import db from '@adonisjs/lucid/services/db'
import env from '#start/env'
import { appearanceValidator } from '#validators/administration'
import type { Avatar } from '../../inertia/avatar_palette.js'
import { avatarLabels } from '#services/person_appearance'
import { accountSessionIsActive, accountTransaction } from '#services/account_session'
import { installHelp } from '#services/install_help'
import { managedBy, managerChoices, managersFor } from '#services/managers'
import { inNeutralView, isNeutral } from '#services/neutral_view'
import { pushOffer } from '#services/notification_presenter'
import { pageShell } from '#services/page_shell'
import { revokeOtherSessions } from '#services/revoke_sessions'

export default class MeController {
  async show(ctx: HttpContext) {
    const { auth, inertia, i18n } = ctx
    const account = auth.user!
    const person = await db
      .query<Avatar & { name: string }>()
      .from('people')
      .where('id', account.personId)
      .select('name', 'color', 'shape')
      .firstOrFail()
    const keys = await db
      .query<{ id: string; label: string; created_at: string; last_used_at: string | null }>()
      .from('passkeys')
      .where('account_id', account.id)
      .select('id', 'label', 'created_at', 'last_used_at')
      .orderBy('created_at')
      .orderBy('id')
    const url = router.urlBuilder
    const format = new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'medium',
      timeZone: env.get('APP_TIMEZONE'),
    })
    const labels = [
      'name',
      'rename_person',
      'select_person',
      'add_count',
      'done',
      'save',
      'devices',
      'empty',
      'add',
      'add_short',
      'added_on',
      'last_used',
      'never_used',
      'device_name',
      'rename',
      'remove',
      'remove_help',
      'last_device',
      'disconnect',
      'disconnect_help',
      'cancel',
      'close',
      'busy',
      'failure',
      'qr',
      'scan',
      'enter_code',
      'address',
      'code',
      'expires',
    ] as const
    const managers = await managersFor(db.connection(), account.personId)
    const managedPeople = await managedBy(account.personId)
    const choices = await managerChoices(account.personId, true)
    // Both in one state, as everywhere: nothing about notifications next to a Recipient.
    const push = await db.transaction(async (trx) =>
      isNeutral(ctx) || (await inNeutralView(ctx, trx)) ? null : pushOffer(ctx, trx)
    )
    return inertia.render('me/show', {
      ...pageShell(ctx),
      push,
      // Only made in the ordinary view: the guard of the `<head>` then takes the card away as well.
      ...(push && { neutral: { active: false } }),
      managers: managers.map((manager) => ({
        ...manager,
        deleteUrl: url.urlFor('me.managers.destroy', { managerId: manager.id }),
        action: i18n.t('managers.remove', { name: manager.name }),
      })),
      managedPeople: managedPeople.map((managed) => ({
        ...managed,
        deleteUrl: url.urlFor('me.managed.destroy', { personId: managed.id }),
        action: i18n.t('managers.resign', { name: managed.name }),
      })),
      managerChoices: choices,
      managerStoreUrl: url.urlFor('me.managers.store'),
      managerLabels: Object.fromEntries(
        [
          'my_managers',
          'managed_people',
          'empty',
          'empty_managed',
          'no_choices',
          'add',
          'remove_help',
          'resign_help',
          'resign_short',
          'capabilities',
          'add_help',
        ].map((key) => [key, i18n.t(`managers.${key}`)])
      ),
      title: i18n.t('auth.me'),
      person,
      installHelp: installHelp(ctx),
      avatarLabels: avatarLabels(ctx),
      logoutLabel: i18n.t('auth.sign_out'),
      updateUrl: url.urlFor('me.update'),
      addUrl: url.urlFor('me.devices.store'),
      sessionsUrl: url.urlFor('me.sessions.destroy'),
      labels: Object.fromEntries(
        labels.map((label) => [
          label,
          i18n.t(
            ['select_person', 'add_count'].includes(label) ? `admin.${label}` : `me.${label}`,
            label === 'add_count' ? { count: '{count}' } : {}
          ),
        ])
      ) as Record<(typeof labels)[number], string>,
      devices: keys.map((key) => ({
        id: key.id,
        name: key.label,
        actionLabel: i18n.t('me.device_actions', { name: key.label }),
        added: format.format(
          new Date(
            key.created_at.includes('T') ? key.created_at : key.created_at.replace(' ', 'T') + 'Z'
          )
        ),
        lastUsed: key.last_used_at ? format.format(new Date(key.last_used_at)) : null,
        updateUrl: url.urlFor('me.devices.update', { id: key.id }),
        deleteUrl: url.urlFor('me.devices.destroy', { id: key.id }),
      })),
    })
  }

  async update(ctx: HttpContext) {
    const appearance = await appearanceValidator.validate(ctx.request.body(), {
      messagesProvider: ctx.i18n.createMessagesProvider('admin_validation'),
    })
    await accountTransaction(ctx, async (trx, account) => {
      await trx
        .from('people')
        .where('id', account.person_id)
        .update({ ...appearance, updated_at: new Date().toISOString() })
    })
    return { message: ctx.i18n.t('me.done') }
  }

  async destroyOtherSessions({ auth, session, i18n, response }: HttpContext) {
    const account = auth.user!
    const closed = await db.transaction(async (trx) => {
      if (
        !(await accountSessionIsActive(trx, {
          accountId: account.id,
          sessionId: session.sessionId,
        }))
      )
        return false
      await revokeOtherSessions(trx, account, session.sessionId)
      return true
    })
    if (!closed) return response.unauthorized({ message: i18n.t('auth.sign_in_failed') })
    return { message: i18n.t('me.disconnected') }
  }
}
