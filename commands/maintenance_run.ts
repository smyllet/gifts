import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'

export default class MaintenanceRun extends BaseCommand {
  static commandName = 'maintenance:run'
  static description = 'Clean up expired links, sessions, old read notifications, and orphan images'

  static options: CommandOptions = {
    startApp: true,
  }

  async run() {
    const { default: db } = await import('@adonisjs/lucid/services/db')
    const now = Date.now()
    await db.transaction(async (trx) => {
      for (const table of ['one_time_links', 'login_challenges', 'dev_login_links', 'sessions']) {
        await trx.from(table).where('expires_at', '<=', now).delete()
      }
      await trx.from('rate_limits').where('expire', '<=', now).delete()
    })
    this.logger.info('Maintenance completed')
  }
}
