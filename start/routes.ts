import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'
import { controllers } from '#generated/controllers'

router.get('/health/live', [controllers.HealthChecks, 'live']).as('health_checks.live')

router
  .group(() => {
    router.on('/').renderInertia('home', {}).as('home')
  })
  .use([middleware.session(), middleware.shield()])
