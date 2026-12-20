import db from '@adonisjs/lucid/services/db'
import type { SessionStoreFactory, SessionStoreWithTaggingContract } from '@adonisjs/session/types'

export const openingPasskey = Symbol('openingPasskey')

export const guestSessionAge = 30 * 60

export function withGuestSessions(
  persistent: SessionStoreFactory,
  guest: SessionStoreFactory
): SessionStoreFactory {
  return (ctx, config): SessionStoreWithTaggingContract => {
    const database = persistent(ctx, config) as SessionStoreWithTaggingContract
    const accountMaxAge = config.cookie.maxAge
    const cookie = guest(ctx, { ...config, cookie: { ...config.cookie, maxAge: guestSessionAge } })
    const incomingId = ctx.request.cookie(config.cookieName)
    const guestExpiryKey = 'guest.expiresAt'
    const writeGuest = (id: string, data: Awaited<ReturnType<typeof cookie.read>>) => {
      if (!data) return
      return cookie.write(id, { ...data, [guestExpiryKey]: Date.now() + guestSessionAge * 1000 })
    }
    let persistentId: string | undefined
    config.cookie.maxAge = guestSessionAge

    return {
      async read(id) {
        if (id !== incomingId) return null
        const local = await cookie.read(id)
        if (local) {
          const expiry = local[guestExpiryKey]
          if (typeof expiry === 'number' && expiry > Date.now()) return local
          return null
        }
        const stored = await database.read(id)
        if (stored) {
          persistentId = id
          config.cookie.maxAge = accountMaxAge
        }
        return stored
      },
      async write(id, data) {
        if (id !== persistentId) return writeGuest(id, data)
        await database.write(id, data)
        const credential = Reflect.get(ctx, openingPasskey)
        if (typeof credential === 'string') {
          // A recovery can finish between verification and the first session write.
          // Recheck before returning the new session cookie to the browser.
          await db
            .from('sessions')
            .where('id', id)
            .whereNotExists(
              db
                .from('passkeys')
                .where('credential_id', credential)
                .whereColumn('passkeys.account_id', 'sessions.user_id')
            )
            .delete()
        }
      },
      async touch(id) {
        if (id === persistentId) return database.touch(id)
        return writeGuest(id, await cookie.read(id))
      },
      async destroy(id) {
        if (id === incomingId) {
          await cookie.destroy(id)
          await database.destroy(id)
        }
      },
      async tag(id, account) {
        await database.tag(id, account)
        persistentId = id
        config.cookie.maxAge = accountMaxAge
      },
      untag: (id, account) => database.untag(id, account),
      tagged: (account) => database.tagged(account),
    }
  }
}
