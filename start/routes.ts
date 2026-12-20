import app from '@adonisjs/core/services/app'
import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { middleware } from '#start/kernel'
import { throttleDeviceLookup, throttleLinks, throttleLogin } from '#start/limiter'

router.get('/health/live', [controllers.HealthChecks, 'live']).as('health_checks.live')
router.get('/login', [controllers.Sessions, 'create']).as('sessions.create')
router.post('/login/options', [controllers.Sessions, 'options']).as('sessions.options')
router.post('/login', [controllers.Sessions, 'store']).as('sessions.store').use(throttleLogin)
router.get('/invitation/:token', [controllers.Invitations, 'show']).as('invitations.show')
router.get('/recovery/:token', [controllers.Invitations, 'recovery']).as('recoveries.show')
router.get('/device', [controllers.Devices, 'create']).as('devices.create')
router
  .get('/device/:token', [controllers.Invitations, 'device'])
  .as('devices.show')
  .use(throttleDeviceLookup)
router
  .post('/link/:kind/:token/options', [controllers.OneTimeLinks, 'options'])
  .where('kind', /^(invitation|recovery|device)$/)
  .as('one_time_links.options')
  .use(throttleDeviceLookup)
router
  .post('/link/:kind/:token', [controllers.OneTimeLinks, 'accept'])
  .where('kind', /^(invitation|recovery|device)$/)
  .as('one_time_links.accept')
  .use(throttleLinks)

router
  .group(() => {
    router.get('/', [controllers.Home, 'show']).as('home')
    router.get('/me', [controllers.Me, 'show']).as('me.show')
    router.post('/me/devices', [controllers.MeDevices, 'store']).as('me.devices.store')
    router.put('/me/devices/:id', [controllers.MeDevices, 'update']).as('me.devices.update')
    router.delete('/me/devices/:id', [controllers.MeDevices, 'destroy']).as('me.devices.destroy')
    router
      .delete('/me/sessions', [controllers.Me, 'destroyOtherSessions'])
      .as('me.sessions.destroy')
    router.post('/logout', [controllers.Sessions, 'destroy']).as('sessions.destroy')
  })
  .use(middleware.account())

if (app.inDev || app.inTest) {
  router
    .get('/dev-login/:token', [controllers.DevLogin, 'show'])
    .as('dev_login.show')
    .use(throttleLinks)
}
