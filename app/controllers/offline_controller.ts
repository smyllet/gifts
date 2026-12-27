import type { HttpContext } from '@adonisjs/core/http'
import { offlinePage, offlinePolicy } from '#services/offline_page'

export default class OfflineController {
  async show(ctx: HttpContext) {
    const html = await offlinePage(ctx)
    ctx.response.header('Content-Security-Policy', offlinePolicy(html))
    return ctx.response.send(html)
  }
}
