import { instanceBrand } from '#services/instance_brand'
import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'

router.get('/health/live', [controllers.HealthChecks, 'live']).as('health_checks.live')
router.get('/', ({ inertia }) => inertia.render('home', instanceBrand())).as('home')
