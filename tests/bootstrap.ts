import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { assert } from '@japa/assert'
import { apiClient } from '@japa/api-client'
import { browserClient } from '@japa/browser-client'
import server from '@adonisjs/core/services/server'
import app from '@adonisjs/core/services/app'
import type { Config, PluginFn } from '@japa/runner/types'
import { pluginAdonisJS } from '@japa/plugin-adonisjs'
import { dbAssertions } from '@adonisjs/lucid/plugins/db'
import testUtils from '@adonisjs/core/services/test_utils'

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
    })

    emitter.on('test:end', (payload) => {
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
    contextOptions: { viewport: { width: 390, height: 844 } },
  }),
  pluginAdonisJS(app),
  dbAssertions(app),
  executionReportPlugin(),
]

export const runnerHooks: Required<Pick<Config, 'setup' | 'teardown'>> = {
  setup: [() => testUtils.db().migrate()],
  teardown: [],
}

let fixturesInstalled = false

export const configureSuite: Config['configureSuite'] = (suite) => {
  if (['functional', 'browser'].includes(suite.name)) {
    if (!fixturesInstalled) {
      server.use([() => import('./helpers/error_fixtures_middleware.js')])
      fixturesInstalled = true
    }
    return suite.setup(() => testUtils.httpServer().start())
  }
}
