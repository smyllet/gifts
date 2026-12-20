import env from '#start/env'
import router from '@adonisjs/core/services/router'
import i18nManager from '@adonisjs/i18n/services/main'
import { controllers } from '#generated/controllers'

router.get('/health/live', [controllers.HealthChecks, 'live']).as('health_checks.live')
router
  .get('/', ({ inertia }) => {
    const i18n = i18nManager.locale()
    return inertia.render('home', {
      brand: env.get('APP_NAME', i18n.t('interface.brand')),
      brandInitial: i18n.t('interface.brand_initial'),
    })
  })
  .as('home')
