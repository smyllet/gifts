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
  'home': {
    methods: ["GET","HEAD"],
    pattern: '/',
    tokens: [[0,"/"]],
    types: placeholder as Registry['home']['types'],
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
