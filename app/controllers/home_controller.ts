import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import db from '@adonisjs/lucid/services/db'
import { adminNavigation } from '#services/admin_page'
import { instanceBrand } from '#services/instance_brand'

export default class HomeController {
  async show(ctx: HttpContext) {
    const { auth, inertia, i18n } = ctx
    const account = auth.user!
    const person = await db
      .from('people')
      .where('id', account.personId)
      .select('name', 'color', 'shape')
      .firstOrFail()
    return inertia.render('home', {
      ...instanceBrand(),
      person,
      greeting: i18n.t('auth.greeting', { name: person.name }),
      intro: i18n.t('auth.home_intro'),
      ...(account.isAdmin ? { adminNavigation: adminNavigation(ctx) } : {}),
      homeLabel: i18n.t('auth.home'),
      meUrl: router.urlBuilder.urlFor('me.show'),
      meLabel: i18n.t('auth.me'),
      homeUrl: router.urlBuilder.urlFor('home'),
      navigationLabel: i18n.t('auth.navigation'),
      skipLabel: i18n.t('auth.skip'),
    })
  }
}
