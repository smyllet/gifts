import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { assert } from '@japa/assert'
import { apiClient } from '@japa/api-client'
import { browserClient } from '@japa/browser-client'
import { rm } from 'node:fs/promises'
import { chromium } from 'playwright'
import bodyParserConfig from '#config/bodyparser'
import router from '@adonisjs/core/services/router'
import server from '@adonisjs/core/services/server'
import app from '@adonisjs/core/services/app'
import type { Config, PluginFn } from '@japa/runner/types'
import { pluginAdonisJS } from '@japa/plugin-adonisjs'
import { dbAssertions } from '@adonisjs/lucid/plugins/db'
import db from '@adonisjs/lucid/services/db'
import testUtils from '@adonisjs/core/services/test_utils'
import { scenarioCoverageErrors, type ScenarioRun } from './secrecy/routes.js'
import { markerCookiePlugin } from './helpers/marker_cookie_plugin.js'
import { calledRoutes } from './helpers/called_routes.js'
import { startProductionServer } from './browser/production_server.js'

export let productionBaseUrl: string
export let production: Awaited<ReturnType<typeof startProductionServer>>

const successfulSecrecyTests: ScenarioRun[] = []
let secrecyRoutesInstalled = false

function executionReportPlugin(): PluginFn {
  return ({ emitter }) => {
    let currentSuite = 'unknown'
    let suiteTests: Array<{
      title: string
      expandedTitle: string
      suite: string
      isSkipped: boolean
      isTodo: boolean
      isFailing: boolean
      isPinned: boolean
      hasError: boolean
    }> = []

    emitter.on('suite:start', (payload) => {
      currentSuite = payload.name
      suiteTests = []
      successfulSecrecyTests.length = 0
    })

    emitter.on('test:start', () => calledRoutes.clear())

    emitter.on('test:end', (payload) => {
      if (
        currentSuite === 'secrecy' &&
        !payload.hasError &&
        !payload.isSkipped &&
        !payload.isTodo &&
        !payload.isFailing &&
        !payload.isPinned
      ) {
        successfulSecrecyTests.push({
          title: payload.title.original,
          dataset: payload.dataset,
          routes: [...calledRoutes],
        })
      }
      suiteTests.push({
        title: payload.title.original,
        expandedTitle: payload.title.expanded,
        suite: currentSuite,
        isSkipped: Boolean(payload.isSkipped),
        isTodo: Boolean(payload.isTodo),
        isFailing: Boolean(payload.isFailing),
        isPinned: Boolean(payload.isPinned),
        hasError: Boolean(payload.hasError),
      })
    })

    emitter.on('suite:end', (payload) => {
      const reportDir = resolve(process.cwd(), 'tmp/test-reports')
      mkdirSync(reportDir, { recursive: true })
      const reportPath = join(reportDir, `${payload.name}.json`)
      writeFileSync(
        reportPath,
        JSON.stringify(
          {
            suite: payload.name,
            hasError: payload.hasError,
            tests: suiteTests,
          },
          null,
          2
        )
      )
    })
  }
}

export const plugins: Config['plugins'] = [
  assert(),
  apiClient(),
  browserClient({
    runInSuites: ['browser'],
    // Chromium refuses a service worker behind a certificate that only the context accepts.
    launcher: (options) => chromium.launch({ ...options, args: ['--ignore-certificate-errors'] }),
    contextOptions: { ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 } },
  }),
  pluginAdonisJS(app),
  markerCookiePlugin(),
  dbAssertions(app),
  executionReportPlugin(),
]

export const runnerHooks: Required<Pick<Config, 'setup' | 'teardown'>> = {
  setup: [() => testUtils.db().migrate()],
  teardown: [],
}

let fixturesInstalled = false
export const functionalFixtureCoverage = Object.create(null) as Record<
  string,
  { exemption: string }
>

export const configureSuite: Config['configureSuite'] = (suite) => {
  if (suite.name === 'secrecy') {
    if (!secrecyRoutesInstalled) {
      server.use([() => import('./helpers/called_routes_middleware.js')])
      const leak = router
        .get('/test/leaked-counter/:id', async ({ params, response }) => {
          response.header('cache-control', 'private, no-store')
          const row = await db.from('reservations').where('list_id', params.id).count('* as gifts')
          return { list: params.id, hidden: row[0].gifts }
        })
        .as('fixtures.leaked_counter')
      functionalFixtureCoverage[leak.getName()!] = {
        exemption: 'Registered by the test runner only: it leaks on purpose.',
      }
      secrecyRoutesInstalled = true
    }
    suite.setup(() => testUtils.httpServer().start())
    return suite.teardown(() => {
      const errors = scenarioCoverageErrors(successfulSecrecyTests)
      if (errors.length) throw new Error(errors.join('\n'))
    })
  }
  if (suite.name === 'browser') {
    return suite.setup(async () => {
      production = await startProductionServer()
      productionBaseUrl = production.baseUrl
      return production.cleanup
    })
  }
  if (suite.name === 'functional') {
    if (!fixturesInstalled) {
      server.use([() => import('./helpers/error_fixtures_middleware.js')])
      const routes = [
        router
          .get('/test/form', ({ request, session, inertia }) => {
            session.put('test.challenge', true)
            return { token: request.csrfToken, version: inertia.getVersion() }
          })
          .as('fixtures.form'),
        router
          .get('/test/session', ({ session, inertia }) =>
            inertia.render('error', {
              title: 'Session',
              brand: session.has('test.challenge') ? 'Present' : 'Consumed',
              brandInitial: 'G',
              homeLabel: 'Home',
              homeUrl: '/',
            })
          )
          .as('fixtures.session'),
        router
          .post('/test/form', ({ session }) => {
            session.pull('test.challenge')
            throw Object.assign(new Error('Invalid form'), {
              code: 'E_VALIDATION_ERROR',
              status: 422,
              messages: [{ field: 'name', message: 'Nom requis' }],
            })
          })
          .as('fixtures.submit'),
        router.post('/test/body', ({ request }) => ({ body: request.body() })).as('fixtures.body'),
        router
          .post('/test/upload', async ({ request }) => {
            const image = request.file('image')
            if (image?.tmpPath) await rm(image.tmpPath)
            return { name: image?.clientName }
          })
          .as('fixtures.upload'),
      ]
      for (const route of routes) {
        functionalFixtureCoverage[route.getName()!] = {
          exemption: 'Registered by the test runner only.',
        }
      }
      if (Array.isArray(bodyParserConfig.multipart.autoProcess)) {
        bodyParserConfig.multipart.autoProcess.push('/test/upload')
      }
      fixturesInstalled = true
    }
    return suite.setup(() => testUtils.httpServer().start())
  }
}
