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
  oneTimeLinks: {
    options: typeof routes['one_time_links.options']
    accept: typeof routes['one_time_links.accept']
  }
  home: typeof routes['home']
  devLogin: {
    show: typeof routes['dev_login.show']
  }
}
