import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'

export default class DbBackup extends BaseCommand {
  static commandName = 'db:backup'
  static description = 'Archive the database and the images in backups/, and keep the last 14'

  static options: CommandOptions = {
    startApp: true,
  }

  async run() {
    const { createBackup } = await import('#services/backup')
    try {
      const name = await createBackup((message) => this.logger.warning(message))
      this.logger.info(`Backup created: backups/${name}`)
    } catch (error) {
      this.logger.error(`Backup failed: ${error instanceof Error ? error.message : error}`)
      this.exitCode = 1
    }
  }
}
