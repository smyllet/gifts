import { args, BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'

export default class DevLogin extends BaseCommand {
  static commandName = 'dev:login'
  static description = 'Ouvrir une session sur un Compte de démo'
  static options: CommandOptions = { startApp: true }

  @args.string({ required: false })
  declare name?: string

  async run() {
    if (!this.app.inDev && !this.app.inTest) {
      this.logger.error('dev:login est réservé au développement et aux tests.')
      this.exitCode = 1
      return
    }

    const { createDemoLogin } = await import('#services/demo_account')
    const { default: router } = await import('@adonisjs/core/services/router')
    router.commit()
    const { default: env } = await import('#start/env')
    const token = await createDemoLogin(this.name?.trim().normalize('NFC') ?? '')
    if (!token) {
      this.logger.error('Compte de démo introuvable. Lance pnpm dev:setup auparavant.')
      this.exitCode = 1
      return
    }

    const path = router.makeUrl('dev_login.show', { token })
    this.ui.logger.log(new URL(path, env.get('APP_URL')).href)
  }
}
