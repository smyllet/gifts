import router from '@adonisjs/core/services/router'
import server from '@adonisjs/core/services/server'

server.errorHandler(() => import('#exceptions/handler'))

server.use([
  () => import('#middleware/page_headers_middleware'),
  () => import('#middleware/container_bindings_middleware'),
  () => import('@adonisjs/static/static_middleware'),
  () => import('@adonisjs/cors/cors_middleware'),
  () => import('@adonisjs/vite/vite_middleware'),
  () => import('#middleware/inertia_middleware'),
])

router.use([
  () => import('#middleware/session_middleware'),
  () => import('@adonisjs/core/bodyparser_middleware'),
  () => import('#middleware/shield_middleware'),
  () => import('@adonisjs/auth/initialize_auth_middleware'),
  () => import('#middleware/account_marker_middleware'),
  () => import('#middleware/neutral_view_middleware'),
  () => import('#middleware/guest_history_middleware'),
])

export const middleware = router.named({
  account: () => import('#middleware/account_middleware'),
  admin: () => import('#middleware/admin_middleware'),
  ordinaryView: () => import('#middleware/ordinary_view_middleware'),
})
