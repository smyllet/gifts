import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'
import { deleteUnusedImages } from '#services/images'

const expiring = ['one_time_links', 'used_challenges', 'dev_login_links', 'sessions', 'sent_forms']

/** Cleans up what no one can use any more. Running it again finishes an interrupted run. */
export async function runMaintenance() {
  const now = Date.now()
  await db.transaction(async (trx) => {
    for (const table of expiring) {
      await trx.from(table).where('expires_at', '<=', now).delete()
    }
    await trx.from('rate_limits').where('expire', '<=', now).delete()
    const longAgo = new Date(now - 90 * 24 * 60 * 60 * 1000).toISOString()
    await trx.from('notifications').where('read_at', '<', longAgo).delete()
  })
  await deleteUnusedImages()
}

/** Runs it every day while the server is up, and returns what stops it. */
export function runMaintenanceDaily(run = runMaintenance) {
  const timer = setInterval(
    () => {
      run().catch((error) => logger.error({ err: error }, 'Unable to run the maintenance'))
    },
    24 * 60 * 60 * 1000
  )
  timer.unref()
  return () => clearInterval(timer)
}
