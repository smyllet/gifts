import { ApiClient } from '@japa/api-client'
import type { PluginFn } from '@japa/runner/types'
import { CookieClient } from '@adonisjs/core/http'
import { Encryption } from '@adonisjs/core/encryption'
import app from '@adonisjs/core/services/app'
import { accountMarkerCookie } from '#services/account_marker'

/**
 * The marker is the one cookie sent bare, since scripts read it. Tests hand all of theirs back
 * signed or encrypted: this one leaves as a browser would send it. Runs after `pluginAdonisJS`.
 */
export function markerCookiePlugin(): PluginFn {
  return async () => {
    const cookies = new CookieClient(await app.container.make(Encryption))
    ApiClient.cookiesSerializer({
      prepare: (name, value) =>
        name === accountMarkerCookie
          ? (cookies.unsign(name, value) ?? cookies.decrypt(name, value) ?? value)
          : value,
      process: (name, value) =>
        !value || name === accountMarkerCookie ? value : cookies.parse(name, value),
    })
  }
}
