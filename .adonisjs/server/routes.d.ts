import '@adonisjs/core/types/http'

type ParamValue = string | number | bigint | boolean

export type ScannedRoutes = {
  ALL: {
    'health_checks.live': { paramsTuple?: []; params?: {} }
    'manifest.show': { paramsTuple?: []; params?: {} }
    'service_worker.show': { paramsTuple?: []; params?: {} }
    'offline.show': { paramsTuple?: []; params?: {} }
    'sessions.create': { paramsTuple?: []; params?: {} }
    'sessions.options': { paramsTuple?: []; params?: {} }
    'sessions.store': { paramsTuple?: []; params?: {} }
    'invitations.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'recoveries.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'devices.create': { paramsTuple?: []; params?: {} }
    'devices.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'one_time_links.options': { paramsTuple: [ParamValue,ParamValue]; params: {'kind': ParamValue,'token': ParamValue} }
    'one_time_links.accept': { paramsTuple: [ParamValue,ParamValue]; params: {'kind': ParamValue,'token': ParamValue} }
    'shared_lists.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'shared_lists.answer': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'shared_images.show': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'token': ParamValue,'id': ParamValue,'size': ParamValue} }
    'home': { paramsTuple?: []; params?: {} }
    'my_lists.index': { paramsTuple?: []; params?: {} }
    'lists.store': { paramsTuple?: []; params?: {} }
    'lists.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'lists.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'lists.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'list_orders.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'lists.archive': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'lists.dismissReminder': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'list_copies.create': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'list_copies.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'share_links.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'share_links.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'wishes.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'surprises.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'wishes.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'wishes.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'wishes.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'wish_reservations.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'surprises.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'surprises.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'surprises.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'surprise_reservations.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'reservations.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'reservations.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'neutral_view.destroy': { paramsTuple?: []; params?: {} }
    'wishes.favorite': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'wishes.received': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'images.store': { paramsTuple?: []; params?: {} }
    'link_previews.store': { paramsTuple?: []; params?: {} }
    'images.show': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'size': ParamValue} }
    'gifts.index': { paramsTuple?: []; params?: {} }
    'gifts.show': { paramsTuple: [ParamValue]; params: {'reservationId': ParamValue} }
    'gifts.acknowledge': { paramsTuple: [ParamValue]; params: {'reservationId': ParamValue} }
    'notifications.index': { paramsTuple?: []; params?: {} }
    'notifications.readAll': { paramsTuple?: []; params?: {} }
    'notifications.open': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'push_subscriptions.store': { paramsTuple?: []; params?: {} }
    'push_subscriptions.destroy': { paramsTuple?: []; params?: {} }
    'me.show': { paramsTuple?: []; params?: {} }
    'me.update': { paramsTuple?: []; params?: {} }
    'me.managers.store': { paramsTuple?: []; params?: {} }
    'me.managers.destroy': { paramsTuple: [ParamValue]; params: {'managerId': ParamValue} }
    'me.managed.destroy': { paramsTuple: [ParamValue]; params: {'personId': ParamValue} }
    'me.devices.store': { paramsTuple?: []; params?: {} }
    'me.devices.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'me.devices.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'me.sessions.destroy': { paramsTuple?: []; params?: {} }
    'sessions.destroy': { paramsTuple?: []; params?: {} }
    'dev_login.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'admin/people.index': { paramsTuple?: []; params?: {} }
    'admin/people.store': { paramsTuple?: []; params?: {} }
    'admin/people.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/people.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/people.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/managers.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/managers.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'managerId': ParamValue} }
    'admin/person_groups.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/links.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/links.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/admins.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/groups.index': { paramsTuple?: []; params?: {} }
    'admin/groups.store': { paramsTuple?: []; params?: {} }
    'admin/groups.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/groups.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/groups.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/group_people.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/group_people.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'personId': ParamValue} }
  }
  GET: {
    'health_checks.live': { paramsTuple?: []; params?: {} }
    'manifest.show': { paramsTuple?: []; params?: {} }
    'service_worker.show': { paramsTuple?: []; params?: {} }
    'offline.show': { paramsTuple?: []; params?: {} }
    'sessions.create': { paramsTuple?: []; params?: {} }
    'invitations.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'recoveries.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'devices.create': { paramsTuple?: []; params?: {} }
    'devices.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'shared_lists.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'shared_images.show': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'token': ParamValue,'id': ParamValue,'size': ParamValue} }
    'home': { paramsTuple?: []; params?: {} }
    'my_lists.index': { paramsTuple?: []; params?: {} }
    'lists.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'list_copies.create': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'wishes.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'surprises.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'images.show': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'size': ParamValue} }
    'gifts.index': { paramsTuple?: []; params?: {} }
    'gifts.show': { paramsTuple: [ParamValue]; params: {'reservationId': ParamValue} }
    'notifications.index': { paramsTuple?: []; params?: {} }
    'me.show': { paramsTuple?: []; params?: {} }
    'dev_login.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'admin/people.index': { paramsTuple?: []; params?: {} }
    'admin/people.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/groups.index': { paramsTuple?: []; params?: {} }
    'admin/groups.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  HEAD: {
    'health_checks.live': { paramsTuple?: []; params?: {} }
    'manifest.show': { paramsTuple?: []; params?: {} }
    'service_worker.show': { paramsTuple?: []; params?: {} }
    'offline.show': { paramsTuple?: []; params?: {} }
    'sessions.create': { paramsTuple?: []; params?: {} }
    'invitations.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'recoveries.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'devices.create': { paramsTuple?: []; params?: {} }
    'devices.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'shared_lists.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'shared_images.show': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'token': ParamValue,'id': ParamValue,'size': ParamValue} }
    'home': { paramsTuple?: []; params?: {} }
    'my_lists.index': { paramsTuple?: []; params?: {} }
    'lists.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'list_copies.create': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'wishes.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'surprises.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'images.show': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'size': ParamValue} }
    'gifts.index': { paramsTuple?: []; params?: {} }
    'gifts.show': { paramsTuple: [ParamValue]; params: {'reservationId': ParamValue} }
    'notifications.index': { paramsTuple?: []; params?: {} }
    'me.show': { paramsTuple?: []; params?: {} }
    'dev_login.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'admin/people.index': { paramsTuple?: []; params?: {} }
    'admin/people.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/groups.index': { paramsTuple?: []; params?: {} }
    'admin/groups.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  POST: {
    'sessions.options': { paramsTuple?: []; params?: {} }
    'sessions.store': { paramsTuple?: []; params?: {} }
    'one_time_links.options': { paramsTuple: [ParamValue,ParamValue]; params: {'kind': ParamValue,'token': ParamValue} }
    'one_time_links.accept': { paramsTuple: [ParamValue,ParamValue]; params: {'kind': ParamValue,'token': ParamValue} }
    'shared_lists.answer': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'lists.store': { paramsTuple?: []; params?: {} }
    'list_copies.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'share_links.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'wishes.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'surprises.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'wish_reservations.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'surprise_reservations.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'images.store': { paramsTuple?: []; params?: {} }
    'link_previews.store': { paramsTuple?: []; params?: {} }
    'gifts.acknowledge': { paramsTuple: [ParamValue]; params: {'reservationId': ParamValue} }
    'notifications.readAll': { paramsTuple?: []; params?: {} }
    'notifications.open': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'push_subscriptions.store': { paramsTuple?: []; params?: {} }
    'me.managers.store': { paramsTuple?: []; params?: {} }
    'me.devices.store': { paramsTuple?: []; params?: {} }
    'sessions.destroy': { paramsTuple?: []; params?: {} }
    'admin/people.store': { paramsTuple?: []; params?: {} }
    'admin/managers.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/person_groups.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/links.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/groups.store': { paramsTuple?: []; params?: {} }
    'admin/group_people.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  PUT: {
    'lists.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'list_orders.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'lists.archive': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'lists.dismissReminder': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'wishes.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'surprises.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'reservations.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'wishes.favorite': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'wishes.received': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'me.update': { paramsTuple?: []; params?: {} }
    'me.devices.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/people.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/admins.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/groups.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  DELETE: {
    'lists.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'share_links.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'wishes.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'surprises.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'reservations.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'neutral_view.destroy': { paramsTuple?: []; params?: {} }
    'push_subscriptions.destroy': { paramsTuple?: []; params?: {} }
    'me.managers.destroy': { paramsTuple: [ParamValue]; params: {'managerId': ParamValue} }
    'me.managed.destroy': { paramsTuple: [ParamValue]; params: {'personId': ParamValue} }
    'me.devices.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'me.sessions.destroy': { paramsTuple?: []; params?: {} }
    'admin/people.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/managers.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'managerId': ParamValue} }
    'admin/links.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/groups.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin/group_people.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'personId': ParamValue} }
  }
}
declare module '@adonisjs/core/types/http' {
  export interface RoutesList extends ScannedRoutes {}
}