import router from '@adonisjs/core/services/router'
import { RouterFactory } from '@adonisjs/http-server/factories'
import { test } from '@japa/runner'
import { functionalFixtureCoverage } from '../bootstrap.js'
import { routeCoverage, routeCoverageErrors, scenarioCoverageErrors } from './routes.js'

const fixtureCoverage = {
  'home': { scenario: 'Exercise the home page' },
  'health_checks.live': { exemption: 'Stateless' },
}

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
  assert.deepEqual(routeCoverageErrors(candidate.toJSON(), fixtureCoverage), [
    'Missing: test.unregistered',
  ])
})

test('R1 rejects a route without a name', ({ assert }) => {
  const candidate = new RouterFactory().create()
  candidate.get('/', () => null).as('home')
  candidate.get('/health/live', () => null).as('health_checks.live')
  candidate.get('/unnamed', () => null)
  candidate.commit()
  assert.deepEqual(routeCoverageErrors(candidate.toJSON(), fixtureCoverage), [
    'Unnamed: GET,HEAD /unnamed',
  ])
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

test('A68 accepts only a complete successful dataset for a scenario', ({ assert }) => {
  const coverage = { home: { scenario: 'Exercise the home page' } }
  const first = { title: 'Exercise the home page', dataset: { index: 0, size: 2 } }
  const second = { title: 'Exercise the home page', dataset: { index: 1, size: 2 } }
  assert.deepEqual(scenarioCoverageErrors([first, second], coverage), [])
  assert.deepEqual(scenarioCoverageErrors([first], coverage), ['Unverified scenario: home'])
  assert.deepEqual(scenarioCoverageErrors([first, first], coverage), ['Unverified scenario: home'])
})
