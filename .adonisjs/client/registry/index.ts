/* eslint-disable prettier/prettier */
import type { AdonisEndpoint } from '@tuyau/core/types'
import type { Registry } from './schema.d.ts'
import type { ApiDefinition } from './tree.d.ts'

export type { Route, Path } from './schema.d.ts'

const placeholder: any = {}

const routes = {
  'health_checks.live': {
    methods: ["GET","HEAD"],
    pattern: '/health/live',
    tokens: [[0,"health"],[0,"live"]],
    types: placeholder as Registry['health_checks.live']['types'],
  },
  'manifest.show': {
    methods: ["GET","HEAD"],
    pattern: '/manifest.webmanifest',
    tokens: [[0,"manifest.webmanifest"]],
    types: placeholder as Registry['manifest.show']['types'],
  },
  'service_worker.show': {
    methods: ["GET","HEAD"],
    pattern: '/sw.js',
    tokens: [[0,"sw.js"]],
    types: placeholder as Registry['service_worker.show']['types'],
  },
  'offline.show': {
    methods: ["GET","HEAD"],
    pattern: '/offline',
    tokens: [[0,"offline"]],
    types: placeholder as Registry['offline.show']['types'],
  },
  'sessions.create': {
    methods: ["GET","HEAD"],
    pattern: '/login',
    tokens: [[0,"login"]],
    types: placeholder as Registry['sessions.create']['types'],
  },
  'sessions.options': {
    methods: ["POST"],
    pattern: '/login/options',
    tokens: [[0,"login"],[0,"options"]],
    types: placeholder as Registry['sessions.options']['types'],
  },
  'sessions.store': {
    methods: ["POST"],
    pattern: '/login',
    tokens: [[0,"login"]],
    types: placeholder as Registry['sessions.store']['types'],
  },
  'invitations.show': {
    methods: ["GET","HEAD"],
    pattern: '/invitation/:token',
    tokens: [[0,"invitation"],[1,"token"]],
    types: placeholder as Registry['invitations.show']['types'],
  },
  'recoveries.show': {
    methods: ["GET","HEAD"],
    pattern: '/recovery/:token',
    tokens: [[0,"recovery"],[1,"token"]],
    types: placeholder as Registry['recoveries.show']['types'],
  },
  'devices.create': {
    methods: ["GET","HEAD"],
    pattern: '/device',
    tokens: [[0,"device"]],
    types: placeholder as Registry['devices.create']['types'],
  },
  'devices.show': {
    methods: ["GET","HEAD"],
    pattern: '/device/:token',
    tokens: [[0,"device"],[1,"token"]],
    types: placeholder as Registry['devices.show']['types'],
  },
  'one_time_links.options': {
    methods: ["POST"],
    pattern: '/link/:kind/:token/options',
    tokens: [[0,"link"],[1,"kind"],[1,"token"],[0,"options"]],
    types: placeholder as Registry['one_time_links.options']['types'],
  },
  'one_time_links.accept': {
    methods: ["POST"],
    pattern: '/link/:kind/:token',
    tokens: [[0,"link"],[1,"kind"],[1,"token"]],
    types: placeholder as Registry['one_time_links.accept']['types'],
  },
  'shared_lists.show': {
    methods: ["GET","HEAD"],
    pattern: '/p/:token',
    tokens: [[0,"p"],[1,"token"]],
    types: placeholder as Registry['shared_lists.show']['types'],
  },
  'shared_lists.answer': {
    methods: ["POST"],
    pattern: '/p/:token/answer',
    tokens: [[0,"p"],[1,"token"],[0,"answer"]],
    types: placeholder as Registry['shared_lists.answer']['types'],
  },
  'shared_images.show': {
    methods: ["GET","HEAD"],
    pattern: '/p/:token/images/:id/:size',
    tokens: [[0,"p"],[1,"token"],[0,"images"],[1,"id"],[1,"size"]],
    types: placeholder as Registry['shared_images.show']['types'],
  },
  'home': {
    methods: ["GET","HEAD"],
    pattern: '/',
    tokens: [[0,"/"]],
    types: placeholder as Registry['home']['types'],
  },
  'my_lists.index': {
    methods: ["GET","HEAD"],
    pattern: '/my-lists',
    tokens: [[0,"my-lists"]],
    types: placeholder as Registry['my_lists.index']['types'],
  },
  'lists.store': {
    methods: ["POST"],
    pattern: '/lists',
    tokens: [[0,"lists"]],
    types: placeholder as Registry['lists.store']['types'],
  },
  'lists.show': {
    methods: ["GET","HEAD"],
    pattern: '/lists/:id',
    tokens: [[0,"lists"],[1,"id"]],
    types: placeholder as Registry['lists.show']['types'],
  },
  'lists.update': {
    methods: ["PUT"],
    pattern: '/lists/:id',
    tokens: [[0,"lists"],[1,"id"]],
    types: placeholder as Registry['lists.update']['types'],
  },
  'lists.destroy': {
    methods: ["DELETE"],
    pattern: '/lists/:id',
    tokens: [[0,"lists"],[1,"id"]],
    types: placeholder as Registry['lists.destroy']['types'],
  },
  'list_orders.update': {
    methods: ["PUT"],
    pattern: '/lists/:id/order',
    tokens: [[0,"lists"],[1,"id"],[0,"order"]],
    types: placeholder as Registry['list_orders.update']['types'],
  },
  'lists.archive': {
    methods: ["PUT"],
    pattern: '/lists/:id/archive',
    tokens: [[0,"lists"],[1,"id"],[0,"archive"]],
    types: placeholder as Registry['lists.archive']['types'],
  },
  'lists.dismissReminder': {
    methods: ["PUT"],
    pattern: '/lists/:id/reminder',
    tokens: [[0,"lists"],[1,"id"],[0,"reminder"]],
    types: placeholder as Registry['lists.dismissReminder']['types'],
  },
  'list_copies.create': {
    methods: ["GET","HEAD"],
    pattern: '/lists/:id/copy',
    tokens: [[0,"lists"],[1,"id"],[0,"copy"]],
    types: placeholder as Registry['list_copies.create']['types'],
  },
  'list_copies.store': {
    methods: ["POST"],
    pattern: '/lists/:id/copy',
    tokens: [[0,"lists"],[1,"id"],[0,"copy"]],
    types: placeholder as Registry['list_copies.store']['types'],
  },
  'share_links.store': {
    methods: ["POST"],
    pattern: '/lists/:id/share-link',
    tokens: [[0,"lists"],[1,"id"],[0,"share-link"]],
    types: placeholder as Registry['share_links.store']['types'],
  },
  'share_links.destroy': {
    methods: ["DELETE"],
    pattern: '/lists/:id/share-link',
    tokens: [[0,"lists"],[1,"id"],[0,"share-link"]],
    types: placeholder as Registry['share_links.destroy']['types'],
  },
  'wishes.store': {
    methods: ["POST"],
    pattern: '/lists/:id/wishes',
    tokens: [[0,"lists"],[1,"id"],[0,"wishes"]],
    types: placeholder as Registry['wishes.store']['types'],
  },
  'surprises.store': {
    methods: ["POST"],
    pattern: '/lists/:id/surprises',
    tokens: [[0,"lists"],[1,"id"],[0,"surprises"]],
    types: placeholder as Registry['surprises.store']['types'],
  },
  'wishes.show': {
    methods: ["GET","HEAD"],
    pattern: '/wishes/:id',
    tokens: [[0,"wishes"],[1,"id"]],
    types: placeholder as Registry['wishes.show']['types'],
  },
  'wishes.update': {
    methods: ["PUT"],
    pattern: '/wishes/:id',
    tokens: [[0,"wishes"],[1,"id"]],
    types: placeholder as Registry['wishes.update']['types'],
  },
  'wishes.destroy': {
    methods: ["DELETE"],
    pattern: '/wishes/:id',
    tokens: [[0,"wishes"],[1,"id"]],
    types: placeholder as Registry['wishes.destroy']['types'],
  },
  'wish_reservations.store': {
    methods: ["POST"],
    pattern: '/wishes/:id/reservation',
    tokens: [[0,"wishes"],[1,"id"],[0,"reservation"]],
    types: placeholder as Registry['wish_reservations.store']['types'],
  },
  'surprises.show': {
    methods: ["GET","HEAD"],
    pattern: '/surprises/:id',
    tokens: [[0,"surprises"],[1,"id"]],
    types: placeholder as Registry['surprises.show']['types'],
  },
  'surprises.update': {
    methods: ["PUT"],
    pattern: '/surprises/:id',
    tokens: [[0,"surprises"],[1,"id"]],
    types: placeholder as Registry['surprises.update']['types'],
  },
  'surprises.destroy': {
    methods: ["DELETE"],
    pattern: '/surprises/:id',
    tokens: [[0,"surprises"],[1,"id"]],
    types: placeholder as Registry['surprises.destroy']['types'],
  },
  'surprise_reservations.store': {
    methods: ["POST"],
    pattern: '/surprises/:id/reservation',
    tokens: [[0,"surprises"],[1,"id"],[0,"reservation"]],
    types: placeholder as Registry['surprise_reservations.store']['types'],
  },
  'reservations.update': {
    methods: ["PUT"],
    pattern: '/reservations/:id',
    tokens: [[0,"reservations"],[1,"id"]],
    types: placeholder as Registry['reservations.update']['types'],
  },
  'reservations.destroy': {
    methods: ["DELETE"],
    pattern: '/reservations/:id',
    tokens: [[0,"reservations"],[1,"id"]],
    types: placeholder as Registry['reservations.destroy']['types'],
  },
  'neutral_view.destroy': {
    methods: ["DELETE"],
    pattern: '/neutral-view',
    tokens: [[0,"neutral-view"]],
    types: placeholder as Registry['neutral_view.destroy']['types'],
  },
  'wishes.favorite': {
    methods: ["PUT"],
    pattern: '/wishes/:id/favorite',
    tokens: [[0,"wishes"],[1,"id"],[0,"favorite"]],
    types: placeholder as Registry['wishes.favorite']['types'],
  },
  'wishes.received': {
    methods: ["PUT"],
    pattern: '/wishes/:id/received',
    tokens: [[0,"wishes"],[1,"id"],[0,"received"]],
    types: placeholder as Registry['wishes.received']['types'],
  },
  'images.store': {
    methods: ["POST"],
    pattern: '/images',
    tokens: [[0,"images"]],
    types: placeholder as Registry['images.store']['types'],
  },
  'link_previews.store': {
    methods: ["POST"],
    pattern: '/link-preview',
    tokens: [[0,"link-preview"]],
    types: placeholder as Registry['link_previews.store']['types'],
  },
  'images.show': {
    methods: ["GET","HEAD"],
    pattern: '/images/:id/:size',
    tokens: [[0,"images"],[1,"id"],[1,"size"]],
    types: placeholder as Registry['images.show']['types'],
  },
  'gifts.index': {
    methods: ["GET","HEAD"],
    pattern: '/gifts',
    tokens: [[0,"gifts"]],
    types: placeholder as Registry['gifts.index']['types'],
  },
  'gifts.show': {
    methods: ["GET","HEAD"],
    pattern: '/gifts/:reservationId',
    tokens: [[0,"gifts"],[1,"reservationId"]],
    types: placeholder as Registry['gifts.show']['types'],
  },
  'gifts.acknowledge': {
    methods: ["POST"],
    pattern: '/gifts/:reservationId/acknowledge',
    tokens: [[0,"gifts"],[1,"reservationId"],[0,"acknowledge"]],
    types: placeholder as Registry['gifts.acknowledge']['types'],
  },
  'notifications.index': {
    methods: ["GET","HEAD"],
    pattern: '/notifications',
    tokens: [[0,"notifications"]],
    types: placeholder as Registry['notifications.index']['types'],
  },
  'notifications.readAll': {
    methods: ["POST"],
    pattern: '/notifications/read',
    tokens: [[0,"notifications"],[0,"read"]],
    types: placeholder as Registry['notifications.readAll']['types'],
  },
  'notifications.open': {
    methods: ["POST"],
    pattern: '/notifications/:id/open',
    tokens: [[0,"notifications"],[1,"id"],[0,"open"]],
    types: placeholder as Registry['notifications.open']['types'],
  },
  'push_subscriptions.store': {
    methods: ["POST"],
    pattern: '/push-subscriptions',
    tokens: [[0,"push-subscriptions"]],
    types: placeholder as Registry['push_subscriptions.store']['types'],
  },
  'push_subscriptions.destroy': {
    methods: ["DELETE"],
    pattern: '/push-subscriptions',
    tokens: [[0,"push-subscriptions"]],
    types: placeholder as Registry['push_subscriptions.destroy']['types'],
  },
  'me.show': {
    methods: ["GET","HEAD"],
    pattern: '/me',
    tokens: [[0,"me"]],
    types: placeholder as Registry['me.show']['types'],
  },
  'me.update': {
    methods: ["PUT"],
    pattern: '/me',
    tokens: [[0,"me"]],
    types: placeholder as Registry['me.update']['types'],
  },
  'me.managers.store': {
    methods: ["POST"],
    pattern: '/me/managers',
    tokens: [[0,"me"],[0,"managers"]],
    types: placeholder as Registry['me.managers.store']['types'],
  },
  'me.managers.destroy': {
    methods: ["DELETE"],
    pattern: '/me/managers/:managerId',
    tokens: [[0,"me"],[0,"managers"],[1,"managerId"]],
    types: placeholder as Registry['me.managers.destroy']['types'],
  },
  'me.managed.destroy': {
    methods: ["DELETE"],
    pattern: '/me/managed/:personId',
    tokens: [[0,"me"],[0,"managed"],[1,"personId"]],
    types: placeholder as Registry['me.managed.destroy']['types'],
  },
  'me.devices.store': {
    methods: ["POST"],
    pattern: '/me/devices',
    tokens: [[0,"me"],[0,"devices"]],
    types: placeholder as Registry['me.devices.store']['types'],
  },
  'me.devices.update': {
    methods: ["PUT"],
    pattern: '/me/devices/:id',
    tokens: [[0,"me"],[0,"devices"],[1,"id"]],
    types: placeholder as Registry['me.devices.update']['types'],
  },
  'me.devices.destroy': {
    methods: ["DELETE"],
    pattern: '/me/devices/:id',
    tokens: [[0,"me"],[0,"devices"],[1,"id"]],
    types: placeholder as Registry['me.devices.destroy']['types'],
  },
  'me.sessions.destroy': {
    methods: ["DELETE"],
    pattern: '/me/sessions',
    tokens: [[0,"me"],[0,"sessions"]],
    types: placeholder as Registry['me.sessions.destroy']['types'],
  },
  'sessions.destroy': {
    methods: ["POST"],
    pattern: '/logout',
    tokens: [[0,"logout"]],
    types: placeholder as Registry['sessions.destroy']['types'],
  },
  'dev_login.show': {
    methods: ["GET","HEAD"],
    pattern: '/dev-login/:token',
    tokens: [[0,"dev-login"],[1,"token"]],
    types: placeholder as Registry['dev_login.show']['types'],
  },
  'admin/people.index': {
    methods: ["GET","HEAD"],
    pattern: '/admin/people',
    tokens: [[0,"admin"],[0,"people"]],
    types: placeholder as Registry['admin/people.index']['types'],
  },
  'admin/people.store': {
    methods: ["POST"],
    pattern: '/admin/people',
    tokens: [[0,"admin"],[0,"people"]],
    types: placeholder as Registry['admin/people.store']['types'],
  },
  'admin/people.show': {
    methods: ["GET","HEAD"],
    pattern: '/admin/people/:id',
    tokens: [[0,"admin"],[0,"people"],[1,"id"]],
    types: placeholder as Registry['admin/people.show']['types'],
  },
  'admin/people.update': {
    methods: ["PUT"],
    pattern: '/admin/people/:id',
    tokens: [[0,"admin"],[0,"people"],[1,"id"]],
    types: placeholder as Registry['admin/people.update']['types'],
  },
  'admin/people.destroy': {
    methods: ["DELETE"],
    pattern: '/admin/people/:id',
    tokens: [[0,"admin"],[0,"people"],[1,"id"]],
    types: placeholder as Registry['admin/people.destroy']['types'],
  },
  'admin/managers.store': {
    methods: ["POST"],
    pattern: '/admin/people/:id/managers',
    tokens: [[0,"admin"],[0,"people"],[1,"id"],[0,"managers"]],
    types: placeholder as Registry['admin/managers.store']['types'],
  },
  'admin/managers.destroy': {
    methods: ["DELETE"],
    pattern: '/admin/people/:id/managers/:managerId',
    tokens: [[0,"admin"],[0,"people"],[1,"id"],[0,"managers"],[1,"managerId"]],
    types: placeholder as Registry['admin/managers.destroy']['types'],
  },
  'admin/person_groups.store': {
    methods: ["POST"],
    pattern: '/admin/people/:id/groups',
    tokens: [[0,"admin"],[0,"people"],[1,"id"],[0,"groups"]],
    types: placeholder as Registry['admin/person_groups.store']['types'],
  },
  'admin/links.store': {
    methods: ["POST"],
    pattern: '/admin/people/:id/link',
    tokens: [[0,"admin"],[0,"people"],[1,"id"],[0,"link"]],
    types: placeholder as Registry['admin/links.store']['types'],
  },
  'admin/links.destroy': {
    methods: ["DELETE"],
    pattern: '/admin/people/:id/link',
    tokens: [[0,"admin"],[0,"people"],[1,"id"],[0,"link"]],
    types: placeholder as Registry['admin/links.destroy']['types'],
  },
  'admin/admins.update': {
    methods: ["PUT"],
    pattern: '/admin/people/:id/admin',
    tokens: [[0,"admin"],[0,"people"],[1,"id"],[0,"admin"]],
    types: placeholder as Registry['admin/admins.update']['types'],
  },
  'admin/groups.index': {
    methods: ["GET","HEAD"],
    pattern: '/admin/groups',
    tokens: [[0,"admin"],[0,"groups"]],
    types: placeholder as Registry['admin/groups.index']['types'],
  },
  'admin/groups.store': {
    methods: ["POST"],
    pattern: '/admin/groups',
    tokens: [[0,"admin"],[0,"groups"]],
    types: placeholder as Registry['admin/groups.store']['types'],
  },
  'admin/groups.show': {
    methods: ["GET","HEAD"],
    pattern: '/admin/groups/:id',
    tokens: [[0,"admin"],[0,"groups"],[1,"id"]],
    types: placeholder as Registry['admin/groups.show']['types'],
  },
  'admin/groups.update': {
    methods: ["PUT"],
    pattern: '/admin/groups/:id',
    tokens: [[0,"admin"],[0,"groups"],[1,"id"]],
    types: placeholder as Registry['admin/groups.update']['types'],
  },
  'admin/groups.destroy': {
    methods: ["DELETE"],
    pattern: '/admin/groups/:id',
    tokens: [[0,"admin"],[0,"groups"],[1,"id"]],
    types: placeholder as Registry['admin/groups.destroy']['types'],
  },
  'admin/group_people.store': {
    methods: ["POST"],
    pattern: '/admin/groups/:id/people',
    tokens: [[0,"admin"],[0,"groups"],[1,"id"],[0,"people"]],
    types: placeholder as Registry['admin/group_people.store']['types'],
  },
  'admin/group_people.destroy': {
    methods: ["DELETE"],
    pattern: '/admin/groups/:id/people/:personId',
    tokens: [[0,"admin"],[0,"groups"],[1,"id"],[0,"people"],[1,"personId"]],
    types: placeholder as Registry['admin/group_people.destroy']['types'],
  },
} as const satisfies Record<string, AdonisEndpoint>

export { routes }

export const registry = {
  routes,
  $tree: {} as ApiDefinition,
}

declare module '@tuyau/core/types' {
  export interface UserRegistry {
    routes: typeof routes
    $tree: ApiDefinition
  }
}
