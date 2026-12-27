import app from '@adonisjs/core/services/app'
import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { middleware } from '#start/kernel'
import {
  throttleDeviceLookup,
  throttleImages,
  throttleLinkPreviews,
  throttleLinks,
  throttleLogin,
  throttlePushSubscriptions,
  throttleSharedLists,
} from '#start/limiter'

router.get('/health/live', [controllers.HealthChecks, 'live']).as('health_checks.live')
router.get('/manifest.webmanifest', [controllers.Manifest, 'show']).as('manifest.show')
router.get('/sw.js', [controllers.ServiceWorker, 'show']).as('service_worker.show')
router.get('/offline', [controllers.Offline, 'show']).as('offline.show')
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
  .get('/p/:token', [controllers.SharedLists, 'show'])
  .as('shared_lists.show')
  .use(throttleSharedLists)
router
  .post('/p/:token/answer', [controllers.SharedLists, 'answer'])
  .as('shared_lists.answer')
  .use(throttleSharedLists)
router
  .get('/p/:token/images/:id/:size', [controllers.SharedImages, 'show'])
  .as('shared_images.show')

router
  .group(() => {
    router.get('/', [controllers.Home, 'show']).as('home')
    router.get('/my-lists', [controllers.MyLists, 'index']).as('my_lists.index')
    router.post('/lists', [controllers.Lists, 'store']).as('lists.store')
    router.get('/lists/:id', [controllers.Lists, 'show']).as('lists.show')
    router.put('/lists/:id', [controllers.Lists, 'update']).as('lists.update')
    router.delete('/lists/:id', [controllers.Lists, 'destroy']).as('lists.destroy')
    router.put('/lists/:id/order', [controllers.ListOrders, 'update']).as('list_orders.update')
    router.put('/lists/:id/archive', [controllers.Lists, 'archive']).as('lists.archive')
    router
      .put('/lists/:id/reminder', [controllers.Lists, 'dismissReminder'])
      .as('lists.dismissReminder')
    router.get('/lists/:id/copy', [controllers.ListCopies, 'create']).as('list_copies.create')
    router.post('/lists/:id/copy', [controllers.ListCopies, 'store']).as('list_copies.store')
    router.post('/lists/:id/share-link', [controllers.ShareLinks, 'store']).as('share_links.store')
    router
      .delete('/lists/:id/share-link', [controllers.ShareLinks, 'destroy'])
      .as('share_links.destroy')
    router.post('/lists/:id/wishes', [controllers.Wishes, 'store']).as('wishes.store')
    router.post('/lists/:id/surprises', [controllers.Surprises, 'store']).as('surprises.store')
    router.get('/wishes/:id', [controllers.Wishes, 'show']).as('wishes.show')
    router.put('/wishes/:id', [controllers.Wishes, 'update']).as('wishes.update')
    router.delete('/wishes/:id', [controllers.Wishes, 'destroy']).as('wishes.destroy')
    router
      .post('/wishes/:id/reservation', [controllers.WishReservations, 'store'])
      .as('wish_reservations.store')
    router.get('/surprises/:id', [controllers.Surprises, 'show']).as('surprises.show')
    router.put('/surprises/:id', [controllers.Surprises, 'update']).as('surprises.update')
    router.delete('/surprises/:id', [controllers.Surprises, 'destroy']).as('surprises.destroy')
    router
      .post('/surprises/:id/reservation', [controllers.SurpriseReservations, 'store'])
      .as('surprise_reservations.store')
    router.put('/reservations/:id', [controllers.Reservations, 'update']).as('reservations.update')
    router
      .delete('/reservations/:id', [controllers.Reservations, 'destroy'])
      .as('reservations.destroy')
    router.delete('/neutral-view', [controllers.NeutralView, 'destroy']).as('neutral_view.destroy')
    router.put('/wishes/:id/favorite', [controllers.Wishes, 'favorite']).as('wishes.favorite')
    router.put('/wishes/:id/received', [controllers.Wishes, 'received']).as('wishes.received')
    router.post('/images', [controllers.Images, 'store']).as('images.store').use(throttleImages)
    router
      .post('/link-preview', [controllers.LinkPreviews, 'store'])
      .as('link_previews.store')
      .use([middleware.ordinaryView(), throttleLinkPreviews])
    router.get('/images/:id/:size', [controllers.Images, 'show']).as('images.show')
    router.get('/gifts', [controllers.Gifts, 'index']).as('gifts.index')
    router.get('/gifts/:reservationId', [controllers.Gifts, 'show']).as('gifts.show')
    router
      .post('/gifts/:reservationId/acknowledge', [controllers.Gifts, 'acknowledge'])
      .as('gifts.acknowledge')
    router.get('/notifications', [controllers.Notifications, 'index']).as('notifications.index')
    router
      .post('/notifications/read', [controllers.Notifications, 'readAll'])
      .as('notifications.readAll')
      .use(middleware.ordinaryView())
    router
      .post('/notifications/:id/open', [controllers.Notifications, 'open'])
      .as('notifications.open')
      .use(middleware.ordinaryView())
    router
      .post('/push-subscriptions', [controllers.PushSubscriptions, 'store'])
      .as('push_subscriptions.store')
      .use([middleware.ordinaryView(), throttlePushSubscriptions])
    router
      .delete('/push-subscriptions', [controllers.PushSubscriptions, 'destroy'])
      .as('push_subscriptions.destroy')
      .use(middleware.ordinaryView())
    router.get('/me', [controllers.Me, 'show']).as('me.show')
    router.put('/me', [controllers.Me, 'update']).as('me.update')
    router.post('/me/managers', [controllers.Managers, 'store']).as('me.managers.store')
    router
      .delete('/me/managers/:managerId', [controllers.Managers, 'destroy'])
      .as('me.managers.destroy')
    router
      .delete('/me/managed/:personId', [controllers.Managers, 'resign'])
      .as('me.managed.destroy')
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

router
  .group(() => {
    router.get('/people', [controllers.admin.People, 'index']).as('admin/people.index')
    router.post('/people', [controllers.admin.People, 'store']).as('admin/people.store')
    router.get('/people/:id', [controllers.admin.People, 'show']).as('admin/people.show')
    router.put('/people/:id', [controllers.admin.People, 'update']).as('admin/people.update')
    router.delete('/people/:id', [controllers.admin.People, 'destroy']).as('admin/people.destroy')
    router
      .post('/people/:id/managers', [controllers.Managers, 'adminStore'])
      .as('admin/managers.store')
    router
      .delete('/people/:id/managers/:managerId', [controllers.Managers, 'adminDestroy'])
      .as('admin/managers.destroy')
    router
      .post('/people/:id/groups', [controllers.admin.GroupPeople, 'storeForPerson'])
      .as('admin/person_groups.store')
    router.post('/people/:id/link', [controllers.admin.Links, 'store']).as('admin/links.store')
    router
      .delete('/people/:id/link', [controllers.admin.Links, 'destroy'])
      .as('admin/links.destroy')
    router.put('/people/:id/admin', [controllers.admin.Admins, 'update']).as('admin/admins.update')
    router.get('/groups', [controllers.admin.Groups, 'index']).as('admin/groups.index')
    router.post('/groups', [controllers.admin.Groups, 'store']).as('admin/groups.store')
    router.get('/groups/:id', [controllers.admin.Groups, 'show']).as('admin/groups.show')
    router.put('/groups/:id', [controllers.admin.Groups, 'update']).as('admin/groups.update')
    router.delete('/groups/:id', [controllers.admin.Groups, 'destroy']).as('admin/groups.destroy')
    router
      .post('/groups/:id/people', [controllers.admin.GroupPeople, 'store'])
      .as('admin/group_people.store')
    router
      .delete('/groups/:id/people/:personId', [controllers.admin.GroupPeople, 'destroy'])
      .as('admin/group_people.destroy')
  })
  .prefix('/admin')
  .use([middleware.account(), middleware.admin()])
