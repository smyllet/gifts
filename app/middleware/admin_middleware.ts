import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { Exception } from '@adonisjs/core/exceptions'

export default class AdminMiddleware {
  async handle({ auth, i18n }: HttpContext, next: NextFn) {
    if (!auth.user?.isAdmin) throw new Exception(i18n.t('admin.forbidden'), { status: 403 })
    return next()
  }
}
