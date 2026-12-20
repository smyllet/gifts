import type { HttpContext } from '@adonisjs/core/http'

export default class HealthChecksController {
  live({ response }: HttpContext) {
    return response.ok({ status: 'ok' })
  }
}
