import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import db from '@adonisjs/lucid/services/db'
import { instanceBrand } from '#services/instance_brand'

export default class HomeController {
  async show({ auth, inertia, i18n }: HttpContext) {
    const person = await db
      .from('people')
      .where('id', auth.user!.personId)
      .select('name')
      .firstOrFail()
    return inertia.render('home', {
      ...instanceBrand(),
      greeting: i18n.t('auth.greeting', { name: person.name }),
      logoutLabel: i18n.t('auth.sign_out'),
      homeLabel: i18n.t('auth.home'),
      meUrl: router.urlBuilder.urlFor('me.show'),
      meLabel: i18n.t('auth.me'),
      homeUrl: router.urlBuilder.urlFor('home'),
      navigationLabel: i18n.t('auth.navigation'),
      skipLabel: i18n.t('auth.skip'),
    })
  }
}
