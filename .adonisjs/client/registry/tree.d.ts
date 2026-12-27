/* eslint-disable prettier/prettier */
import type { routes } from './index.ts'

export interface ApiDefinition {
  healthChecks: {
    live: typeof routes['health_checks.live']
  }
  manifest: {
    show: typeof routes['manifest.show']
  }
  serviceWorker: {
    show: typeof routes['service_worker.show']
  }
  offline: {
    show: typeof routes['offline.show']
  }
  sessions: {
    create: typeof routes['sessions.create']
    options: typeof routes['sessions.options']
    store: typeof routes['sessions.store']
    destroy: typeof routes['sessions.destroy']
  }
  invitations: {
    show: typeof routes['invitations.show']
  }
  recoveries: {
    show: typeof routes['recoveries.show']
  }
  devices: {
    create: typeof routes['devices.create']
    show: typeof routes['devices.show']
  }
  oneTimeLinks: {
    options: typeof routes['one_time_links.options']
    accept: typeof routes['one_time_links.accept']
  }
  sharedLists: {
    show: typeof routes['shared_lists.show']
    answer: typeof routes['shared_lists.answer']
  }
  sharedImages: {
    show: typeof routes['shared_images.show']
  }
  home: typeof routes['home']
  myLists: {
    index: typeof routes['my_lists.index']
  }
  lists: {
    store: typeof routes['lists.store']
    show: typeof routes['lists.show']
    update: typeof routes['lists.update']
    destroy: typeof routes['lists.destroy']
    archive: typeof routes['lists.archive']
    dismissReminder: typeof routes['lists.dismissReminder']
  }
  listOrders: {
    update: typeof routes['list_orders.update']
  }
  listCopies: {
    create: typeof routes['list_copies.create']
    store: typeof routes['list_copies.store']
  }
  shareLinks: {
    store: typeof routes['share_links.store']
    destroy: typeof routes['share_links.destroy']
  }
  wishes: {
    store: typeof routes['wishes.store']
    show: typeof routes['wishes.show']
    update: typeof routes['wishes.update']
    destroy: typeof routes['wishes.destroy']
    favorite: typeof routes['wishes.favorite']
    received: typeof routes['wishes.received']
  }
  surprises: {
    store: typeof routes['surprises.store']
    show: typeof routes['surprises.show']
    update: typeof routes['surprises.update']
    destroy: typeof routes['surprises.destroy']
  }
  wishReservations: {
    store: typeof routes['wish_reservations.store']
  }
  surpriseReservations: {
    store: typeof routes['surprise_reservations.store']
  }
  reservations: {
    update: typeof routes['reservations.update']
    destroy: typeof routes['reservations.destroy']
  }
  neutralView: {
    destroy: typeof routes['neutral_view.destroy']
  }
  images: {
    store: typeof routes['images.store']
    show: typeof routes['images.show']
  }
  linkPreviews: {
    store: typeof routes['link_previews.store']
  }
  gifts: {
    index: typeof routes['gifts.index']
    show: typeof routes['gifts.show']
    acknowledge: typeof routes['gifts.acknowledge']
  }
  notifications: {
    index: typeof routes['notifications.index']
    readAll: typeof routes['notifications.readAll']
    open: typeof routes['notifications.open']
  }
  pushSubscriptions: {
    store: typeof routes['push_subscriptions.store']
    destroy: typeof routes['push_subscriptions.destroy']
  }
  me: {
    show: typeof routes['me.show']
    update: typeof routes['me.update']
    managers: {
      store: typeof routes['me.managers.store']
      destroy: typeof routes['me.managers.destroy']
    }
    managed: {
      destroy: typeof routes['me.managed.destroy']
    }
    devices: {
      store: typeof routes['me.devices.store']
      update: typeof routes['me.devices.update']
      destroy: typeof routes['me.devices.destroy']
    }
    sessions: {
      destroy: typeof routes['me.sessions.destroy']
    }
  }
  devLogin: {
    show: typeof routes['dev_login.show']
  }
  adminPeople: {
    index: typeof routes['admin/people.index']
    store: typeof routes['admin/people.store']
    show: typeof routes['admin/people.show']
    update: typeof routes['admin/people.update']
    destroy: typeof routes['admin/people.destroy']
  }
  adminManagers: {
    store: typeof routes['admin/managers.store']
    destroy: typeof routes['admin/managers.destroy']
  }
  adminPersonGroups: {
    store: typeof routes['admin/person_groups.store']
  }
  adminLinks: {
    store: typeof routes['admin/links.store']
    destroy: typeof routes['admin/links.destroy']
  }
  adminAdmins: {
    update: typeof routes['admin/admins.update']
  }
  adminGroups: {
    index: typeof routes['admin/groups.index']
    store: typeof routes['admin/groups.store']
    show: typeof routes['admin/groups.show']
    update: typeof routes['admin/groups.update']
    destroy: typeof routes['admin/groups.destroy']
  }
  adminGroupPeople: {
    store: typeof routes['admin/group_people.store']
    destroy: typeof routes['admin/group_people.destroy']
  }
}
