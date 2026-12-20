import router from '@adonisjs/core/services/router'
import { RouterFactory } from '@adonisjs/http-server/factories'
import { test } from '@japa/runner'
import { functionalFixtureCoverage } from '../bootstrap.js'
import { routeCoverage, routeCoverageErrors, scenarioCoverageErrors } from './routes.js'

test('SEC-1 covers the registered application routes', ({ assert }) => {
  router.commit()
  assert.deepEqual(
    routeCoverageErrors(router.toJSON(), { ...routeCoverage, ...functionalFixtureCoverage }),
    []
  )
})

test('SEC-1 rejects an actual route registered without coverage', ({ assert }) => {
  const candidate = new RouterFactory().create()
  candidate.get('/', () => null).as('home')
  candidate.get('/health/live', () => null).as('health_checks.live')
  candidate.get('/test/unregistered', () => null).as('test.unregistered')
  candidate.commit()
  assert.deepEqual(routeCoverageErrors(candidate.toJSON()), ['Missing: test.unregistered'])
})

test('R1 rejects a route without a name', ({ assert }) => {
  const candidate = new RouterFactory().create()
  candidate.get('/', () => null).as('home')
  candidate.get('/health/live', () => null).as('health_checks.live')
  candidate.get('/unnamed', () => null)
  candidate.commit()
  assert.deepEqual(routeCoverageErrors(candidate.toJSON()), ['Unnamed: GET,HEAD /unnamed'])
})

test('A56 rejects stale routes and blank exemptions', ({ assert }) => {
  const candidate = new RouterFactory().create()
  candidate.get('/', () => null).as('home')
  candidate.commit()
  assert.deepEqual(
    routeCoverageErrors(candidate.toJSON(), {
      home: { exemption: ' ' },
      removed: { exemption: 'Old route' },
    }),
    ['Empty: home', 'Stale: removed']
  )
})

test('A54 requires one successful execution per registered scenario', ({ assert }) => {
  const coverage = {
    home: { scenario: 'Exercise the home page' },
    health: { exemption: 'Stateless' },
  }
  assert.deepEqual(scenarioCoverageErrors([], coverage), ['Unverified scenario: home'])
  assert.deepEqual(scenarioCoverageErrors(['Exercise the home page'], coverage), [])
  assert.deepEqual(
    scenarioCoverageErrors(['Exercise the home page', 'Exercise the home page'], coverage),
    ['Unverified scenario: home']
  )
})
