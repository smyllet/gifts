/* eslint-disable prettier/prettier */
import type { routes } from './index.ts'

export interface ApiDefinition {
  healthChecks: {
    live: typeof routes['health_checks.live']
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
  home: typeof routes['home']
  me: {
    show: typeof routes['me.show']
    update: typeof routes['me.update']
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
