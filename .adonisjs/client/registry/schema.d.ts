/* eslint-disable prettier/prettier */
/// <reference path="../manifest.d.ts" />

import type { ExtractBody, ExtractErrorResponse, ExtractQuery, ExtractQueryForGet, ExtractRawResponse, ExtractResponse, Method, PathWithRegistry, PatternsByMethod, RouteWithRegistry } from '@tuyau/core/types'
import type { InferInput, SimpleError } from '@vinejs/vine/types'
import type { routes } from './index.ts'

export type ParamValue = string | number | bigint | boolean

export interface Registry {
  'health_checks.live': {
    methods: ["GET","HEAD"]
    pattern: '/health/live'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/health_checks_controller').default['live']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/health_checks_controller').default['live']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/health_checks_controller').default['live']>>>
    }
  }
  'manifest.show': {
    methods: ["GET","HEAD"]
    pattern: '/manifest.webmanifest'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/manifest_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/manifest_controller').default['show']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/manifest_controller').default['show']>>>
    }
  }
  'service_worker.show': {
    methods: ["GET","HEAD"]
    pattern: '/sw.js'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/service_worker_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/service_worker_controller').default['show']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/service_worker_controller').default['show']>>>
    }
  }
  'offline.show': {
    methods: ["GET","HEAD"]
    pattern: '/offline'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/offline_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/offline_controller').default['show']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/offline_controller').default['show']>>>
    }
  }
  'sessions.create': {
    methods: ["GET","HEAD"]
    pattern: '/login'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['create']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['create']>>>
    }
  }
  'sessions.options': {
    methods: ["POST"]
    pattern: '/login/options'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['options']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['options']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['options']>>>
    }
  }
  'sessions.store': {
    methods: ["POST"]
    pattern: '/login'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['store']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['store']>>>
    }
  }
  'invitations.show': {
    methods: ["GET","HEAD"]
    pattern: '/invitation/:token'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { token: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/invitations_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/invitations_controller').default['show']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/invitations_controller').default['show']>>>
    }
  }
  'recoveries.show': {
    methods: ["GET","HEAD"]
    pattern: '/recovery/:token'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { token: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/invitations_controller').default['recovery']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/invitations_controller').default['recovery']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/invitations_controller').default['recovery']>>>
    }
  }
  'devices.create': {
    methods: ["GET","HEAD"]
    pattern: '/device'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/devices_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/devices_controller').default['create']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/devices_controller').default['create']>>>
    }
  }
  'devices.show': {
    methods: ["GET","HEAD"]
    pattern: '/device/:token'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { token: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/invitations_controller').default['device']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/invitations_controller').default['device']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/invitations_controller').default['device']>>>
    }
  }
  'one_time_links.options': {
    methods: ["POST"]
    pattern: '/link/:kind/:token/options'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { kind: ParamValue; token: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/one_time_links_controller').default['options']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/one_time_links_controller').default['options']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/one_time_links_controller').default['options']>>>
    }
  }
  'one_time_links.accept': {
    methods: ["POST"]
    pattern: '/link/:kind/:token'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { kind: ParamValue; token: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/one_time_links_controller').default['accept']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/one_time_links_controller').default['accept']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/one_time_links_controller').default['accept']>>>
    }
  }
  'shared_lists.show': {
    methods: ["GET","HEAD"]
    pattern: '/p/:token'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { token: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/shared_lists_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/shared_lists_controller').default['show']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/shared_lists_controller').default['show']>>>
    }
  }
  'shared_lists.answer': {
    methods: ["POST"]
    pattern: '/p/:token/answer'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { token: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/shared_lists_controller').default['answer']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/shared_lists_controller').default['answer']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/shared_lists_controller').default['answer']>>>
    }
  }
  'shared_images.show': {
    methods: ["GET","HEAD"]
    pattern: '/p/:token/images/:id/:size'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { token: ParamValue; id: ParamValue; size: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/shared_images_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/shared_images_controller').default['show']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/shared_images_controller').default['show']>>>
    }
  }
  'home': {
    methods: ["GET","HEAD"]
    pattern: '/'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/home_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/home_controller').default['show']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/home_controller').default['show']>>>
    }
  }
  'my_lists.index': {
    methods: ["GET","HEAD"]
    pattern: '/my-lists'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/my_lists_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/my_lists_controller').default['index']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/my_lists_controller').default['index']>>>
    }
  }
  'lists.store': {
    methods: ["POST"]
    pattern: '/lists'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/list').createListValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/list').createListValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/lists_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/lists_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/lists_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'lists.show': {
    methods: ["GET","HEAD"]
    pattern: '/lists/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/lists_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/lists_controller').default['show']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/lists_controller').default['show']>>>
    }
  }
  'lists.update': {
    methods: ["PUT"]
    pattern: '/lists/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/list').updateListValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/list').updateListValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/lists_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/lists_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/lists_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'lists.destroy': {
    methods: ["DELETE"]
    pattern: '/lists/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/lists_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/lists_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/lists_controller').default['destroy']>>>
    }
  }
  'list_orders.update': {
    methods: ["PUT"]
    pattern: '/lists/:id/order'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/wish').orderValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/wish').orderValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/list_orders_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/list_orders_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/list_orders_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'lists.archive': {
    methods: ["PUT"]
    pattern: '/lists/:id/archive'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/list').archiveListValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/list').archiveListValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/lists_controller').default['archive']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/lists_controller').default['archive']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/lists_controller').default['archive']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'lists.dismissReminder': {
    methods: ["PUT"]
    pattern: '/lists/:id/reminder'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/lists_controller').default['dismissReminder']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/lists_controller').default['dismissReminder']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/lists_controller').default['dismissReminder']>>>
    }
  }
  'list_copies.create': {
    methods: ["GET","HEAD"]
    pattern: '/lists/:id/copy'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/list_copies_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/list_copies_controller').default['create']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/list_copies_controller').default['create']>>>
    }
  }
  'list_copies.store': {
    methods: ["POST"]
    pattern: '/lists/:id/copy'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/list').copyListValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/list').copyListValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/list_copies_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/list_copies_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/list_copies_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'share_links.store': {
    methods: ["POST"]
    pattern: '/lists/:id/share-link'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/share_links_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/share_links_controller').default['store']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/share_links_controller').default['store']>>>
    }
  }
  'share_links.destroy': {
    methods: ["DELETE"]
    pattern: '/lists/:id/share-link'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/share_links_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/share_links_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/share_links_controller').default['destroy']>>>
    }
  }
  'wishes.store': {
    methods: ["POST"]
    pattern: '/lists/:id/wishes'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/wish').createWishValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/wish').createWishValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/wishes_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/wishes_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/wishes_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'surprises.store': {
    methods: ["POST"]
    pattern: '/lists/:id/surprises'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/wish').createSurpriseValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/wish').createSurpriseValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/surprises_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/surprises_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/surprises_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'wishes.show': {
    methods: ["GET","HEAD"]
    pattern: '/wishes/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/wishes_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/wishes_controller').default['show']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/wishes_controller').default['show']>>>
    }
  }
  'wishes.update': {
    methods: ["PUT"]
    pattern: '/wishes/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/wish').updateWishValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/wish').updateWishValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/wishes_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/wishes_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/wishes_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'wishes.destroy': {
    methods: ["DELETE"]
    pattern: '/wishes/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/wishes_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/wishes_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/wishes_controller').default['destroy']>>>
    }
  }
  'wish_reservations.store': {
    methods: ["POST"]
    pattern: '/wishes/:id/reservation'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/wish_reservations_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/wish_reservations_controller').default['store']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/wish_reservations_controller').default['store']>>>
    }
  }
  'surprises.show': {
    methods: ["GET","HEAD"]
    pattern: '/surprises/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/surprises_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/surprises_controller').default['show']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/surprises_controller').default['show']>>>
    }
  }
  'surprises.update': {
    methods: ["PUT"]
    pattern: '/surprises/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/wish').updateSurpriseValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/wish').updateSurpriseValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/surprises_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/surprises_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/surprises_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'surprises.destroy': {
    methods: ["DELETE"]
    pattern: '/surprises/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/surprises_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/surprises_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/surprises_controller').default['destroy']>>>
    }
  }
  'surprise_reservations.store': {
    methods: ["POST"]
    pattern: '/surprises/:id/reservation'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/surprise_reservations_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/surprise_reservations_controller').default['store']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/surprise_reservations_controller').default['store']>>>
    }
  }
  'reservations.update': {
    methods: ["PUT"]
    pattern: '/reservations/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/reservation').updateReservationValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/reservation').updateReservationValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/reservations_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/reservations_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/reservations_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'reservations.destroy': {
    methods: ["DELETE"]
    pattern: '/reservations/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/reservations_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/reservations_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/reservations_controller').default['destroy']>>>
    }
  }
  'neutral_view.destroy': {
    methods: ["DELETE"]
    pattern: '/neutral-view'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/neutral_view_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/neutral_view_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/neutral_view_controller').default['destroy']>>>
    }
  }
  'wishes.favorite': {
    methods: ["PUT"]
    pattern: '/wishes/:id/favorite'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/wish').favoriteValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/wish').favoriteValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/wishes_controller').default['favorite']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/wishes_controller').default['favorite']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/wishes_controller').default['favorite']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'wishes.received': {
    methods: ["PUT"]
    pattern: '/wishes/:id/received'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/wish').receivedValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/wish').receivedValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/wishes_controller').default['received']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/wishes_controller').default['received']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/wishes_controller').default['received']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'images.store': {
    methods: ["POST"]
    pattern: '/images'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/images_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/images_controller').default['store']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/images_controller').default['store']>>>
    }
  }
  'link_previews.store': {
    methods: ["POST"]
    pattern: '/link-preview'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/link_previews_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/link_previews_controller').default['store']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/link_previews_controller').default['store']>>>
    }
  }
  'images.show': {
    methods: ["GET","HEAD"]
    pattern: '/images/:id/:size'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { id: ParamValue; size: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/images_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/images_controller').default['show']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/images_controller').default['show']>>>
    }
  }
  'gifts.index': {
    methods: ["GET","HEAD"]
    pattern: '/gifts'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/gifts_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/gifts_controller').default['index']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/gifts_controller').default['index']>>>
    }
  }
  'gifts.show': {
    methods: ["GET","HEAD"]
    pattern: '/gifts/:reservationId'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { reservationId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/gifts_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/gifts_controller').default['show']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/gifts_controller').default['show']>>>
    }
  }
  'gifts.acknowledge': {
    methods: ["POST"]
    pattern: '/gifts/:reservationId/acknowledge'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { reservationId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/gifts_controller').default['acknowledge']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/gifts_controller').default['acknowledge']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/gifts_controller').default['acknowledge']>>>
    }
  }
  'notifications.index': {
    methods: ["GET","HEAD"]
    pattern: '/notifications'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/notifications_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/notifications_controller').default['index']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/notifications_controller').default['index']>>>
    }
  }
  'notifications.readAll': {
    methods: ["POST"]
    pattern: '/notifications/read'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/notifications_controller').default['readAll']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/notifications_controller').default['readAll']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/notifications_controller').default['readAll']>>>
    }
  }
  'notifications.open': {
    methods: ["POST"]
    pattern: '/notifications/:id/open'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/notifications_controller').default['open']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/notifications_controller').default['open']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/notifications_controller').default['open']>>>
    }
  }
  'push_subscriptions.store': {
    methods: ["POST"]
    pattern: '/push-subscriptions'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/push_subscriptions_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/push_subscriptions_controller').default['store']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/push_subscriptions_controller').default['store']>>>
    }
  }
  'push_subscriptions.destroy': {
    methods: ["DELETE"]
    pattern: '/push-subscriptions'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/push_subscriptions_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/push_subscriptions_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/push_subscriptions_controller').default['destroy']>>>
    }
  }
  'me.show': {
    methods: ["GET","HEAD"]
    pattern: '/me'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/me_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/me_controller').default['show']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/me_controller').default['show']>>>
    }
  }
  'me.update': {
    methods: ["PUT"]
    pattern: '/me'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/administration').appearanceValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/administration').appearanceValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/me_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/me_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/me_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'me.managers.store': {
    methods: ["POST"]
    pattern: '/me/managers'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/managers_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/managers_controller').default['store']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/managers_controller').default['store']>>>
    }
  }
  'me.managers.destroy': {
    methods: ["DELETE"]
    pattern: '/me/managers/:managerId'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { managerId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/managers_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/managers_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/managers_controller').default['destroy']>>>
    }
  }
  'me.managed.destroy': {
    methods: ["DELETE"]
    pattern: '/me/managed/:personId'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { personId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/managers_controller').default['resign']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/managers_controller').default['resign']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/managers_controller').default['resign']>>>
    }
  }
  'me.devices.store': {
    methods: ["POST"]
    pattern: '/me/devices'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/me_devices_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/me_devices_controller').default['store']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/me_devices_controller').default['store']>>>
    }
  }
  'me.devices.update': {
    methods: ["PUT"]
    pattern: '/me/devices/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/device').renameDeviceValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/device').renameDeviceValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/me_devices_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/me_devices_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/me_devices_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'me.devices.destroy': {
    methods: ["DELETE"]
    pattern: '/me/devices/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/me_devices_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/me_devices_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/me_devices_controller').default['destroy']>>>
    }
  }
  'me.sessions.destroy': {
    methods: ["DELETE"]
    pattern: '/me/sessions'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/me_controller').default['destroyOtherSessions']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/me_controller').default['destroyOtherSessions']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/me_controller').default['destroyOtherSessions']>>>
    }
  }
  'sessions.destroy': {
    methods: ["POST"]
    pattern: '/logout'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/sessions_controller').default['destroy']>>>
    }
  }
  'dev_login.show': {
    methods: ["GET","HEAD"]
    pattern: '/dev-login/:token'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { token: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/dev_login_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/dev_login_controller').default['show']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/dev_login_controller').default['show']>>>
    }
  }
  'admin/people.index': {
    methods: ["GET","HEAD"]
    pattern: '/admin/people'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/admin/people_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/admin/people_controller').default['index']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/admin/people_controller').default['index']>>>
    }
  }
  'admin/people.store': {
    methods: ["POST"]
    pattern: '/admin/people'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/administration').createPersonValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/administration').createPersonValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/admin/people_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/admin/people_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/admin/people_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'admin/people.show': {
    methods: ["GET","HEAD"]
    pattern: '/admin/people/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/admin/people_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/admin/people_controller').default['show']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/admin/people_controller').default['show']>>>
    }
  }
  'admin/people.update': {
    methods: ["PUT"]
    pattern: '/admin/people/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/administration').appearanceValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/administration').appearanceValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/admin/people_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/admin/people_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/admin/people_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'admin/people.destroy': {
    methods: ["DELETE"]
    pattern: '/admin/people/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/administration').deletePersonValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/administration').deletePersonValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/admin/people_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/admin/people_controller').default['destroy']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/admin/people_controller').default['destroy']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'admin/managers.store': {
    methods: ["POST"]
    pattern: '/admin/people/:id/managers'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/managers_controller').default['adminStore']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/managers_controller').default['adminStore']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/managers_controller').default['adminStore']>>>
    }
  }
  'admin/managers.destroy': {
    methods: ["DELETE"]
    pattern: '/admin/people/:id/managers/:managerId'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { id: ParamValue; managerId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/managers_controller').default['adminDestroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/managers_controller').default['adminDestroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/managers_controller').default['adminDestroy']>>>
    }
  }
  'admin/person_groups.store': {
    methods: ["POST"]
    pattern: '/admin/people/:id/groups'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/administration').groupMembershipValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/administration').groupMembershipValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/admin/group_people_controller').default['storeForPerson']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/admin/group_people_controller').default['storeForPerson']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/admin/group_people_controller').default['storeForPerson']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'admin/links.store': {
    methods: ["POST"]
    pattern: '/admin/people/:id/link'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/administration').issueLinkValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/administration').issueLinkValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/admin/links_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/admin/links_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/admin/links_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'admin/links.destroy': {
    methods: ["DELETE"]
    pattern: '/admin/people/:id/link'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/admin/links_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/admin/links_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/admin/links_controller').default['destroy']>>>
    }
  }
  'admin/admins.update': {
    methods: ["PUT"]
    pattern: '/admin/people/:id/admin'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/administration').adminRightsValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/administration').adminRightsValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/admin/admins_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/admin/admins_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/admin/admins_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'admin/groups.index': {
    methods: ["GET","HEAD"]
    pattern: '/admin/groups'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/admin/groups_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/admin/groups_controller').default['index']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/admin/groups_controller').default['index']>>>
    }
  }
  'admin/groups.store': {
    methods: ["POST"]
    pattern: '/admin/groups'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/administration').renameValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/administration').renameValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/admin/groups_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/admin/groups_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/admin/groups_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'admin/groups.show': {
    methods: ["GET","HEAD"]
    pattern: '/admin/groups/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/admin/groups_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/admin/groups_controller').default['show']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/admin/groups_controller').default['show']>>>
    }
  }
  'admin/groups.update': {
    methods: ["PUT"]
    pattern: '/admin/groups/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/administration').renameValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/administration').renameValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/admin/groups_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/admin/groups_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/admin/groups_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'admin/groups.destroy': {
    methods: ["DELETE"]
    pattern: '/admin/groups/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/admin/groups_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/admin/groups_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/admin/groups_controller').default['destroy']>>>
    }
  }
  'admin/group_people.store': {
    methods: ["POST"]
    pattern: '/admin/groups/:id/people'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/administration').peopleMembershipValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/administration').peopleMembershipValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/admin/group_people_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/admin/group_people_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/admin/group_people_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'admin/group_people.destroy': {
    methods: ["DELETE"]
    pattern: '/admin/groups/:id/people/:personId'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { id: ParamValue; personId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/admin/group_people_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/admin/group_people_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#controllers/admin/group_people_controller').default['destroy']>>>
    }
  }
}

export namespace Route {
  export type Request<Name extends keyof typeof routes> = RouteWithRegistry.Request<typeof routes, Name>
  export type Response<Name extends keyof typeof routes> = RouteWithRegistry.Response<typeof routes, Name>
  export type Params<Name extends keyof typeof routes> = RouteWithRegistry.Params<typeof routes, Name>
  export type Body<Name extends keyof typeof routes> = RouteWithRegistry.Body<typeof routes, Name>
  export type Query<Name extends keyof typeof routes> = RouteWithRegistry.Query<typeof routes, Name>
  export type Error<Name extends keyof typeof routes> = RouteWithRegistry.Error<typeof routes, Name>
}

export namespace Path {
  export type Request<M extends Method, P extends PatternsByMethod<typeof routes, M>> =
    PathWithRegistry.Request<typeof routes, M, P>
  export type Response<M extends Method, P extends PatternsByMethod<typeof routes, M>> =
    PathWithRegistry.Response<typeof routes, M, P>
  export type Params<M extends Method, P extends PatternsByMethod<typeof routes, M>> =
    PathWithRegistry.Params<typeof routes, M, P>
  export type Body<M extends Method, P extends PatternsByMethod<typeof routes, M>> =
    PathWithRegistry.Body<typeof routes, M, P>
  export type Query<M extends Method, P extends PatternsByMethod<typeof routes, M>> =
    PathWithRegistry.Query<typeof routes, M, P>
  export type Error<M extends Method, P extends PatternsByMethod<typeof routes, M>> =
    PathWithRegistry.Error<typeof routes, M, P>
}
