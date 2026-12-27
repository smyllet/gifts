import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import { instanceBrand } from '#services/instance_brand'
import { normalizeDeviceCode } from '#services/one_time_link_service'

export default class DevicesController {
  create({ request, response, inertia, i18n }: HttpContext) {
    const input = request.input('code')
    if (typeof input === 'string') {
      const code = normalizeDeviceCode(input)
      const token = /^[A-HJ-KM-NP-Z2-9]{10}$/.test(code) ? code : '-'
      return response.redirect().withQs(false).toRoute('devices.show', { token })
    }

    return inertia.render('auth/device_code', {
      ...instanceBrand(),
      title: i18n.t('auth.device_code_title'),
      instructions: i18n.t('auth.device_code_help'),
      codeLabel: i18n.t('auth.device_code_label'),
      submitLabel: i18n.t('auth.continue'),
      failure: i18n.t('interface.internal_error'),
      action: router.urlBuilder.urlFor('devices.create'),
    })
  }
}
