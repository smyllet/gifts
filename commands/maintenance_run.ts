import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'

export default class MaintenanceRun extends BaseCommand {
  static commandName = 'maintenance:run'
  static description = 'Clean up expired links, sessions, old read notifications, and orphan images'

  static options: CommandOptions = {
    startApp: true,
  }

  async run() {
    // Each lot adds cleanup for its own tables here.
    this.logger.info('Maintenance completed')
  }
}
