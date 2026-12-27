import { ApiClient } from '@japa/api-client'
import type { PluginFn } from '@japa/runner/types'
import { CookieClient } from '@adonisjs/core/http'
import { Encryption } from '@adonisjs/core/encryption'
import app from '@adonisjs/core/services/app'
import { accountMarkerCookie } from '#services/account_marker'
import { neutralViewCookie } from '#services/neutral_view'

const bare = [accountMarkerCookie, neutralViewCookie, 'gifts-shared-']
const isBare = (name: string) => bare.some((start) => name.startsWith(start))

/**
 * The marker, the copy of the neutral view and what a sharing link keeps are sent bare. Tests hand all
 * of their cookies back signed or encrypted: these leave as a browser would send them. Runs after
 * `pluginAdonisJS`.
 */
export function markerCookiePlugin(): PluginFn {
  return async () => {
    const cookies = new CookieClient(await app.container.make(Encryption))
    ApiClient.cookiesSerializer({
      prepare: (name, value) =>
        isBare(name)
          ? (cookies.unsign(name, value) ?? cookies.decrypt(name, value) ?? value)
          : value,
      process: (name, value) => (!value || isBare(name) ? value : cookies.parse(name, value)),
    })
  }
}
