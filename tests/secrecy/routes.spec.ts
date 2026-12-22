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
  const run = { title: 'Exercise the home page', routes: ['home'] }
  assert.deepEqual(scenarioCoverageErrors([run], coverage), [])
  assert.deepEqual(scenarioCoverageErrors([run, run], coverage), ['Unverified scenario: home'])
})

test('A68 accepts only a complete successful dataset for a scenario', ({ assert }) => {
  const coverage = { home: { scenario: 'Exercise the home page' } }
  const run = { title: 'Exercise the home page', routes: ['home'] }
  const first = { ...run, dataset: { index: 0, size: 2 } }
  const second = { ...run, dataset: { index: 1, size: 2 } }
  assert.deepEqual(scenarioCoverageErrors([first, second], coverage), [])
  assert.deepEqual(scenarioCoverageErrors([first], coverage), ['Unverified scenario: home'])
  assert.deepEqual(scenarioCoverageErrors([first, first], coverage), ['Unverified scenario: home'])
})

test('A70 requires a scenario to call the route it covers', ({ assert }) => {
  const coverage = { home: { scenario: 'Exercise the home page' } }
  const run = { title: 'Exercise the home page', routes: ['health'] }
  assert.deepEqual(scenarioCoverageErrors([run], coverage), ['Uncalled route: home'])
  const rows = [0, 1].map((index) => ({ ...run, dataset: { index, size: 2 } }))
  assert.deepEqual(scenarioCoverageErrors(rows, coverage), ['Uncalled route: home'])
  assert.deepEqual(
    scenarioCoverageErrors([rows[0], { ...rows[1], routes: ['home'] }], coverage),
    []
  )
})
