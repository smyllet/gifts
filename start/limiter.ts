import limiter from '@adonisjs/limiter/services/main'

export const throttleLogin = limiter.define('login', () =>
  limiter.allowRequests(20).every('10 minutes')
)
export const throttleLinks = limiter.define('links', () =>
  limiter.allowRequests(20).every('10 minutes')
)

// A short code can be checked by opening the page or asking for options.
export const throttleDeviceLookup = limiter.define('device-lookup', (ctx) => {
  return ctx.params.kind && ctx.params.kind !== 'device'
    ? limiter.noLimit()
    : limiter.allowRequests(20).every('10 minutes')
})

// A page and an answer count together, the pictures do not: the limit only knows the address.
export const throttleSharedLists = limiter.define('shared-lists', () =>
  limiter.allowRequests(60).every('1 minute')
)

// Each picture is decoded and kept for a day at least, attached or not.
export const throttleImages = limiter.define('images', ({ auth }) =>
  limiter.allowRequests(60).every('10 minutes').usingKey(auth.user!.id)
)

// Each one makes the server visit a site. A refused link counts too.
export const throttleLinkPreviews = limiter.define('link-previews', ({ auth }) =>
  limiter
    .allowRequests(30)
    .every('1 hour')
    .usingKey(auth.user!.id)
    .limitExceeded((error) => error.t('wishes.fill_limit'))
)

// Each one looks up a name chosen by a browser.
export const throttlePushSubscriptions = limiter.define('push-subscriptions', ({ auth }) =>
  limiter.allowRequests(30).every('1 hour').usingKey(auth.user!.id)
)
