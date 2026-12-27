import { createHash } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import i18nManager from '@adonisjs/i18n/services/main'
import { instanceBrand } from '#services/instance_brand'

/** The page the browser keeps for a cut network: the same for everyone, whole in one file. */
export function offlinePage({ view }: HttpContext) {
  const i18n = i18nManager.locale()
  return view.render('offline', {
    ...instanceBrand(),
    title: i18n.t('interface.offline'),
    retry: i18n.t('interface.retry'),
  })
}

/** Only the style and the script written in the page may run, and nothing may load. */
export function offlinePolicy(html: string) {
  const digest = (tag: string) => {
    const content = html.split(`<${tag}>`)[1]!.split(`</${tag}>`)[0]!
    return `'sha256-${createHash('sha256').update(content).digest('base64')}'`
  }
  return [
    "default-src 'none'",
    `script-src ${digest('script')}`,
    `style-src ${digest('style')}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ')
}
