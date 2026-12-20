import app from '@adonisjs/core/services/app'
import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { middleware } from '#start/kernel'
import { throttleLinks, throttleLogin } from '#start/limiter'

router.get('/health/live', [controllers.HealthChecks, 'live']).as('health_checks.live')
router.get('/login', [controllers.Sessions, 'create']).as('sessions.create')
router
  .post('/login/options', [controllers.Sessions, 'options'])
  .as('sessions.options')
  .use(throttleLogin)
router.post('/login', [controllers.Sessions, 'store']).as('sessions.store').use(throttleLogin)
router
  .get('/invitation/:token', [controllers.Invitations, 'show'])
  .as('invitations.show')
  .use(throttleLinks)
router
  .post('/link/:kind/:token/options', [controllers.OneTimeLinks, 'options'])
  .where('kind', /^invitation$/)
  .as('one_time_links.options')
  .use(throttleLinks)
router
  .post('/link/:kind/:token', [controllers.OneTimeLinks, 'accept'])
  .where('kind', /^invitation$/)
  .as('one_time_links.accept')
  .use(throttleLinks)

router
  .group(() => {
    router.get('/', [controllers.Home, 'show']).as('home')
    router.post('/logout', [controllers.Sessions, 'destroy']).as('sessions.destroy')
  })
  .use(middleware.account())

if (app.inDev || app.inTest) {
  router
    .get('/dev-login/:token', [controllers.DevLogin, 'show'])
    .as('dev_login.show')
    .use(throttleLinks)
}
