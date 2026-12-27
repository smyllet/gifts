import type { HttpContext } from '@adonisjs/core/http'
import { instanceBrand } from '#services/instance_brand'

const seenCookie = 'gifts-install-help'

/** How to add the application to the home screen of this phone: `null` on a computer. */
export function installHelp({ request, i18n }: HttpContext) {
  const agent = request.header('User-Agent') ?? ''
  const { brand } = instanceBrand()
  const title = i18n.t('install.title', { brand })
  // An iPad often says it is a Mac: better no help than the one of another device.
  if (/iPhone|iPad|iPod/.test(agent))
    return {
      title,
      steps: ['iphone_open', 'iphone_share', 'iphone_add'].map((key) => i18n.t(`install.${key}`)),
      note: i18n.t('install.iphone_note', { brand }),
    }
  if (/Android/.test(agent))
    return {
      title,
      steps: ['android_menu', 'android_add'].map((key) => i18n.t(`install.${key}`)),
    }
  return null
}

/** The same help, but only the first time this browser asks for it. */
export function installHelpOnce(ctx: HttpContext) {
  const help = installHelp(ctx)
  if (!help) return null
  const { request, response, session } = ctx
  const seen = request.cookie(seenCookie)
  response.cookie(seenCookie, '1', { ...session.config.cookie, maxAge: '400 days' })
  return seen ? null : help
}
