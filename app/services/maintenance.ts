import db from '@adonisjs/lucid/services/db'

/** Cleans up what no one can use any more. Running it again finishes an interrupted run. */
export async function runMaintenance() {
  const now = Date.now()
  await db.transaction(async (trx) => {
    for (const table of ['one_time_links', 'used_challenges', 'dev_login_links', 'sessions']) {
      await trx.from(table).where('expires_at', '<=', now).delete()
    }
    await trx.from('rate_limits').where('expire', '<=', now).delete()
  })
}

export function runMaintenanceDaily(_run = runMaintenance) {
  return () => {}
}
