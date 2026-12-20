import limiter from '@adonisjs/limiter/services/main'

export const throttleLogin = limiter.define('login', () =>
  limiter.allowRequests(20).every('10 minutes')
)
export const throttleLinks = limiter.define('links', () =>
  limiter.allowRequests(20).every('10 minutes')
)
