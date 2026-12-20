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
}
