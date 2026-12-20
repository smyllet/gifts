import type { SessionStoreFactory, SessionStoreWithTaggingContract } from '@adonisjs/session/types'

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
      write(id, data) {
        return id === persistentId ? database.write(id, data) : writeGuest(id, data)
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
