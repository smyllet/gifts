import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import vite from '@adonisjs/vite/services/main'

export default class ErrorFixturesMiddleware {
  async handle({ request }: HttpContext, next: NextFn) {
    if (request.url() === '/test/status-error') {
      throw Object.assign(new Error('INTERNAL_TEST_DETAIL'), {
        status: Number(request.input('status')),
      })
    }
    if (request.url() === '/test/internal-error') throw new Error('INTERNAL_TEST_DETAIL')
    if (request.url() === '/test/ssr-error') {
      const { default: render } = await vite.loadServerModule<{
        default: (page: { component: string; props: object }) => Promise<unknown>
      }>('inertia/ssr.ts')
      await render({ component: 'INTERNAL_TEST_DETAIL', props: {} })
    }
    return next()
  }
}
