import { args, BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'

export default class DbRestore extends BaseCommand {
  static commandName = 'db:restore'
  static description = 'Replace the data with that of an archive of backups/, application stopped'
  static options: CommandOptions = { startApp: true }

  @args.string()
  declare archive: string

  async run() {
    const { restoreBackup } = await import('#services/restore')
    try {
      const aside = await restoreBackup(this.archive)
      this.logger.info(`Restored. Previous data: storage/${aside}`)
    } catch (error) {
      this.logger.error(`Nothing restored: ${error instanceof Error ? error.message : error}`)
      this.exitCode = 1
    }
  }
}
