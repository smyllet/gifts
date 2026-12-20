import env from '#start/env'
import i18nManager from '@adonisjs/i18n/services/main'

export function instanceBrand() {
  const brand = env.get('APP_NAME')?.trim() || i18nManager.locale().t('interface.brand')
  const initials = new Intl.Segmenter('fr').segment(brand.toLocaleUpperCase('fr'))
  return { brand, brandInitial: initials[Symbol.iterator]().next().value!.segment }
}
