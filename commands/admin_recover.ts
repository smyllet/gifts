import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'

function terminalLabel(text: string) {
  return text.replace(/[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/gu, '�')
}

export default class AdminRecover extends BaseCommand {
  static commandName = 'admin:recover'
  static description = 'Créer un lien de récupération pour un Compte Admin'
  static options: CommandOptions = { startApp: true }

  @flags.string()
  declare person?: string

  async run() {
    const { default: db } = await import('@adonisjs/lucid/services/db')
    const { createLink } = await import('#services/one_time_link_service')
    const { default: env } = await import('#start/env')
    const { default: router } = await import('@adonisjs/core/services/router')
    let person = this.person
    const admins = await db
      .from('accounts')
      .join('people', 'people.id', 'accounts.person_id')
      .where('accounts.is_admin', true)
      .select('people.id', 'people.name')
      .orderBy('people.name')
    if (person === undefined && admins.length) {
      person = await this.prompt.choice(
        'Choisis le Compte Admin à récupérer.',
        admins.map(({ id, name }) => ({
          name: id,
          message: `${terminalLabel(name)} (${terminalLabel(id)})`,
        }))
      )
    }
    if (!admins.some(({ id }) => id === person)) {
      this.logger.error('Cette Personne n’a pas de Compte Admin.')
      this.exitCode = 1
      return
    }

    router.commit()
    const token = await db.transaction((trx) => createLink(trx, 'recovery', person!))
    const path = router.urlBuilder.urlFor('recoveries.show', { token })
    this.ui.logger.log(new URL(path, env.get('APP_URL')).href)
  }
}
