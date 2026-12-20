import { randomUUIDv7 } from 'node:crypto'
import { args, BaseCommand } from '@adonisjs/core/ace'
import { nameIssue, normalizeName } from '#validators/name'
import type { CommandOptions } from '@adonisjs/core/types/ace'

export default class AdminInvite extends BaseCommand {
  static commandName = 'admin:invite'
  static description = 'Créer une Invitation pour un Compte Admin'
  static options: CommandOptions = { startApp: true }

  @args.string({ required: false })
  declare name?: string

  async run() {
    if (!this.name || nameIssue(this.name)) {
      this.logger.error('Indique un nom de 1 à 60 caractères.')
      this.exitCode = 1
      return
    }

    const name = normalizeName(this.name)
    const { default: db } = await import('@adonisjs/lucid/services/db')
    const { assignAvatar } = await import('#services/person_appearance')
    const { createInvitation } = await import('#services/one_time_link_service')
    const { default: env } = await import('#start/env')
    const { default: router } = await import('@adonisjs/core/services/router')
    router.commit()
    const token = await db.transaction(async (trx) => {
      const id = randomUUIDv7()
      await trx.rawQuery('UPDATE people SET id = id WHERE 0')
      await trx.table('people').insert({ id, name, ...(await assignAvatar(trx)) })
      return createInvitation(trx, id, true)
    })
    const path = router.urlBuilder.urlFor('invitations.show', { token })
    this.ui.logger.log(new URL(path, env.get('APP_URL')).href)
  }
}
