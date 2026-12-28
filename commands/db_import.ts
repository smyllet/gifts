import { args, BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'

export default class DbImport extends BaseCommand {
  static commandName = 'db:import'
  static description = 'Add to backups/ the archive read from the standard input'
  static options: CommandOptions = { startApp: true }

  @args.string()
  declare archive: string

  async run() {
    const { importBackup } = await import('#services/restore')
    try {
      await importBackup(this.archive, process.stdin)
      this.logger.info(`Imported: backups/${this.archive}`)
    } catch (error) {
      this.logger.error(`Nothing imported: ${error instanceof Error ? error.message : error}`)
      this.exitCode = 1
    }
  }
}
