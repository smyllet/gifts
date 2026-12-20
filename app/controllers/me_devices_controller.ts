import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import db from '@adonisjs/lucid/services/db'
import QRCode from 'qrcode'
import env from '#start/env'
import { accountSessionIsActive } from '#services/account_session'
import { createLink } from '#services/one_time_link_service'
import { revokeOtherSessions } from '#services/revoke_sessions'
import { renameDeviceValidator } from '#validators/device'

export default class MeDevicesController {
  async store({ auth, session, response, i18n }: HttpContext) {
    const account = auth.user!
    const code = await db.transaction(async (trx) => {
      if (
        !(await accountSessionIsActive(trx, {
          accountId: account.id,
          sessionId: session.sessionId,
        }))
      )
        return null
      return createLink(trx, 'device', account.personId, false, account.personId)
    })
    if (!code) return response.unauthorized({ message: i18n.t('auth.sign_in_failed') })

    const url = router.urlBuilder
    const address = new URL(url.urlFor('devices.create'), env.get('APP_URL')).href
    const direct = new URL(url.urlFor('devices.show', { token: code }), address).href
    const { modules } = QRCode.create(direct)
    const margin = 4
    const path: string[] = []
    for (let row = 0; row < modules.size; row++) {
      for (let column = 0; column < modules.size; column++) {
        if (modules.get(row, column)) path.push(`M${column + margin} ${row + margin}h1v1h-1z`)
      }
    }
    return { address, code, qr: { size: modules.size + 2 * margin, path: path.join('') } }
  }

  async update({ auth, params, request, response, i18n, session }: HttpContext) {
    const target = { id: params.id, account_id: auth.user!.id }
    const owned = await db.from('passkeys').where(target).select('id').first()
    if (!owned) return response.notFound({ message: i18n.t('interface.not_found') })
    const { name } = await renameDeviceValidator.validate(request.body(), {
      messagesProvider: i18n.createMessagesProvider('validation'),
    })
    const updated = await db.transaction(async (trx) => {
      if (
        !(await accountSessionIsActive(trx, {
          accountId: target.account_id,
          sessionId: session.sessionId,
        }))
      )
        return null
      return trx.from('passkeys').where(target).update({
        label: name,
        updated_at: new Date().toISOString(),
      })
    })
    if (updated === null) return response.unauthorized({ message: i18n.t('auth.sign_in_failed') })
    if (!updated) return response.notFound({ message: i18n.t('interface.not_found') })
    return { message: i18n.t('me.renamed') }
  }

  async destroy({ auth, params, session, response, i18n }: HttpContext) {
    const account = auth.user!
    const accountId = account.id
    const target = { id: params.id, account_id: accountId }
    const result = await db.transaction(async (trx) => {
      if (!(await accountSessionIsActive(trx, { accountId, sessionId: session.sessionId })))
        return 'revoked'
      // The write and the existence check run on the same connection. The count
      // is part of the DELETE, so simultaneous removals cannot remove both keys.
      const removed = await trx
        .from('passkeys')
        .where(target)
        .whereExists(
          trx
            .from('passkeys as other')
            .where('other.account_id', accountId)
            .whereNot('other.id', params.id)
        )
        .delete()
      if (!removed) {
        const owned = await trx.from('passkeys').where(target).select('id').first()
        return owned ? 'last' : 'missing'
      }
      await revokeOtherSessions(trx, account, session.sessionId)
      return 'removed'
    })
    if (result === 'revoked')
      return response.unauthorized({ message: i18n.t('auth.sign_in_failed') })
    if (result === 'missing') return response.notFound({ message: i18n.t('interface.not_found') })
    if (result === 'last') return response.status(409).send({ message: i18n.t('me.last_device') })
    return { message: i18n.t('me.removed') }
  }
}
