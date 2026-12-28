/*
|--------------------------------------------------------------------------
| HTTP server entrypoint
|--------------------------------------------------------------------------
|
| The "server.ts" file is the entrypoint for starting the AdonisJS HTTP
| server. Either you can run this file directly or use the "serve"
| command to run this file and monitor file changes
|
*/

await import('reflect-metadata')
const { Ignitor, prettyPrintError } = await import('@adonisjs/core/ignitor')

/**
 * URL to the application root. AdonisJS need it to resolve
 * paths to file and directories for scaffolding commands
 */
const APP_ROOT = new URL('../', import.meta.url)

/**
 * The importer is used to import files in context of the
 * application.
 */
const IMPORTER = (filePath: string) => {
  if (filePath.startsWith('./') || filePath.startsWith('../')) {
    return import(new URL(filePath, APP_ROOT).href)
  }
  return import(filePath)
}

new Ignitor(APP_ROOT, { importer: IMPORTER })
  .tap((app) => {
    app.booting(async () => {
      await import('#start/env')
    })
    app.starting(async () => {
      const { lockStorage } = await import('#services/storage_lock')
      const lock = lockStorage('shared')
      app.terminating(() => lock.close())
    })
    app.listen('SIGTERM', () => app.terminate())
    app.listenIf(app.managedByPm2, 'SIGINT', () => app.terminate())
  })
  .httpServer()
  .start()
  .then(async () => {
    const { runMaintenanceDaily } = await import('#services/maintenance')
    const { default: app } = await import('@adonisjs/core/services/app')
    app.terminating(runMaintenanceDaily())
    const { stopPushes } = await import('#services/push')
    app.terminating(stopPushes)
    const { default: env } = await import('#start/env')
    if (env.get('NODE_ENV') === 'production' && !env.get('TRUSTED_PROXIES')?.trim()) {
      const { default: logger } = await import('@adonisjs/core/services/logger')
      logger.warn('TRUSTED_PROXIES is empty. Rate limits use the direct peer address.')
    }
  })
  .catch((error) => {
    process.exitCode = 1
    prettyPrintError(error)
  })
