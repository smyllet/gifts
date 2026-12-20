import router from '@adonisjs/core/services/router'
import { RouterFactory } from '@adonisjs/http-server/factories'
import { test } from '@japa/runner'
import { routeCoverageErrors } from './routes.js'

test('SEC-1 covers the registered application routes', ({ assert }) => {
  router.commit()
  assert.deepEqual(routeCoverageErrors(router.toJSON()), [])
})

test('SEC-1 rejects an actual route registered without coverage', ({ assert }) => {
  const candidate = new RouterFactory().create()
  candidate.get('/', () => null).as('home')
  candidate.get('/health/live', () => null).as('health_checks.live')
  candidate.get('/test/unregistered', () => null).as('test.unregistered')
  candidate.commit()
  assert.deepEqual(routeCoverageErrors(candidate.toJSON()), ['Missing: test.unregistered'])
})
