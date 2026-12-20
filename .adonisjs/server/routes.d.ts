import '@adonisjs/core/types/http'

type ParamValue = string | number | bigint | boolean

export type ScannedRoutes = {
  ALL: {
    'health_checks.live': { paramsTuple?: []; params?: {} }
    'sessions.create': { paramsTuple?: []; params?: {} }
    'sessions.options': { paramsTuple?: []; params?: {} }
    'sessions.store': { paramsTuple?: []; params?: {} }
    'invitations.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'recoveries.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'devices.create': { paramsTuple?: []; params?: {} }
    'devices.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'one_time_links.options': { paramsTuple: [ParamValue,ParamValue]; params: {'kind': ParamValue,'token': ParamValue} }
    'one_time_links.accept': { paramsTuple: [ParamValue,ParamValue]; params: {'kind': ParamValue,'token': ParamValue} }
    'home': { paramsTuple?: []; params?: {} }
    'me.show': { paramsTuple?: []; params?: {} }
    'me.devices.store': { paramsTuple?: []; params?: {} }
    'me.devices.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'me.devices.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'me.sessions.destroy': { paramsTuple?: []; params?: {} }
    'sessions.destroy': { paramsTuple?: []; params?: {} }
    'dev_login.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
  }
  GET: {
    'health_checks.live': { paramsTuple?: []; params?: {} }
    'sessions.create': { paramsTuple?: []; params?: {} }
    'invitations.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'recoveries.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'devices.create': { paramsTuple?: []; params?: {} }
    'devices.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'home': { paramsTuple?: []; params?: {} }
    'me.show': { paramsTuple?: []; params?: {} }
    'dev_login.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
  }
  HEAD: {
    'health_checks.live': { paramsTuple?: []; params?: {} }
    'sessions.create': { paramsTuple?: []; params?: {} }
    'invitations.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'recoveries.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'devices.create': { paramsTuple?: []; params?: {} }
    'devices.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'home': { paramsTuple?: []; params?: {} }
    'me.show': { paramsTuple?: []; params?: {} }
    'dev_login.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
  }
  POST: {
    'sessions.options': { paramsTuple?: []; params?: {} }
    'sessions.store': { paramsTuple?: []; params?: {} }
    'one_time_links.options': { paramsTuple: [ParamValue,ParamValue]; params: {'kind': ParamValue,'token': ParamValue} }
    'one_time_links.accept': { paramsTuple: [ParamValue,ParamValue]; params: {'kind': ParamValue,'token': ParamValue} }
    'me.devices.store': { paramsTuple?: []; params?: {} }
    'sessions.destroy': { paramsTuple?: []; params?: {} }
  }
  PUT: {
    'me.devices.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  DELETE: {
    'me.devices.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'me.sessions.destroy': { paramsTuple?: []; params?: {} }
  }
}
declare module '@adonisjs/core/types/http' {
  export interface RoutesList extends ScannedRoutes {}
}