import { createHash } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import { pushMessage } from '#services/push'
import { offlinePage } from '#services/offline_page'

export default class ServiceWorkerController {
  /** Its cache follows the built files, by the version Inertia uses, and the offline page. */
  async show(ctx: HttpContext) {
    const { inertia, response, view } = ctx
    const page = createHash('sha256')
      .update(await offlinePage(ctx))
      .digest('hex')
      .slice(0, 16)
    const script = await view.render('service_worker', {
      cacheName: `gifts-${inertia.getVersion()}-${page}`,
      push: pushMessage(),
    })
    response.header('Content-Type', 'text/javascript; charset=utf-8')
    response.header('Cache-Control', 'no-cache')
    return response.send(script)
  }
}
