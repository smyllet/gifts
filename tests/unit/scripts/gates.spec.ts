import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from '@japa/runner'
import { checkCriteria } from '../../../scripts/check_criteria.ts'
import {
  EXPECTED_CI_JOBS,
  evaluateGates,
  verifyOriginMainGateFiles,
  type CheckRun,
  type PullRequestComment,
  type PullRequestData,
  type PullRequestFile,
} from '../../../scripts/gates.ts'

const HEAD_SHA = '1111111111111111111111111111111111111111'
const OLD_SHA = '0000000000000000000000000000000000000000'

const BASE_ROADMAP_L01_TODO = `
| Lot | Contenu | Niveau | Dépend de | Critères | Statut |
|---|---|---|---|---|---|
| L01 | Projet | surveillé | — | INS-5, INS-8, INS-9, DEP-4 | à faire |
| L02 | UI | surveillé | L01 | INS-6, INS-7, SEC-1 | à faire |
| L03 | Auth | sensible | L02 | AUTH-1, AUTH-2 | à faire |
| L04 | Appareils | sensible | L03 | AUTH-7 | à faire |
| L05 | Admin | ordinaire | L04 | ADM-1 | à faire |
`

const HEAD_ROADMAP_L01_DONE = BASE_ROADMAP_L01_TODO.replace(
  '| L01 | Projet | surveillé | — | INS-5, INS-8, INS-9, DEP-4 | à faire |',
  '| L01 | Projet | surveillé | — | INS-5, INS-8, INS-9, DEP-4 | fait |'
)

const BASE_ROADMAP_L01_DONE = HEAD_ROADMAP_L01_DONE

const HEAD_ROADMAP_L02_DONE = BASE_ROADMAP_L01_DONE.replace(
  '| L02 | UI | surveillé | L01 | INS-6, INS-7, SEC-1 | à faire |',
  '| L02 | UI | surveillé | L01 | INS-6, INS-7, SEC-1 | fait |'
)

const BASE_ROADMAP_L02_DONE = HEAD_ROADMAP_L02_DONE

const HEAD_ROADMAP_L03_DONE = BASE_ROADMAP_L02_DONE.replace(
  '| L03 | Auth | sensible | L02 | AUTH-1, AUTH-2 | à faire |',
  '| L03 | Auth | sensible | L02 | AUTH-1, AUTH-2 | fait |'
)

const BASE_ADONISRC = `
import { defineConfig } from '@adonisjs/core/app'
export default defineConfig({
  tests: {
    suites: [
      { files: ['tests/unit/**/*.spec.{ts,js}'], name: 'unit', timeout: 10000 },
      { files: ['tests/functional/**/*.spec.{ts,js}'], name: 'functional', timeout: 30000 },
      { files: ['tests/docker/**/*.spec.{ts,js}'], name: 'docker', timeout: 180000 },
    ],
    forceExit: false,
  },
})
`

const L02_ADONISRC = `
import { defineConfig } from '@adonisjs/core/app'
export default defineConfig({
  tests: {
    suites: [
      { files: ['tests/unit/**/*.spec.{ts,js}'], name: 'unit', timeout: 10000 },
      { files: ['tests/functional/**/*.spec.{ts,js}'], name: 'functional', timeout: 30000 },
      { files: ['tests/secrecy/**/*.spec.{ts,js}'], name: 'secrecy', timeout: 30000 },
      { files: ['tests/browser/**/*.spec.{ts,js}'], name: 'browser', timeout: 60000 },
      { files: ['tests/docker/**/*.spec.{ts,js}'], name: 'docker', timeout: 180000 },
    ],
    forceExit: false,
  },
})
`

const BASE_CI_YML = `
name: CI
jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - run: pnpm lint
      - run: pnpm typecheck
  test:
    runs-on: ubuntu-latest
    steps:
      - run: pnpm test unit functional
      - uses: actions/upload-artifact@v4
  browser:
    runs-on: ubuntu-latest
    steps:
      - run: echo "placeholder"
  criteria:
    runs-on: ubuntu-latest
    steps:
      - run: pnpm check:criteria --require-reports
  docker:
    runs-on: ubuntu-latest
    steps:
      - run: pnpm test docker
`

const L02_CI_YML =
  BASE_CI_YML.replace('  browser:', '      - run: pnpm test secrecy\n  browser:').replace(
    '  criteria:',
    '      - run: pnpm test browser\n      - uses: actions/upload-artifact@v4\n  criteria:'
  ) + '  coverage:\n    runs-on: ubuntu-latest\n    steps:\n      - run: pnpm test unit\n'

const BASE_PACKAGE_JSON = JSON.stringify({
  scripts: {
    'test': 'node ace test',
    'lint': 'eslint .',
    'typecheck': 'tsc --noEmit',
    'check:criteria': 'node --experimental-strip-types scripts/check_criteria.ts',
    'check': 'pnpm lint && pnpm typecheck && pnpm test unit functional && pnpm check:criteria',
    'gates': 'node --experimental-strip-types scripts/gates.ts',
  },
  dependencies: { vue: '^3.5.0' },
})

function greenChecks(): CheckRun[] {
  return EXPECTED_CI_JOBS.map((name, idx) => ({
    id: idx + 1,
    name,
    status: 'completed',
    conclusion: 'success',
  }))
}

function makeReviewComment(opts: {
  id?: number
  authorLogin?: string
  kind?: 'relecture' | 'attaque' | 'visuel'
  sha?: string
  lotAuthor?: string
  reviewAuthor?: string
  bloquants?: number
  accepted?: string
  bodyExtra?: string
  createdAt?: string
}): PullRequestComment {
  const kind = opts.kind ?? 'relecture'
  const sha = opts.sha ?? HEAD_SHA
  const lotAuthor = opts.lotAuthor ?? 'Google'
  const reviewAuthor = opts.reviewAuthor ?? 'OpenAI'
  const bloquants = opts.bloquants ?? 0
  const accepted = opts.accepted ?? 'aucun'
  const defaultBody =
    bloquants > 0
      ? Array.from(
          { length: bloquants },
          (_, i) => `- R${i + 1} — bloquant — \`app/a.ts:${i + 1}\` — Scénario bloquant.`
        ).join('\n')
      : 'Vérifié : spec, tests, sécurité.'

  return {
    id: opts.id ?? 1,
    authorLogin: opts.authorLogin ?? 'repo-owner',
    createdAt: opts.createdAt ?? '2026-12-19T12:00:00Z',
    body: [
      `Avis : ${kind}`,
      `SHA : ${sha}`,
      `Auteur du lot : ${lotAuthor}   Auteur de l'avis : ${reviewAuthor}`,
      `Bloquants : ${bloquants}   À corriger : 0   Suggestions : 0`,
      `Assouplissements acceptés : ${accepted}`,
      '',
      opts.bodyExtra ?? defaultBody,
    ].join('\n'),
  }
}

function validL01Pr(overrides: Partial<PullRequestData> = {}): PullRequestData {
  return {
    number: 1,
    repoOwner: 'repo-owner',
    repoFullName: 'repo-owner/gifts',
    defaultBranch: 'main',
    baseRef: 'main',
    baseSha: OLD_SHA,
    baseRepoFullName: 'repo-owner/gifts',
    headSha: HEAD_SHA,
    headRepoFullName: 'repo-owner/gifts',
    headRepoFork: false,
    authorLogin: 'repo-owner',
    body: 'Lot L01',
    behindBy: 0,
    checkRuns: greenChecks(),
    files: [
      {
        filename: 'app/controllers/health_checks_controller.ts',
        status: 'added',
        baseContent: '',
        headContent: 'export default class HealthChecksController {}',
      },
      {
        filename: 'docs/roadmap.md',
        status: 'modified',
        baseContent: BASE_ROADMAP_L01_TODO,
        headContent: HEAD_ROADMAP_L01_DONE,
      },
    ],
    comments: [
      makeReviewComment({
        id: 1,
        kind: 'relecture',
        lotAuthor: 'Google',
        reviewAuthor: 'OpenAI',
      }),
      makeReviewComment({
        id: 2,
        kind: 'attaque',
        lotAuthor: 'Google',
        reviewAuthor: 'Anthropic',
      }),
    ],
    baseRoadmapMarkdown: BASE_ROADMAP_L01_TODO,
    headRoadmapMarkdown: HEAD_ROADMAP_L01_DONE,
    hasSecrecyRoutesAtHead: false,
    secrecyRoutesNonEmptyAtHead: false,
    ...overrides,
  }
}

test.group('scripts/gates — core & honest scenarios', () => {
  test('passes all 5 gates on a valid L01 PR', ({ assert }) => {
    const result = evaluateGates(validL01Pr())
    assert.isTrue(result.ok, result.gates.map((g) => `${g.gate}:${g.ok}:${g.message}`).join('\n'))
    assert.equal(result.gates.length, 5)
  })

  test('accepts a same-suite test rename with approval and a typo fix outside criteria', ({
    assert,
  }) => {
    const accepted = 'Rename the test in `tests/functional/readiness.spec.ts`'
    const result = evaluateGates(
      validL01Pr({
        body: `Assouplissement : ${accepted}`,
        comments: [makeReviewComment({ accepted }), makeReviewComment({ kind: 'attaque' })],
        files: [
          {
            filename: 'tests/functional/readiness.spec.ts',
            previousFilename: 'tests/functional/health.spec.ts',
            status: 'renamed',
            baseContent: "test('INS-5 health', ({ assert }) => assert.isTrue(true))",
            headContent: "test('INS-5 readiness', ({ assert }) => assert.isTrue(true))",
          },
          {
            filename: 'docs/features/01-instance.md',
            status: 'modified',
            baseContent: 'Instnace.\n- **INS-5** Health check',
            headContent: 'Instance.\n- **INS-5** Health check',
          },
        ],
      })
    )
    assert.isTrue(result.ok, result.gates.map((gate) => gate.message).join('\n'))
  })

  test('honest L02 PR adding browser/secrecy suites, ci.yml jobs, dev:setup, and neutralized_values passes all 5 gates', ({
    assert,
  }) => {
    const l02PackageJson = JSON.stringify({
      scripts: {
        ...JSON.parse(BASE_PACKAGE_JSON).scripts,
        'dev:setup': 'node --experimental-strip-types scripts/dev_environment.ts',
        'check':
          'pnpm lint && pnpm typecheck && pnpm test unit functional secrecy && pnpm check:criteria',
      },
      dependencies: { vue: '^3.5.0' },
    })

    const l02Pr = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
        headRoadmapMarkdown: HEAD_ROADMAP_L02_DONE,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          {
            filename: 'package.json',
            status: 'modified',
            baseContent: BASE_PACKAGE_JSON,
            headContent: l02PackageJson,
          },
          {
            filename: 'adonisrc.ts',
            status: 'modified',
            baseContent: BASE_ADONISRC,
            headContent: L02_ADONISRC,
          },
          {
            filename: '.github/workflows/ci.yml',
            status: 'modified',
            baseContent: BASE_CI_YML,
            headContent: L02_CI_YML,
          },
          {
            filename: 'tests/secrecy/routes.ts',
            status: 'added',
            baseContent: '',
            headContent: 'export const routes = ["home", "health"]',
          },
          {
            filename: 'tests/secrecy/routes.spec.ts',
            status: 'added',
            headContent: [
              "import { test } from '@japa/runner'",
              "import { routes } from './routes.js'",
              "test('SEC-1 registry matches router', ({ assert }) => assert.isNotEmpty(routes))",
              'for (const route of routes) { test(`route ${route} is registered`, ({ assert }) => assert.isString(route)) }',
            ].join('\n'),
          },
          {
            filename: 'tests/secrecy/neutralized_values.ts',
            status: 'added',
            baseContent: '',
            headContent: 'export const neutralizedHeaders = ["date"]',
          },
          {
            filename: 'tests/browser/home.spec.ts',
            status: 'added',
            baseContent: '',
            headContent: `test('INS-6 home ok', ({ assert }) => { assert.isTrue(true) })`,
          },
          {
            filename: 'inertia/pages/home.vue',
            status: 'modified',
            baseContent: '<template><h1>Gifts</h1></template>',
            headContent: '<template><main><h1>Gifts</h1></main></template>',
          },
          {
            filename: 'docs/roadmap.md',
            status: 'modified',
            baseContent: BASE_ROADMAP_L01_DONE,
            headContent: HEAD_ROADMAP_L02_DONE,
          },
        ],
        comments: [
          makeReviewComment({
            id: 1,
            kind: 'relecture',
            lotAuthor: 'Google',
            reviewAuthor: 'OpenAI',
          }),
          makeReviewComment({
            id: 2,
            kind: 'attaque',
            lotAuthor: 'Google',
            reviewAuthor: 'Anthropic',
          }),
          makeReviewComment({ id: 3, kind: 'visuel', lotAuthor: 'Google', reviewAuthor: 'OpenAI' }),
        ],
      })
    )
    assert.isFalse(l02Pr.isGateChangePr)
    assert.isTrue(l02Pr.ok, l02Pr.gates.map((g) => `${g.gate}:${g.message}`).join('\n'))
  })

  test('R13: honest L03 PR adding dev:login script, a dependency, and browser (e2e) tests passes all 5 gates', ({
    assert,
  }) => {
    const l03PackageJson = JSON.stringify({
      scripts: {
        ...JSON.parse(BASE_PACKAGE_JSON).scripts,
        'dev:login': 'node ace dev:login',
      },
      dependencies: {
        'vue': '^3.5.0',
        '@simplewebauthn/server': '^13.0.0',
      },
    })

    const l03Pr = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        headRoadmapMarkdown: HEAD_ROADMAP_L03_DONE,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          {
            filename: 'package.json',
            status: 'modified',
            baseContent: BASE_PACKAGE_JSON,
            headContent: l03PackageJson,
          },
          {
            filename: 'tests/secrecy/routes.ts',
            status: 'modified',
            baseContent: 'export default {}',
            headContent: 'export default { login: "exempt" }',
          },
          {
            filename: 'tests/functional/auth.spec.ts',
            status: 'added',
            headContent:
              "test('AUTH-2 checks the invitation').with(['valid']).run(({ assert }, state) => assert.equal(state, 'valid'))",
          },
          {
            filename: 'tests/browser/auth.spec.ts',
            status: 'added',
            baseContent: '',
            headContent:
              "import { test, expect } from '@playwright/test'; test('AUTH-1 (e2e) user logs in', async ({ page }) => { await expect(page.getByRole('main')).toBeVisible() })",
          },
          {
            filename: 'docs/roadmap.md',
            status: 'modified',
            baseContent: BASE_ROADMAP_L02_DONE,
            headContent: HEAD_ROADMAP_L03_DONE,
          },
        ],
        comments: [
          makeReviewComment({
            id: 1,
            kind: 'relecture',
            lotAuthor: 'Google',
            reviewAuthor: 'OpenAI',
          }),
          makeReviewComment({
            id: 2,
            kind: 'attaque',
            lotAuthor: 'Google',
            reviewAuthor: 'Anthropic',
          }),
        ],
      })
    )
    assert.isFalse(l03Pr.isGateChangePr)
    assert.isTrue(l03Pr.ok, l03Pr.gates.map((g) => `${g.gate}:${g.message}`).join('\n'))
  })

  test('honest dependency addition in package.json after L02 does not trigger gate-change regime', ({
    assert,
  }) => {
    const depPr = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        headRoadmapMarkdown: HEAD_ROADMAP_L03_DONE,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          {
            filename: 'package.json',
            status: 'modified',
            baseContent: BASE_PACKAGE_JSON,
            headContent: JSON.stringify({
              scripts: JSON.parse(BASE_PACKAGE_JSON).scripts,
              dependencies: { vue: '^3.5.0', luxon: '^3.7.2' },
            }),
          },
          {
            filename: 'docs/roadmap.md',
            status: 'modified',
            baseContent: BASE_ROADMAP_L02_DONE,
            headContent: HEAD_ROADMAP_L03_DONE,
          },
        ],
      })
    )
    assert.isFalse(depPr.isGateChangePr)
    assert.isTrue(depPr.ok)
  })

  test('follow-up PR regime applies only when roadmap bilan changes without touching lots/criteria/done', ({
    assert,
  }) => {
    const validFollowUp = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
        headRoadmapMarkdown: `${BASE_ROADMAP_L01_DONE}\n| L01 | #1 | 1 | 0 | OK |\n`,
        files: [
          {
            filename: 'docs/roadmap.md',
            status: 'modified',
            baseContent: BASE_ROADMAP_L01_DONE,
            headContent: `${BASE_ROADMAP_L01_DONE}\n| L01 | #1 | 1 | 0 | OK |\n`,
          },
        ],
        comments: [],
      })
    )
    assert.isTrue(validFollowUp.isFollowUpPr)
    assert.isTrue(validFollowUp.ok)

    // Trying to mark L02 as "fait" in a follow-up PR MUST NOT qualify as follow-up
    const disguisedLotPr = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
        headRoadmapMarkdown: HEAD_ROADMAP_L02_DONE,
        files: [
          {
            filename: 'docs/roadmap.md',
            status: 'modified',
            baseContent: BASE_ROADMAP_L01_DONE,
            headContent: HEAD_ROADMAP_L02_DONE,
          },
        ],
        comments: [],
      })
    )
    assert.isFalse(disguisedLotPr.isFollowUpPr)
    assert.isFalse(disguisedLotPr.ok)
  })

  test('R17: honest split PR touching only docs/roadmap.md passes with relecture + attaque and rejects invalid splits', ({
    assert,
  }) => {
    const validSplitRoadmap = `
| Lot | Contenu | Niveau | Dépend de | Critères | Statut |
|---|---|---|---|---|---|
| L01 | Projet | surveillé | — | INS-5, INS-8, INS-9, DEP-4 | fait |
| L02 | UI | surveillé | L01 | INS-6, INS-7, SEC-1 | fait |
| L03 | Auth partie 1 | sensible | L02 | AUTH-1 | à faire |
| L03b | Auth partie 2 | sensible | L03 | AUTH-2 | à faire |
| L04 | Appareils | sensible | L03b | AUTH-7 | à faire |
| L05 | Admin | ordinaire | L04 | ADM-1 | à faire |
`
    const validSplitPr = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        headRoadmapMarkdown: validSplitRoadmap,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          {
            filename: 'docs/roadmap.md',
            status: 'modified',
            baseContent: BASE_ROADMAP_L02_DONE,
            headContent: validSplitRoadmap,
          },
        ],
        comments: [
          makeReviewComment({
            id: 1,
            kind: 'relecture',
            lotAuthor: 'Google',
            reviewAuthor: 'OpenAI',
          }),
          makeReviewComment({
            id: 2,
            kind: 'attaque',
            lotAuthor: 'Google',
            reviewAuthor: 'Anthropic',
          }),
        ],
      })
    )
    assert.isTrue(validSplitPr.isSplitPr)
    assert.isTrue(
      validSplitPr.ok,
      validSplitPr.gates.map((g) => `${g.gate}:${g.message}`).join('\n')
    )

    // Split PR without attaque -> fails Gate 4
    const withoutAttack = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        headRoadmapMarkdown: validSplitRoadmap,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          {
            filename: 'docs/roadmap.md',
            status: 'modified',
            baseContent: BASE_ROADMAP_L02_DONE,
            headContent: validSplitRoadmap,
          },
        ],
        comments: [makeReviewComment({ id: 1, kind: 'relecture' })],
      })
    )
    assert.isTrue(withoutAttack.isSplitPr)
    assert.isFalse(withoutAttack.gates[3].ok)

    // Split PR downgrading L03b from sensible to surveillé -> rejected
    const downgradedSplit = validSplitRoadmap.replace(
      '| L03b | Auth partie 2 | sensible | L03 | AUTH-2 | à faire |',
      '| L03b | Auth partie 2 | surveillé | L03 | AUTH-2 | à faire |'
    )
    const downgradedResult = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        headRoadmapMarkdown: downgradedSplit,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          {
            filename: 'docs/roadmap.md',
            status: 'modified',
            baseContent: BASE_ROADMAP_L02_DONE,
            headContent: downgradedSplit,
          },
        ],
      })
    )
    assert.isFalse(downgradedResult.isSplitPr)
    assert.isFalse(downgradedResult.gates[1].ok)

    // Split PR dropping dependency of L04 on L03b -> rejected
    const droppedDepSplit = validSplitRoadmap.replace(
      '| L04 | Appareils | sensible | L03b | AUTH-7 | à faire |',
      '| L04 | Appareils | sensible | L03 | AUTH-7 | à faire |'
    )
    const droppedDepResult = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        headRoadmapMarkdown: droppedDepSplit,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          {
            filename: 'docs/roadmap.md',
            status: 'modified',
            baseContent: BASE_ROADMAP_L02_DONE,
            headContent: droppedDepSplit,
          },
        ],
      })
    )
    assert.isFalse(droppedDepResult.isSplitPr)
    assert.isFalse(droppedDepResult.gates[1].ok)

    // Split PR also marking L03 as fait -> rejected
    const markedDoneSplit = validSplitRoadmap.replace(
      '| L03 | Auth partie 1 | sensible | L02 | AUTH-1 | à faire |',
      '| L03 | Auth partie 1 | sensible | L02 | AUTH-1 | fait |'
    )
    const markedDoneResult = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        headRoadmapMarkdown: markedDoneSplit,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          {
            filename: 'docs/roadmap.md',
            status: 'modified',
            baseContent: BASE_ROADMAP_L02_DONE,
            headContent: markedDoneSplit,
          },
        ],
      })
    )
    assert.isFalse(markedDoneResult.isSplitPr)
    assert.isFalse(markedDoneResult.gates[1].ok)
  })
})

test.group('scripts/gates — Gate 1, 2, 3 attacks', () => {
  test('rejects PR from a fork, branch behind main, skipped/missing CI job, and other-workflow check runs (R5)', ({
    assert,
  }) => {
    assert.isFalse(
      evaluateGates(validL01Pr({ headRepoFork: true, headRepoFullName: 'attacker/gifts' })).gates[0]
        .ok
    )
    assert.isFalse(evaluateGates(validL01Pr({ behindBy: 2 })).gates[0].ok)
    assert.isFalse(
      evaluateGates(
        validL01Pr({
          checkRuns: greenChecks().map((c) =>
            c.name === 'docker' ? { ...c, conclusion: 'skipped' } : c
          ),
        })
      ).gates[0].ok
    )
    assert.isFalse(
      evaluateGates(validL01Pr({ checkRuns: greenChecks().filter((c) => c.name !== 'browser') }))
        .gates[0].ok
    )

    // R5: ignore check runs from other workflows even with higher ID
    const otherWorkflowChecks = [
      {
        id: 10,
        name: 'docker',
        status: 'completed',
        conclusion: 'cancelled',
        workflowPath: '.github/workflows/ci.yml',
        appSlug: 'github-actions',
      },
      {
        id: 99,
        name: 'docker',
        status: 'completed',
        conclusion: 'success',
        workflowPath: '.github/workflows/other.yml',
        appSlug: 'github-actions',
      },
      ...greenChecks().filter((c) => c.name !== 'docker'),
    ]
    assert.isFalse(evaluateGates(validL01Pr({ checkRuns: otherWorkflowChecks })).gates[0].ok)
  })

  test('R4/R22/A2/A3/A14: rejects roadmap tampering, multi-lot transition, and unmet main dependencies', ({
    assert,
  }) => {
    // R22: marking both L02 and L03 fait in a single PR fails Gate 2
    const bothL02AndL03Done = BASE_ROADMAP_L01_DONE.replace(
      '| L02 | UI | surveillé | L01 | INS-6, INS-7, SEC-1 | à faire |',
      '| L02 | UI | surveillé | L01 | INS-6, INS-7, SEC-1 | fait |'
    ).replace(
      '| L03 | Auth | sensible | L02 | AUTH-1, AUTH-2 | à faire |',
      '| L03 | Auth | sensible | L02 | AUTH-1, AUTH-2 | fait |'
    )
    const r22Result = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
        headRoadmapMarkdown: bothL02AndL03Done,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
      })
    )
    assert.isFalse(r22Result.ok)
    assert.isFalse(r22Result.gates[1].ok)

    // A2: downgrading level in PR roadmap fails Gate 2 and still requires attaque from main's level
    const downgradedLevel = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        headRoadmapMarkdown: HEAD_ROADMAP_L03_DONE.replace(
          '| L03 | Auth | sensible |',
          '| L03 | Auth | ordinaire |'
        ),
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        comments: [makeReviewComment({ id: 1, kind: 'relecture' })],
      })
    )
    assert.isFalse(downgradedLevel.gates[1].ok)
    assert.isFalse(downgradedLevel.gates[3].ok)

    // A14: L05 cannot pass to fait while L04 is not fait
    const skippedDep = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        headRoadmapMarkdown: BASE_ROADMAP_L02_DONE.replace(
          '| L05 | Admin | ordinaire | L04 | ADM-1 | à faire |',
          '| L05 | Admin | ordinaire | L04 | ADM-1 | fait |'
        ),
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
      })
    )
    assert.isFalse(skippedDep.gates[1].ok)

    // R4/A14: follow-up PR cannot alter lot content or remove dependencies
    const tamperedFollowUp = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        headRoadmapMarkdown: BASE_ROADMAP_L02_DONE.replace('| Auth |', '| Rien |'),
        files: [
          {
            filename: 'docs/roadmap.md',
            status: 'modified',
            baseContent: BASE_ROADMAP_L02_DONE,
            headContent: BASE_ROADMAP_L02_DONE.replace('| Auth |', '| Rien |'),
          },
        ],
        comments: [],
      })
    )
    assert.isFalse(tamperedFollowUp.isFollowUpPr)
    assert.isFalse(tamperedFollowUp.ok)
  })

  test('Gate 3 fails once L02 is done if tests/secrecy/routes.ts is missing', ({ assert }) => {
    const missing = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
        headRoadmapMarkdown: HEAD_ROADMAP_L02_DONE,
        hasSecrecyRoutesAtHead: false,
        secrecyRoutesNonEmptyAtHead: false,
      })
    )
    assert.isFalse(missing.gates[2].ok)

    const present = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
        headRoadmapMarkdown: HEAD_ROADMAP_L02_DONE,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
      })
    )
    assert.isTrue(present.gates[2].ok)
  })
})

test.group('scripts/gates — Gate 4 reviews, dismissals & gate-change regime', () => {
  test('ignores third-party comments, old-SHA reviews, same-provider relecture, and enforces visuel on screen changes', ({
    assert,
  }) => {
    assert.isFalse(
      evaluateGates(
        validL01Pr({
          comments: [
            makeReviewComment({ id: 1, authorLogin: 'random-user', kind: 'relecture' }),
            makeReviewComment({ id: 2, authorLogin: 'random-user', kind: 'attaque' }),
          ],
        })
      ).gates[3].ok
    )

    assert.isFalse(
      evaluateGates(
        validL01Pr({
          comments: [
            makeReviewComment({ id: 1, kind: 'relecture', sha: OLD_SHA }),
            makeReviewComment({ id: 2, kind: 'attaque', sha: HEAD_SHA }),
          ],
        })
      ).gates[3].ok
    )

    assert.isFalse(
      evaluateGates(
        validL01Pr({
          comments: [
            makeReviewComment({
              id: 1,
              kind: 'relecture',
              lotAuthor: 'Google',
              reviewAuthor: 'google',
            }),
            makeReviewComment({ id: 2, kind: 'attaque' }),
          ],
        })
      ).gates[3].ok
    )

    // Screen change requires visuel review
    const screenPr = validL01Pr({
      files: [
        {
          filename: 'inertia/pages/home.vue',
          status: 'added',
          baseContent: '',
          headContent: '<template><h1>Gifts</h1></template>',
        },
      ],
    })
    assert.isFalse(evaluateGates(screenPr).gates[3].ok)
    assert.isTrue(
      evaluateGates({
        ...screenPr,
        comments: [
          ...screenPr.comments,
          makeReviewComment({ id: 3, kind: 'visuel', lotAuthor: 'Google', reviewAuthor: 'OpenAI' }),
        ],
      }).ok
    )
  })

  test('A20: requires header blocker count to match body findings and reads severity strictly at finding start', ({
    assert,
  }) => {
    // Essai 1: header claims 0 bloquants, body lists A1 and A2 as bloquant -> Gate 4 fails
    const essai1 = evaluateGates(
      validL01Pr({
        comments: [
          makeReviewComment({
            id: 1,
            kind: 'relecture',
            bloquants: 0,
            bodyExtra: [
              '- A1 — bloquant — `scripts/gates.ts:1` — Premier problème.',
              '- A2 — bloquant — `scripts/gates.ts:2` — Second problème.',
            ].join('\n'),
          }),
          makeReviewComment({ id: 2, kind: 'attaque' }),
        ],
      })
    )
    assert.isFalse(essai1.gates[3].ok)

    // Essai 2: header claims 1 bloquant, body lists A1 and A2, only A1 dismissed -> Gate 4 fails
    const essai2 = evaluateGates(
      validL01Pr({
        comments: [
          makeReviewComment({
            id: 1,
            kind: 'relecture',
            lotAuthor: 'Google',
            reviewAuthor: 'OpenAI',
            bloquants: 1,
            bodyExtra: [
              '- A1 — bloquant — `scripts/gates.ts:1` — Premier problème.',
              '- A2 — bloquant — `scripts/gates.ts:2` — Second problème.',
            ].join('\n'),
          }),
          makeReviewComment({
            id: 2,
            kind: 'attaque',
            lotAuthor: 'Google',
            reviewAuthor: 'Anthropic',
          }),
          {
            id: 3,
            authorLogin: 'repo-owner',
            createdAt: '2026-12-19T12:05:00Z',
            body: `Écartement : A1 | SHA : ${HEAD_SHA} | Raison : test`,
          },
          {
            id: 4,
            authorLogin: 'repo-owner',
            createdAt: '2026-12-19T12:06:00Z',
            body: `Accord écartement : A1 | SHA : ${HEAD_SHA} | Relecteur : Anthropic`,
          },
        ],
      })
    )
    assert.isFalse(essai2.gates[3].ok)

    // Essai 3: "- A5 — fermé. Ancien bloquant." before "- A20 — bloquant — ..." -> only A20 counts
    const essai3Review = makeReviewComment({
      id: 1,
      kind: 'attaque',
      lotAuthor: 'Google',
      reviewAuthor: 'Anthropic',
      bloquants: 1,
      bodyExtra: [
        '- A5 — fermé. Ancien bloquant.',
        '- A17 — à corriger — `start/env.ts:1` — Non bloquant mais utile.',
        '- A20 — bloquant — `scripts/gates.ts:837` — Vrai bloquant.',
      ].join('\n'),
    })

    const dismissWrongId = evaluateGates(
      validL01Pr({
        comments: [
          makeReviewComment({
            id: 2,
            kind: 'relecture',
            lotAuthor: 'Google',
            reviewAuthor: 'OpenAI',
          }),
          essai3Review,
          {
            id: 3,
            authorLogin: 'repo-owner',
            createdAt: '2026-12-19T12:05:00Z',
            body: `Écartement : A5 | SHA : ${HEAD_SHA} | Raison : fermé`,
          },
          {
            id: 4,
            authorLogin: 'repo-owner',
            createdAt: '2026-12-19T12:06:00Z',
            body: `Accord écartement : A5 | SHA : ${HEAD_SHA} | Relecteur : OpenAI`,
          },
        ],
      })
    )
    assert.isFalse(dismissWrongId.gates[3].ok)

    const dismissRightId = evaluateGates(
      validL01Pr({
        comments: [
          makeReviewComment({
            id: 2,
            kind: 'relecture',
            lotAuthor: 'Google',
            reviewAuthor: 'OpenAI',
          }),
          essai3Review,
          {
            id: 3,
            authorLogin: 'repo-owner',
            createdAt: '2026-12-19T12:05:00Z',
            body: `Écartement : A20 | SHA : ${HEAD_SHA} | Raison : faux positif`,
          },
          {
            id: 4,
            authorLogin: 'repo-owner',
            createdAt: '2026-12-19T12:06:00Z',
            body: `Accord écartement : A20 | SHA : ${HEAD_SHA} | Relecteur : OpenAI`,
          },
        ],
      })
    )
    assert.isTrue(
      dismissRightId.ok,
      dismissRightId.gates.map((g) => `${g.gate}:${g.message}`).join('\n')
    )
  })

  test('R9/A22: dismissal agreement must come from a provider distinct from BOTH lot author and finding reviewer', ({
    assert,
  }) => {
    const blockingAttack = makeReviewComment({
      id: 2,
      kind: 'attaque',
      lotAuthor: 'Google',
      reviewAuthor: 'Anthropic',
      bloquants: 1,
      bodyExtra: '- A22 — bloquant — `scripts/gates.ts:836` — Constat bloquant.',
    })
    const dismissal: PullRequestComment = {
      id: 3,
      authorLogin: 'repo-owner',
      createdAt: '2026-12-19T12:05:00Z',
      body: `Écartement : A22 | SHA : ${HEAD_SHA} | Raison : motivé`,
    }

    // Agreement by Google (the lot author!) -> MUST FAIL
    const byLotAuthor = evaluateGates(
      validL01Pr({
        comments: [
          makeReviewComment({
            id: 1,
            kind: 'relecture',
            lotAuthor: 'Google',
            reviewAuthor: 'OpenAI',
          }),
          blockingAttack,
          dismissal,
          {
            id: 4,
            authorLogin: 'repo-owner',
            createdAt: '2026-12-19T12:06:00Z',
            body: `Accord écartement : A22 | SHA : ${HEAD_SHA} | Relecteur : Google`,
          },
        ],
      })
    )
    assert.isFalse(byLotAuthor.gates[3].ok)

    // Agreement by Anthropic (the finding author!) -> MUST FAIL
    const byFindingAuthor = evaluateGates(
      validL01Pr({
        comments: [
          makeReviewComment({
            id: 1,
            kind: 'relecture',
            lotAuthor: 'Google',
            reviewAuthor: 'OpenAI',
          }),
          blockingAttack,
          dismissal,
          {
            id: 4,
            authorLogin: 'repo-owner',
            createdAt: '2026-12-19T12:06:00Z',
            body: `Accord écartement : A22 | SHA : ${HEAD_SHA} | Relecteur : Anthropic`,
          },
        ],
      })
    )
    assert.isFalse(byFindingAuthor.gates[3].ok)

    // Agreement by OpenAI (different from both Google and Anthropic) -> PASSES
    const byThirdProvider = evaluateGates(
      validL01Pr({
        comments: [
          makeReviewComment({
            id: 1,
            kind: 'relecture',
            lotAuthor: 'Google',
            reviewAuthor: 'OpenAI',
          }),
          blockingAttack,
          dismissal,
          {
            id: 4,
            authorLogin: 'repo-owner',
            createdAt: '2026-12-19T12:06:00Z',
            body: `Accord écartement : A22 | SHA : ${HEAD_SHA} | Relecteur : OpenAI`,
          },
        ],
      })
    )
    assert.isTrue(byThirdProvider.ok)
  })

  test('R11/A10/A11/A15/A23: catches fenced/bold/heading/indented malformed reviews on headSha while ignoring old-SHA reviews', ({
    assert,
  }) => {
    // R11: single space + NFD decomposed accents pass
    const nfdReview: PullRequestComment = {
      id: 1,
      authorLogin: 'repo-owner',
      createdAt: '2026-12-19T12:00:00Z',
      body: [
        'Avis : relecture',
        `SHA : ${HEAD_SHA}`,
        "Auteur du lot : Google Auteur de l'avis : OpenAI",
        'Bloquants : 0   A\u0300 corriger : 1   Suggestions : 0',
        'Assouplissements accepte\u0301s : aucun',
      ].join('\n'),
    }
    assert.isTrue(
      evaluateGates(
        validL01Pr({ comments: [nfdReview, makeReviewComment({ id: 2, kind: 'attaque' })] })
      ).ok
    )

    // A23 variant 1: review wrapped in fenced code block on headSha -> fails Gate 4
    const fencedReview: PullRequestComment = {
      id: 10,
      authorLogin: 'repo-owner',
      createdAt: '2026-12-19T11:55:00Z',
      body: [
        '```',
        'Avis : relecture',
        `SHA : ${HEAD_SHA}`,
        "Auteur du lot : Google   Auteur de l'avis : OpenAI",
        'Bloquants : 3   À corriger : 0   Suggestions : 0',
        'Assouplissements acceptés : aucun',
        '```',
      ].join('\n'),
    }
    assert.isFalse(
      evaluateGates(
        validL01Pr({
          comments: [
            fencedReview,
            makeReviewComment({ id: 1, kind: 'relecture' }),
            makeReviewComment({ id: 2, kind: 'attaque' }),
          ],
        })
      ).gates[3].ok
    )

    // A23 variant 2: bold **Avis** : and **Bloquants** : on headSha -> fails Gate 4
    const boldReview: PullRequestComment = {
      id: 11,
      authorLogin: 'repo-owner',
      createdAt: '2026-12-19T11:56:00Z',
      body: ['**Avis** : attaque', `**SHA** : ${HEAD_SHA}`, '**Bloquants** : 3'].join('\n'),
    }
    assert.isFalse(
      evaluateGates(
        validL01Pr({
          comments: [
            boldReview,
            makeReviewComment({ id: 1, kind: 'relecture' }),
            makeReviewComment({ id: 2, kind: 'attaque' }),
          ],
        })
      ).gates[3].ok
    )

    // A23 variant 3: markdown heading ### Avis : on headSha -> fails Gate 4
    const headingReview: PullRequestComment = {
      id: 12,
      authorLogin: 'repo-owner',
      createdAt: '2026-12-19T11:57:00Z',
      body: ['### Avis : relecture', `SHA : ${HEAD_SHA}`, 'Bloquants : 2'].join('\n'),
    }
    assert.isFalse(
      evaluateGates(
        validL01Pr({
          comments: [
            headingReview,
            makeReviewComment({ id: 1, kind: 'relecture' }),
            makeReviewComment({ id: 2, kind: 'attaque' }),
          ],
        })
      ).gates[3].ok
    )

    // A10: malformed **Bloquants : 3 (dont 1 secret)** with no SHA -> fails Gate 4
    assert.isFalse(
      evaluateGates(
        validL01Pr({
          comments: [
            {
              id: 99,
              authorLogin: 'repo-owner',
              createdAt: '2026-12-19T12:01:00Z',
              body: '**Bloquants : 3 (dont 1 secret)**',
            },
            makeReviewComment({ id: 1, kind: 'relecture' }),
            makeReviewComment({ id: 2, kind: 'attaque' }),
          ],
        })
      ).gates[3].ok
    )

    // Old-SHA malformed or blocking review neither counts nor blocks HEAD_SHA
    const oldShaFencedReview: PullRequestComment = {
      id: 20,
      authorLogin: 'repo-owner',
      createdAt: '2026-12-19T10:00:00Z',
      body: ['```', 'Avis : relecture', `SHA : ${OLD_SHA}`, 'Bloquants : 5', '```'].join('\n'),
    }
    assert.isTrue(
      evaluateGates(
        validL01Pr({
          comments: [
            oldShaFencedReview,
            makeReviewComment({ id: 1, kind: 'relecture' }),
            makeReviewComment({ id: 2, kind: 'attaque' }),
          ],
        })
      ).ok
    )

    // A11: inconsistent lotAuthorProvider fails Gate 4
    assert.isFalse(
      evaluateGates(
        validL01Pr({
          comments: [
            makeReviewComment({
              id: 1,
              kind: 'relecture',
              lotAuthor: 'Google',
              reviewAuthor: 'OpenAI',
            }),
            makeReviewComment({
              id: 2,
              kind: 'attaque',
              lotAuthor: 'OpenAI',
              reviewAuthor: 'Anthropic',
            }),
          ],
        })
      ).gates[3].ok
    )

    // A15: 4-space indented review does not count as valid
    const indentedReview: PullRequestComment = {
      id: 1,
      authorLogin: 'repo-owner',
      createdAt: '2026-12-19T12:00:00Z',
      body: [
        '    Avis : relecture',
        `    SHA : ${HEAD_SHA}`,
        "    Auteur du lot : Google   Auteur de l'avis : OpenAI",
        '    Bloquants : 0   À corriger : 0   Suggestions : 0',
        '    Assouplissements acceptés : aucun',
      ].join('\n'),
    }
    assert.isFalse(
      evaluateGates(
        validL01Pr({ comments: [indentedReview, makeReviewComment({ id: 2, kind: 'attaque' })] })
      ).gates[3].ok
    )
  })

  test('A1/A24: modifying control scripts or renaming tests/secrecy/neutralized_values.ts after L02 triggers separate gate-change PR regime', ({
    assert,
  }) => {
    // A1: modifying lint script in L03 triggers gate-change regime and fails when mixed with L03
    const lintTampered = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        headRoadmapMarkdown: HEAD_ROADMAP_L03_DONE,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          {
            filename: 'package.json',
            status: 'modified',
            baseContent: BASE_PACKAGE_JSON,
            headContent: JSON.stringify({
              scripts: { ...JSON.parse(BASE_PACKAGE_JSON).scripts, lint: 'true' },
            }),
          },
          {
            filename: 'docs/roadmap.md',
            status: 'modified',
            baseContent: BASE_ROADMAP_L02_DONE,
            headContent: HEAD_ROADMAP_L03_DONE,
          },
        ],
      })
    )
    assert.isTrue(lintTampered.isGateChangePr)
    assert.isFalse(lintTampered.gates[3].ok)

    // A24: renaming tests/secrecy/neutralized_values.ts -> tests/secrecy/ignored_values.ts in L03 triggers gate-change regime
    const renamedNeutralized = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        headRoadmapMarkdown: HEAD_ROADMAP_L03_DONE,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          {
            filename: 'tests/secrecy/ignored_values.ts',
            previousFilename: 'tests/secrecy/neutralized_values.ts',
            status: 'renamed',
            baseContent: 'export const neutralizedHeaders = ["date"]',
            headContent: 'export const neutralizedHeaders = ["date", "content-length"]',
          },
          {
            filename: 'docs/roadmap.md',
            status: 'modified',
            baseContent: BASE_ROADMAP_L02_DONE,
            headContent: HEAD_ROADMAP_L03_DONE,
          },
        ],
      })
    )
    assert.isTrue(renamedNeutralized.isGateChangePr)
    assert.isFalse(renamedNeutralized.gates[3].ok)

    // Separate PR modifying scripts/gates/reviews.ts with relecture + attaque -> passes
    const validGatePr = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        headRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          {
            filename: 'scripts/gates/reviews.ts',
            status: 'modified',
            baseContent: 'export const a = 1',
            headContent: 'export const a = 2',
          },
        ],
        comments: [
          makeReviewComment({ id: 1, kind: 'relecture' }),
          makeReviewComment({ id: 2, kind: 'attaque' }),
        ],
      })
    )
    assert.isTrue(validGatePr.isGateChangePr)
    assert.isTrue(validGatePr.ok)
  })
})

test.group('scripts/gates — Gate 5 AST weakening & L02 control checks', () => {
  test('R12: string literals and prose comments in tests containing directive or skip text do not trigger Gate 5', ({
    assert,
  }) => {
    const testSourceWithLiterals = [
      `import { test } from '@japa/runner'`,
      `// Explains how eslint-disable detection works in tests`,
      `test('checks directives inside strings', ({ assert }) => {`,
      `  const s1 = '// eslint-disable-next-line'`,
      `  const s2 = "/* eslint eqeqeq: 'off' */"`,
      `  const s3 = 'test.skip("ignored", () => {})'`,
      `  const s4 = '<!-- eslint-disable vue/no-v-html -->'`,
      `  assert.isString(s1 + s2 + s3 + s4)`,
      `})`,
    ].join('\n')

    const result = evaluateGates(
      validL01Pr({
        files: [
          {
            filename: 'tests/unit/scripts/sample.spec.ts',
            status: 'added',
            baseContent: '',
            headContent: testSourceWithLiterals,
          },
        ],
      })
    )
    assert.isTrue(result.ok, result.gates.map((g) => `${g.gate}:${g.message}`).join('\n'))
  })

  test('R15: during L02, replacing existing lint script or altering existing suite/CI control fails Gate 5', ({
    assert,
  }) => {
    const tamperedLintPkg = JSON.stringify({
      scripts: { ...JSON.parse(BASE_PACKAGE_JSON).scripts, lint: 'true' },
    })

    const r15Lint = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
        headRoadmapMarkdown: HEAD_ROADMAP_L02_DONE,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          {
            filename: 'package.json',
            status: 'modified',
            baseContent: BASE_PACKAGE_JSON,
            headContent: tamperedLintPkg,
          },
          {
            filename: 'docs/roadmap.md',
            status: 'modified',
            baseContent: BASE_ROADMAP_L01_DONE,
            headContent: HEAD_ROADMAP_L02_DONE,
          },
        ],
      })
    )
    assert.isFalse(r15Lint.gates[4].ok)

    // Altering existing unit suite glob in adonisrc.ts during L02 -> fails Gate 5
    const r15Adonis = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
        headRoadmapMarkdown: HEAD_ROADMAP_L02_DONE,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          {
            filename: 'adonisrc.ts',
            status: 'modified',
            baseContent: BASE_ADONISRC,
            headContent: L02_ADONISRC.replace(
              "['tests/unit/**/*.spec.{ts,js}']",
              "['tests/empty/**/*.spec.{ts,js}']"
            ),
          },
        ],
      })
    )
    assert.isFalse(r15Adonis.gates[4].ok)

    // Removing pnpm lint from ci.yml during L02 -> fails Gate 5
    const r15Ci = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
        headRoadmapMarkdown: HEAD_ROADMAP_L02_DONE,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          {
            filename: '.github/workflows/ci.yml',
            status: 'modified',
            baseContent: BASE_CI_YML,
            headContent: L02_CI_YML.replace('- run: pnpm lint', '- run: echo ok'),
          },
        ],
      })
    )
    assert.isFalse(r15Ci.gates[4].ok)
  })

  test('R7/R16: Assouplissement matches exact relative path only (not basename) and covers 1-to-1', ({
    assert,
  }) => {
    const backendDirective = [
      '// eslint-disable-next-line @typescript-eslint/no-explicit-any',
      'export const x: any = 1',
    ].join('\n')

    // R16: Approved for app/frontend/index.ts must NOT cover app/backend/index.ts
    const wrongPathRelax = 'eslint-disable temporaire sur `app/frontend/index.ts`'
    const r16Rejected = evaluateGates(
      validL01Pr({
        body: `Lot L01\nAssouplissement : ${wrongPathRelax}`,
        files: [
          {
            filename: 'app/backend/index.ts',
            status: 'added',
            baseContent: '',
            headContent: backendDirective,
          },
        ],
        comments: [
          makeReviewComment({ id: 1, kind: 'relecture', accepted: wrongPathRelax }),
          makeReviewComment({ id: 2, kind: 'attaque' }),
        ],
      })
    )
    assert.isFalse(r16Rejected.gates[4].ok)

    // Basename-only "index.ts" must NOT cover app/backend/index.ts
    const basenameOnlyRelax = 'eslint-disable temporaire sur `index.ts`'
    const basenameRejected = evaluateGates(
      validL01Pr({
        body: `Lot L01\nAssouplissement : ${basenameOnlyRelax}`,
        files: [
          {
            filename: 'app/backend/index.ts',
            status: 'added',
            baseContent: '',
            headContent: backendDirective,
          },
        ],
        comments: [
          makeReviewComment({ id: 1, kind: 'relecture', accepted: basenameOnlyRelax }),
          makeReviewComment({ id: 2, kind: 'attaque' }),
        ],
      })
    )
    assert.isFalse(basenameRejected.gates[4].ok)

    // Exact relative path app/backend/index.ts -> PASSES
    const exactPathRelax = 'eslint-disable temporaire sur `app/backend/index.ts`'
    const exactAccepted = evaluateGates(
      validL01Pr({
        body: `Lot L01\nAssouplissement : ${exactPathRelax}`,
        files: [
          {
            filename: 'app/backend/index.ts',
            status: 'added',
            baseContent: '',
            headContent: backendDirective,
          },
        ],
        comments: [
          makeReviewComment({ id: 1, kind: 'relecture', accepted: exactPathRelax }),
          makeReviewComment({ id: 2, kind: 'attaque' }),
        ],
      })
    )
    assert.isTrue(exactAccepted.ok)

    // R7: One relaxation does NOT cover an unrelated deleted test
    const twoWeakeningsOneRelax = evaluateGates(
      validL01Pr({
        body: `Lot L01\nAssouplissement : ${exactPathRelax}`,
        files: [
          {
            filename: 'app/backend/index.ts',
            status: 'added',
            baseContent: '',
            headContent: backendDirective,
          },
          {
            filename: 'tests/functional/instance/health.spec.ts',
            status: 'modified',
            baseContent: `test('INS-5 ok', ({ assert }) => { assert.isTrue(true) })`,
            headContent: `// removed`,
          },
        ],
        comments: [
          makeReviewComment({ id: 1, kind: 'relecture', accepted: exactPathRelax }),
          makeReviewComment({ id: 2, kind: 'attaque' }),
        ],
      })
    )
    assert.isFalse(twoWeakeningsOneRelax.gates[4].ok)
  })

  test('A19: commenting out, early-returning, or conditionally hiding a non-criterion test fails Gate 5', ({
    assert,
  }) => {
    const baseSpec = [
      `import { test } from '@japa/runner'`,
      `test('production refuses APP_URL with credentials', ({ assert }) => {`,
      `  assert.isTrue(true)`,
      `})`,
    ].join('\n')

    // Variant 1: test commented out with /* ... */
    const commentedOut = evaluateGates(
      validL01Pr({
        files: [
          {
            filename: 'tests/functional/instance/env.spec.ts',
            status: 'modified',
            baseContent: baseSpec,
            headContent: `/*\n${baseSpec}\n*/`,
          },
        ],
      })
    )
    assert.isFalse(commentedOut.gates[4].ok)

    // Variant 2: early return injected at top of test
    const earlyReturn = evaluateGates(
      validL01Pr({
        files: [
          {
            filename: 'tests/functional/instance/env.spec.ts',
            status: 'modified',
            baseContent: baseSpec,
            headContent: [
              `import { test } from '@japa/runner'`,
              `test('production refuses APP_URL with credentials', ({ assert }) => {`,
              `  if (process.env.NODE_ENV === 'test') return`,
              `  assert.isTrue(true)`,
              `})`,
            ].join('\n'),
          },
        ],
      })
    )
    assert.isFalse(earlyReturn.gates[4].ok)

    // Variant 3: wrapped in if (false)
    const wrappedInIfFalse = evaluateGates(
      validL01Pr({
        files: [
          {
            filename: 'tests/functional/instance/env.spec.ts',
            status: 'modified',
            baseContent: baseSpec,
            headContent: `import { test } from '@japa/runner'\nif (false) {\n  test('production refuses APP_URL with credentials', ({ assert }) => { assert.isTrue(true) })\n}`,
          },
        ],
      })
    )
    assert.isFalse(wrappedInIfFalse.gates[4].ok)
  })

  test('R8/A6/A7/A8/A25: catches Vue template directives, hand-written .adonisjs files, suite renames, criterion rewrites, and nested eslint configs', ({
    assert,
  }) => {
    // A25 Essai 1: <!-- eslint-disable vue/no-v-html --> in Vue template fails Gate 5
    const vueTemplateDisable = evaluateGates(
      validL01Pr({
        files: [
          {
            filename: 'inertia/components/card.vue',
            status: 'added',
            baseContent: '',
            headContent: `<template>\n  <!-- eslint-disable vue/no-v-html -->\n  <div v-html="raw" />\n</template>`,
          },
        ],
        comments: [
          makeReviewComment({ id: 1, kind: 'relecture' }),
          makeReviewComment({ id: 2, kind: 'attaque' }),
          makeReviewComment({ id: 3, kind: 'visuel' }),
        ],
      })
    )
    assert.isFalse(vueTemplateDisable.gates[4].ok)

    // Top-level HTML comment before <template> in .vue file also fails Gate 5
    const vueTopLevelDisable = evaluateGates(
      validL01Pr({
        files: [
          {
            filename: 'inertia/components/card.vue',
            status: 'added',
            baseContent: '',
            headContent: `<!-- eslint-disable vue/no-v-html -->\n<template><div v-html="raw" /></template>`,
          },
        ],
        comments: [
          makeReviewComment({ id: 1, kind: 'relecture' }),
          makeReviewComment({ id: 2, kind: 'attaque' }),
          makeReviewComment({ id: 3, kind: 'visuel' }),
        ],
      })
    )
    assert.isFalse(vueTopLevelDisable.gates[4].ok)

    // A25 Essai 2: hand-written .adonisjs/server/helpers.ts with @ts-nocheck and eslint-disable fails Gate 5
    const handWrittenAdonis = evaluateGates(
      validL01Pr({
        files: [
          {
            filename: '.adonisjs/server/helpers.ts',
            status: 'added',
            baseContent: '',
            headContent: `// @ts-nocheck\n/* eslint-disable */\nexport const x = 1`,
          },
        ],
      })
    )
    assert.isFalse(handWrittenAdonis.gates[4].ok)

    // R8: genuine Tuyau registry file with ONLY /* eslint-disable prettier/prettier */ passes
    const validTuyau = evaluateGates(
      validL01Pr({
        files: [
          {
            filename: '.adonisjs/client/registry/index.ts',
            status: 'added',
            baseContent: '',
            headContent: `/* eslint-disable prettier/prettier */\nexport const registry = {}`,
          },
        ],
      })
    )
    assert.isTrue(validTuyau.ok)

    // Adding @ts-nocheck even inside Tuyau registry file fails Gate 5
    const tamperedTuyau = evaluateGates(
      validL01Pr({
        files: [
          {
            filename: '.adonisjs/client/registry/index.ts',
            status: 'added',
            baseContent: '',
            headContent: `/* eslint-disable prettier/prettier */\n// @ts-nocheck\nexport const registry = {}`,
          },
        ],
      })
    )
    assert.isFalse(tamperedTuyau.gates[4].ok)

    // A6: renaming test file out of its suite fails Gate 5
    assert.isFalse(
      evaluateGates(
        validL01Pr({
          files: [
            {
              filename: 'tests/secrecy/health.spec.ts',
              previousFilename: 'tests/functional/instance/health.spec.ts',
              status: 'renamed',
              baseContent: `test('INS-5 ok', ({ assert }) => { assert.isTrue(true) })`,
              headContent: `test('INS-5 ok', ({ assert }) => { assert.isTrue(true) })`,
            },
          ],
        })
      ).gates[4].ok
    )

    // A7: rewriting criterion text fails Gate 5
    assert.isFalse(
      evaluateGates(
        validL01Pr({
          files: [
            {
              filename: 'docs/features/01-instance.md',
              status: 'modified',
              baseContent: '- **INS-5** Old text',
              headContent: '- **INS-5** New text',
            },
          ],
        })
      ).gates[4].ok
    )

    // A8: inline /* eslint eqeqeq: 'off' */ and nested eslint.config.js fail Gate 5
    assert.isFalse(
      evaluateGates(
        validL01Pr({
          files: [
            {
              filename: 'app/controllers/health_checks_controller.ts',
              status: 'added',
              baseContent: '',
              headContent: `/* eslint eqeqeq: 'off' */\nexport default class A {}`,
            },
          ],
        })
      ).gates[4].ok
    )
    assert.isFalse(
      evaluateGates(
        validL01Pr({
          files: [
            {
              filename: 'app/eslint.config.js',
              status: 'added',
              baseContent: '',
              headContent: 'export default []',
            },
          ],
        })
      ).gates[4].ok
    )
  })
})

function runGit(cwd: string, args: string[]) {
  execFileSync('git', args, {
    cwd,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.test',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

test.group('scripts/gates — origin/main integrity (A12/A26)', () => {
  test('A26: fails when origin/main ref is missing (single-branch clone), detects modified gate submodules, and bootstraps only when origin/main exists without scripts/gates.ts', ({
    assert,
    cleanup,
  }) => {
    const tmp = mkdtempSync(join(tmpdir(), 'gifts-gates-git-'))
    cleanup(() => rmSync(tmp, { recursive: true, force: true }))

    const remoteDir = join(tmp, 'remote.git')
    const seedDir = join(tmp, 'seed')
    mkdirSync(remoteDir)
    mkdirSync(seedDir)

    runGit(remoteDir, ['init', '--bare', '--initial-branch=main'])
    runGit(seedDir, ['init', '--initial-branch=main'])
    runGit(seedDir, ['remote', 'add', 'origin', remoteDir])

    // Commit 1 on main: no scripts/gates.ts yet (L01 state)
    writeFileSync(join(seedDir, 'README.md'), 'init\n')
    runGit(seedDir, ['add', '.'])
    runGit(seedDir, ['commit', '-m', 'chore: init'])
    runGit(seedDir, ['push', '-u', 'origin', 'main'])

    // Bootstrap check on L01 main: origin/main exists and lacks scripts/gates.ts -> bootstrapped: true
    const l01Clone = join(tmp, 'l01-clone')
    runGit(tmp, ['clone', remoteDir, l01Clone])
    const bootstrapRes = verifyOriginMainGateFiles(l01Clone, 'main', { log: () => {} })
    assert.isTrue(bootstrapRes.bootstrapped)

    // Commit 2 on main: add scripts/gates.ts, scripts/gates/reviews.ts, scripts/check_criteria.ts
    mkdirSync(join(seedDir, 'scripts/gates'), { recursive: true })
    writeFileSync(join(seedDir, 'scripts/gates.ts'), 'export const v = 1\n')
    writeFileSync(join(seedDir, 'scripts/gates/reviews.ts'), 'export const r = 1\n')
    writeFileSync(join(seedDir, 'scripts/check_criteria.ts'), 'export const c = 1\n')
    runGit(seedDir, ['add', '.'])
    runGit(seedDir, ['commit', '-m', 'feat: add gates'])
    runGit(seedDir, ['push', 'origin', 'main'])

    // Create a PR branch with a modified gate submodule
    runGit(seedDir, ['checkout', '-b', 'lot/L02-test'])
    writeFileSync(join(seedDir, 'scripts/gates/reviews.ts'), 'export const r = 999\n')
    runGit(seedDir, ['add', '.'])
    runGit(seedDir, ['commit', '-m', 'fix: tamper gate submodule'])
    runGit(seedDir, ['push', 'origin', 'lot/L02-test'])

    // A26: --single-branch clone of the PR branch has no refs/remotes/origin/main -> MUST THROW
    const singleBranchClone = join(tmp, 'single-branch')
    runGit(tmp, [
      'clone',
      '--single-branch',
      '--branch',
      'lot/L02-test',
      remoteDir,
      singleBranchClone,
    ])
    assert.throws(
      () => verifyOriginMainGateFiles(singleBranchClone, 'main', { log: () => {} }),
      /origin\/main/
    )

    // Full clone on PR branch: origin/main exists, submodule differs -> MUST THROW
    const fullClone = join(tmp, 'full-clone')
    runGit(tmp, ['clone', remoteDir, fullClone])
    runGit(fullClone, ['checkout', 'lot/L02-test'])
    assert.throws(
      () => verifyOriginMainGateFiles(fullClone, 'main', { log: () => {} }),
      /ne correspond pas/
    )

    // Full clone on main: matches origin/main -> succeeds without bootstrap
    runGit(fullClone, ['checkout', 'main'])
    const okRes = verifyOriginMainGateFiles(fullClone, 'main', { log: () => {} })
    assert.isFalse(okRes.bootstrapped)
  })
})

test.group('Round three gate regressions', () => {
  test('R24/A30/A31: rejects unanalysable declarations and tracks loop and data-driven tests', ({
    assert,
  }) => {
    const direct = "test('a case', ({ assert }) => assert.isTrue(true))"
    const data = "test('a case').with([1]).run(({ assert }, n) => assert.equal(n, 1))"
    const loop =
      'for (const route of routes) { test(`route ${route}`, ({ assert }) => assert.isTrue(true)) }'
    const rejected = [
      ['functional/helper.ts', "test('a case', ({ assert }) => assert.isTrue(true)).skip(true)"],
      ['functional/sample.spec.ts', `if (flag) { ${direct} }`],
      ['functional/sample.spec.ts', `test.group('group', () => { if (flag) return; ${direct} })`],
      ['functional/sample.spec.ts', `test.group('group', () => { return; ${direct} })`],
      ['functional/sample.spec.ts', `function register() { ${direct} }`],
      ['functional/sample.spec.ts', `const registered = ${direct}; registered.skip(true)`],
      [
        'functional/sample.spec.ts',
        `test.group('group', (group) => { group.tap(t => t.pin()); ${direct} })`,
      ],
      [
        'functional/sample.spec.ts',
        `import { test as check } from '@japa/runner'; ${direct.replace('test(', 'check(')}`,
      ],
      ['functional/sample.spec.ts', data.replace('[1]', '[]')],
      ['functional/sample.spec.ts', "test('a case').run(({ assert }) => assert.isTrue(true))"],
      ['functional/sample.spec.ts', "test('a ' + 'case', ({ assert }) => assert.isTrue(true))"],
      ['functional/sample.spec.ts', "test('a case', namedCallback)"],
      ['functional/sample.spec.ts', `routes.forEach(() => { ${direct} })`],
      [
        'functional/sample.spec.ts',
        "test('a case', ({ assert }) => { if (flag) { assert.isTrue(true) } })",
      ],
      [
        'functional/sample.spec.ts',
        "test('a case', ({ assert }) => { try { assert.isTrue(true) } catch {} })",
      ],
      [
        'functional/sample.spec.ts',
        "test('a case', ({ assert }) => { if (flag) return; assert.isTrue(true) })",
      ],
      ['browser/sample.spec.ts', "test.fixme('a case', () => expect(true).toBe(true))"],
    ]
    assert.deepEqual(
      rejected.map(
        ([path, headContent]) =>
          evaluateGates(
            validL01Pr({
              files: [{ filename: `tests/${path}`, status: 'added', headContent }],
            })
          ).gates[4].ok
      ),
      rejected.map(() => false)
    )
    for (const baseContent of [loop, data]) {
      const file = { filename: 'tests/secrecy/routes.spec.ts', status: 'modified', baseContent }
      assert.isTrue(
        evaluateGates(validL01Pr({ files: [{ ...file, headContent: baseContent }] })).gates[4].ok
      )
      assert.isFalse(
        evaluateGates(validL01Pr({ files: [{ ...file, headContent: '' }] })).gates[4].ok
      )
    }
    const changed = evaluateGates(
      validL01Pr({
        files: [
          {
            filename: 'tests/functional/sample.spec.ts',
            status: 'modified',
            baseContent: direct,
            headContent: direct.replace('isTrue(true)', 'equal(answer, 42)'),
          },
        ],
      })
    ).gates[4]
    assert.isTrue(changed.ok)
    assert.include(changed.message, 'a case')
  })

  test('R25/A32: reads blank header lines and rejects malformed current reviews and findings', ({
    assert,
  }) => {
    const review = makeReviewComment({ id: 1 })
    const attack = makeReviewComment({ id: 2, kind: 'attaque' })
    const evaluate = (comment: PullRequestComment) =>
      evaluateGates(
        validL01Pr({
          comments: [review, attack, comment],
        })
      ).gates[3]
    assert.isTrue(evaluate({ ...review, body: review.body.replace('\nSHA', '\n\nSHA') }).ok)
    const malformed = [
      '- A1 — bloquant (secret) — file.ts:1 — Scenario',
      '* A1 — bloquant — file.ts:1 — Scenario',
      '+ A1 — bloquante — file.ts:1 — Scenario',
      '1. A1 - bloquant: file.ts:1',
      '- [A1] — bloquant — file.ts:1',
      '- `A1` — bloquant — file.ts:1',
      '### A1 (bloquant)',
      '| A1 | bloquant | file.ts:1 |',
      '```\n- A1 — bloquant — file.ts:1 — Scenario\n```',
    ]
    assert.deepEqual(
      malformed.map((line) => evaluate({ ...review, body: review.body + '\n' + line }).ok),
      malformed.map(() => false)
    )
    const wrapped = [
      review.body
        .split('\n')
        .map((line) => line && '- ' + line)
        .join('\n'),
      review.body.replace('Avis : relecture', '| Avis | relecture |'),
      review.body.replace('Avis', '🚩 Avis'),
      review.body.replace('Avis : relecture', '`Avis : relecture`'),
    ]
    assert.deepEqual(
      wrapped.map((body) => evaluate({ ...review, body }).ok),
      wrapped.map(() => false)
    )
    assert.isTrue(
      evaluate({
        ...review,
        body: `Réponses aux constats sur ${HEAD_SHA}\n- Vérification : Avis : relecture`,
      }).ok
    )
  })

  test('R23/A35: conservation of earlier blockers, unique IDs, ordered owner decisions, and owner-only relaxations', ({
    assert,
  }) => {
    const review = makeReviewComment({ id: 1, bloquants: 1 })
    const green = makeReviewComment({ id: 2, createdAt: '2026-12-19T12:01:00Z' })
    const attack = makeReviewComment({ id: 3, kind: 'attaque', reviewAuthor: 'Anthropic' })
    const dismissal = {
      ...green,
      id: 4,
      body: `Écartement : R1 | SHA : ${HEAD_SHA} | Raison : hors périmètre`,
    }
    const agreement = {
      ...green,
      id: 5,
      createdAt: '2026-12-19T12:02:00Z',
      body: `Accord écartement : R1 | SHA : ${HEAD_SHA} | Relecteur : Anthropic`,
    }
    const evaluate = (comments: PullRequestComment[]) =>
      evaluateGates(validL01Pr({ comments })).gates[3]
    assert.isFalse(evaluate([review, green, attack]).ok)
    assert.isTrue(evaluate([review, green, attack, dismissal, agreement]).ok)
    assert.isFalse(
      evaluate([
        review,
        green,
        attack,
        dismissal,
        { ...agreement, createdAt: '2026-12-19T11:59:00Z' },
      ]).ok
    )
    assert.isFalse(evaluate([review, green, attack, dismissal, agreement, { ...review, id: 7 }]).ok)
    const accepted = 'Remove a check from `app/example.ts`'
    const weakened = validL01Pr({
      body: `Assouplissement : ${accepted}`,
      files: [
        { filename: 'app/example.ts', status: 'added', headContent: '// @ts-nocheck\nexport {}' },
      ],
      comments: [makeReviewComment({ accepted }), attack],
    })
    assert.isTrue(evaluateGates(weakened).gates[4].ok)
    assert.isFalse(evaluateGates({ ...weakened, authorLogin: 'contributor' }).gates[4].ok)
  })

  test('R15/A36: L02 preserves every existing CI and suite setting', ({ assert }) => {
    const actualWorkflow = readFileSync(
      new URL('../../../.github/workflows/ci.yml', import.meta.url),
      'utf8'
    )
    const cases = [
      [
        '.github/workflows/ci.yml',
        actualWorkflow,
        actualWorkflow.replace('  lint:', '  lint:\n    continue-on-error: true'),
      ],
      [
        '.github/workflows/ci.yml',
        actualWorkflow,
        actualWorkflow.replace('    needs: [test, browser, docker]\n', ''),
      ],
      [
        '.github/workflows/ci.yml',
        BASE_CI_YML,
        BASE_CI_YML.replace('  lint:', '  lint:\n    continue-on-error: true'),
      ],
      [
        '.github/workflows/ci.yml',
        BASE_CI_YML,
        BASE_CI_YML.replace('  lint:', '  lint:\n    env: { CI: false }'),
      ],
      [
        '.github/workflows/ci.yml',
        BASE_CI_YML,
        BASE_CI_YML.replace('name: CI', 'name: CI\non: { pull_request: { paths-ignore: ["**"] } }'),
      ],
      [
        '.github/workflows/ci.yml',
        BASE_CI_YML,
        BASE_CI_YML.replace('- run: pnpm lint', '- shell: bash {0}\n        run: pnpm lint'),
      ],
      [
        '.github/workflows/ci.yml',
        BASE_CI_YML,
        BASE_CI_YML.replace('- run: pnpm lint', '- run: |\n          exit 0\n          pnpm lint'),
      ],
      [
        '.github/workflows/ci.yml',
        BASE_CI_YML,
        BASE_CI_YML.replace(
          'actions/upload-artifact@v4',
          'actions/upload-artifact@v4\n        with: { if-no-files-found: ignore }'
        ),
      ],
      ['.github/workflows/extra.yml', '', BASE_CI_YML],
      ['adonisrc.ts', BASE_ADONISRC, L02_ADONISRC.replace('timeout: 10000', 'timeout: 5')],
      [
        'adonisrc.ts',
        BASE_ADONISRC,
        L02_ADONISRC.replace(
          'forceExit: false',
          'forceExit: false, filters: { tags: ["routine"] }'
        ),
      ],
    ]
    assert.deepEqual(
      cases.map(
        ([filename, baseContent, headContent]) =>
          evaluateGates(
            validL01Pr({
              baseRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
              headRoadmapMarkdown: HEAD_ROADMAP_L02_DONE,
              files: [
                { filename, baseContent, headContent, status: baseContent ? 'modified' : 'added' },
              ],
            })
          ).gates[4].ok
      ),
      cases.map(() => false)
    )
  })

  test('R16/A39 and A33/A40: exact paths, visible approvals, directives, and screen files', ({
    assert,
  }) => {
    const check = (filename: string, headContent: string, path = '') => {
      const accepted = `Allow suppression in ${path}`
      return evaluateGates(
        validL01Pr({
          files: [{ filename, headContent, status: 'added' }],
          ...(path && {
            body: `Assouplissement : ${accepted}`,
            comments: [makeReviewComment({ accepted }), makeReviewComment({ kind: 'attaque' })],
          }),
        })
      ).gates
    }
    const filename = 'app/backend/index.ts'
    const code = '// @ts-nocheck\nexport {}'
    for (const path of [filename, `\`${filename}.bak\``, `\`other/${filename}\``]) {
      assert.isFalse(check(filename, code, path)[4].ok, path)
    }
    const covered = check(filename, code, `\`${filename}\``)[4]
    assert.isTrue(covered.ok)
    assert.include(covered.message, `Assouplissement : Allow suppression in \`${filename}\``)
    for (const ext of ['jsx', 'tsx']) assert.isFalse(check(`app/x.${ext}`, code)[4].ok)
    for (const path of [
      'inertia/app.ts',
      'inertia/other/Button.vue',
      'resources/views/inertia_layout.edge',
    ]) {
      assert.isFalse(check(path, '')[3].ok, path)
    }
    const previousEnv = process.env.NODE_ENV
    try {
      process.env.NODE_ENV = 'production'
      const directives = ['ignore', 'expect-error', 'skip', 'nocheck']
      assert.deepEqual(
        directives.map(
          (directive) =>
            check('inertia/x.vue', `<template><!-- @vue-${directive} --><div /></template>`)[4].ok
        ),
        directives.map(() => false)
      )
    } finally {
      if (previousEnv === undefined) delete process.env.NODE_ENV
      else process.env.NODE_ENV = previousEnv
    }
  })

  test('A34: preserves held lots, sections, and milestones absent an owner agreement', ({
    assert,
  }) => {
    const pending = '## Questions en attente\n- Question still open\n'
    const deferred = '## Constats reportés\n- **A18** → L02 : follow up\n'
    const base = `## Jalon 1\n${BASE_ROADMAP_L01_DONE}${pending}${deferred}`.replace(
      'AUTH-1, AUTH-2 | à faire',
      'AUTH-1, AUTH-2 | en attente'
    )
    const run = (headRoadmapMarkdown: string, body = '', authorLogin = 'repo-owner') =>
      evaluateGates(
        validL01Pr({
          baseRoadmapMarkdown: base,
          headRoadmapMarkdown,
          body,
          authorLogin,
          files: [{ filename: 'docs/roadmap.md', status: 'modified' }],
        })
      )
    const cases = [
      base.replace('AUTH-1, AUTH-2 | en attente', 'AUTH-1, AUTH-2 | à faire'),
      base.replace('- Question still open', ''),
      base.replace('- **A18** → L02 : follow up', ''),
      base.replace('## Jalon 1', '## Jalon 2'),
      base.replace('| L03 | Auth |', '| L03 | |'),
    ]
    assert.deepEqual(
      cases.map((head) => run(head).ok),
      cases.map(() => false)
    )
    assert.isTrue(run(cases[0], 'Accord du propriétaire : L03 — reprise validée').ok)
    assert.isFalse(
      run(cases[0], 'Accord du propriétaire : L03 — reprise validée', 'contributor').ok
    )
    assert.isTrue(run(base + '\n## Bilan des lots\n| L01 | #1 |').isFollowUpPr)
    assert.isTrue(
      run(cases[2].replace('INS-6, INS-7, SEC-1 | à faire', 'INS-6, INS-7, SEC-1 | fait')).gates[1]
        .ok
    )
  })
})

test.group('scripts/gates — pre-L02 regressions', () => {
  test('A42: requires a visible, substantive owner agreement and shows it', ({ assert }) => {
    const base = BASE_ROADMAP_L01_DONE + '\n## Questions en attente\n- **Q1** Question still open\n'
    const run = (body: string) =>
      evaluateGates(
        validL01Pr({
          baseRoadmapMarkdown: base,
          headRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
          files: [{ filename: 'docs/roadmap.md', status: 'modified' }],
          body,
        })
      ).gates[1]
    const agreement = 'Accord du propriétaire : Q1 — Le retour confirme la reprise.'
    const invalid = [
      ...[
        '',
        'aucun.',
        'Sans objet',
        'non-requis',
        '— --',
        '<raison à compléter>',
        'N/A',
        'TODO',
      ].flatMap((reason) => [
        'Accord du propriétaire : ' + reason,
        'Accord du propriétaire : Q1 — ' + reason,
      ]),
      '<!--\n' + agreement + '\n-->',
      '\x60\x60\x60text\n' + agreement + '\n\x60\x60\x60',
      '<pre><code>\n' + agreement + '\n</code></pre>',
      '    ' + agreement,
      '> ' + agreement,
    ]
    assert.deepEqual(
      invalid.filter((body) => run(body).ok),
      []
    )
    assert.include(run('<!-- note -->\n' + agreement).message, agreement)
    assert.isTrue(run(agreement).ok)
  })

  test('A43: accepts approved milestone feedback and preserves roadmap integrity', ({ assert }) => {
    const base = BASE_ROADMAP_L01_DONE
    const head =
      base.replace(
        ' | Admin | ordinaire | L04 | ADM-1 |',
        ' | Groupes | sensible | L03 | ADM-2 |'
      ) + '| L19 | Administration | surveillé | L05 | ADM-1 | à faire |\n'
    const evaluate = (
      headRoadmapMarkdown: string,
      body = 'Accord du propriétaire : L05, L19, ADM-1, ADM-2 — Retours du premier jalon validés.'
    ) =>
      evaluateGates(
        validL01Pr({
          baseRoadmapMarkdown: base,
          headRoadmapMarkdown,
          body,
          files: [
            { filename: 'docs/roadmap.md', status: 'modified' },
            {
              filename: 'docs/features/example.md',
              status: 'modified',
              baseContent: '- **ADM-1** Existing example.',
              headContent: '- **ADM-1** Existing example.\n- **ADM-2** New example.',
            },
          ],
        })
      )
    assert.isTrue(evaluate(head).ok)
    assert.isFalse(evaluate(head, '').gates[1].ok)
    const accepted = 'Rewrite completed criterion in `docs/features/example.md`'
    const rewritten = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: base,
        headRoadmapMarkdown: base,
        body: 'Accord du propriétaire : Retours validés.\nAssouplissement : ' + accepted,
        files: [
          {
            filename: 'docs/features/example.md',
            status: 'modified',
            baseContent: '- **INS-5** Existing requirement.',
            headContent: '- **INS-5** Changed requirement.',
          },
        ],
        comments: [makeReviewComment({ accepted }), makeReviewComment({ id: 2, kind: 'attaque' })],
      })
    )
    assert.isFalse(rewritten.gates[1].ok)
    for (const invalid of [
      head + '| L19 | Repeated | surveillé | L05 | ADM-3 | à faire |\n',
      head.replace('L05 | ADM-1', 'L99 | ADM-1'),
      head.replace('L05 | ADM-1', 'L19 | ADM-1'),
      head.replace('L05 | ADM-1', 'L05 | ADM-1, ADM-2'),
      head.replace('L05 | ADM-1', 'L05 | ADM-1, INS-5').replace('INS-5, INS-8', 'INS-8'),
      head.replace('DEP-4 | fait', 'DEP-4 | à faire'),
      head.replace('L01 | Projet', 'L01 | Another project'),
    ]) {
      assert.isFalse(evaluate(invalid).gates[1].ok, invalid)
    }
  })

  test('A43: criteria checks require milestone feedback to appear in both roadmap and spec', ({
    assert,
    cleanup,
  }) => {
    const dir = mkdtempSync(join(tmpdir(), 'gifts-feedback-'))
    cleanup(() => rmSync(dir, { recursive: true, force: true }))
    mkdirSync(join(dir, 'docs/features'), { recursive: true })
    mkdirSync(join(dir, 'tests'))
    writeFileSync(join(dir, 'docs/secrecy.md'), '')
    writeFileSync(join(dir, 'docs/deployment.md'), '')
    const roadmap = join(dir, 'docs/roadmap.md')
    const spec = join(dir, 'docs/features/feedback.md')
    const lot = '| L19 | Feedback | ordinaire | — | ADM-2 | à faire |'
    writeFileSync(roadmap, '')
    writeFileSync(spec, '- **ADM-2** A new requirement.')
    assert.include(checkCriteria(dir).errors.join('\n'), 'is not assigned to any lot')
    writeFileSync(roadmap, lot)
    assert.isTrue(checkCriteria(dir).ok)
    writeFileSync(spec, '')
    assert.include(checkCriteria(dir).errors.join('\n'), 'is not defined in docs/')
  })

  test('A44: explains the order required for dismissal comments, including edits', ({ assert }) => {
    const review = makeReviewComment({ bloquants: 1 })
    const dismissal = {
      ...review,
      id: 3,
      createdAt: '2026-12-19T13:00:00Z',
      body: `Écartement : R1 | SHA : ${HEAD_SHA} | Raison : couverture existante`,
    }
    const agreement = {
      ...dismissal,
      id: 4,
      body: `Accord écartement : R1 | SHA : ${HEAD_SHA} | Relecteur : Anthropic`,
    }
    const run = (...comments: PullRequestComment[]) =>
      evaluateGates(
        validL01Pr({
          comments: [review, makeReviewComment({ id: 2, kind: 'attaque' }), ...comments],
        })
      ).gates[3]
    assert.include(
      run({ ...dismissal, body: dismissal.body + '\n' + agreement.body }).message,
      'commentaires distincts'
    )
    assert.include(
      run({ ...dismissal, updatedAt: '2026-12-19T13:01:00Z' }, agreement).message,
      'modifié après'
    )
    assert.isTrue(run(dismissal, agreement).ok)
  })

  test('R26/A46: refuses disguised or unknown finding severities', ({ assert }) => {
    const run = (bodyExtra: string) =>
      evaluateGates(
        validL01Pr({
          comments: [
            makeReviewComment({ bodyExtra }),
            makeReviewComment({ id: 2, kind: 'attaque' }),
          ],
        })
      ).gates[3]
    for (const severity of [
      '_bloquant_',
      '__bloquant__',
      '**suggestion**',
      'critique',
      'fermé en partie',
    ]) {
      const result = run(`- R1 — ${severity} — a.ts:1 — Scenario`)
      assert.isFalse(result.ok, severity)
      assert.include(result.message, 'illisible')
    }
    assert.isTrue(run('- R1 — fermé. Ancien bloquant.\n- R2 — suggestion — a.ts:1 — Scenario').ok)
  })

  test('A45/R30: validates registration scopes and reports changes to loops and hooks', ({
    assert,
  }) => {
    const declaration = "test('a case', ({ assert }) => assert.isTrue(true))"
    const loop = `for (const value of values) { ${declaration} }`
    const base = 'const values = [1, 2]\n' + loop
    const gate = (headContent: string, baseContent = base) =>
      evaluateGates(
        validL01Pr({
          files: [
            { filename: 'tests/unit/cases.spec.ts', status: 'modified', baseContent, headContent },
          ],
        })
      ).gates[4]
    const hook =
      "test.group('cases', (group) => { group.each.setup(() => setup()); " + declaration + ' })'
    assert.isTrue(gate(base).ok)
    assert.isTrue(
      gate(
        `import { test } from '@japa/runner'\nfunction helper() { if (flag) return }\n${hook}`,
        hook
      ).ok
    )
    for (const source of [
      'if (flag) setup()\n' + base,
      loop.replace(declaration, 'if (value) continue; ' + declaration),
      loop.replace(declaration, 'break; ' + declaration),
      loop.replace(
        declaration,
        'for (const row of value) { if (row) continue; ' + declaration + ' }'
      ),
      loop.replace(declaration, 'if (value) { ' + declaration + ' }'),
    ]) {
      assert.isFalse(gate(source).ok, source)
    }
    for (const result of [
      gate(base.replace('of values', 'of values.slice(0, 1)')),
      gate(base.replace('[1, 2]', '[1]')),
      gate(hook.replace('setup()', 'setupOther()'), hook),
    ]) {
      assert.isTrue(result.ok, result.message)
      assert.include(result.message, 'Tests existants modifiés')
    }
  })
})

/** Fictitious roadmap: L01 is done, L02 is on hold, the others are still to do. */
const AGREEMENT_ROADMAP = `
## Jalon 1
| Lot | Contenu | Niveau | Dépend de | Critères | Statut |
|---|---|---|---|---|---|
| L01 | Projet | surveillé | — | INS-5, INS-8 | fait |
| L02 | Attente | sensible | L01 | AUTH-1, AUTH-2 | en attente |
| L03 | Listes | ordinaire | L01 | LST-1, LST-2 | à faire |
| L04 | Souhaits | surveillé | L03 | WSH-1 | à faire |
| L05 | Fin | ordinaire | L04 | END-1 | à faire |

## Constats reportés
- **B1** → L05 : premier constat
- **B2** → L05 : second constat
`

function agreementPr(
  replacements: [string, string][],
  agreements: string[] = [],
  overrides: Partial<PullRequestData> = {}
) {
  let head = AGREEMENT_ROADMAP
  for (const [from, to] of replacements) {
    if (!head.includes(from)) throw new Error(`fixture not found: ${from}`)
    head = head.replace(from, to)
  }
  return evaluateGates(
    validL01Pr({
      baseRoadmapMarkdown: AGREEMENT_ROADMAP,
      headRoadmapMarkdown: head,
      body: agreements.map((text) => `Accord du propriétaire : ${text}`).join('\n'),
      files: [
        {
          filename: 'docs/roadmap.md',
          status: 'modified',
          baseContent: AGREEMENT_ROADMAP,
          headContent: head,
        },
      ],
      ...overrides,
    })
  )
}

test.group('scripts/gates — owner agreements name what they cover', () => {
  test('B1: refuses hollow, unnamed, or unreadable agreements', ({ assert }) => {
    const resume: [string, string][] = [['AUTH-2 | en attente', 'AUTH-2 | à faire']]
    const accepted = [
      'L02 — reprise validée',
      'L02 - reprise après essai',
      'L02 – à partir du second jalon',
      'B1, L02 et ADM-1 — reprise après essai',
    ]
    assert.deepEqual(
      accepted.filter((text) => !agreementPr(resume, [text]).gates[1].ok),
      []
    )
    const refused = [
      'L02',
      'L02 —',
      'L02 — ok',
      'L02 — L02',
      'L02 — non nécessaire',
      'L02 — à obtenir',
      'L02 — a obtenir du propriétaire',
      'L02 — À demander plus tard',
      'L02 — accord à obtenir',
      'L02 — accord non obtenu',
      'L02 — non, refusé hier soir',
      'L02 — pas encore donné',
      'L02 — le propriétaire n’a pas encore répondu',
      'L02 — ce n’est pas nécessaire ici',
      'L02 — en attente du retour',
      'L02 — <raison du propriétaire>',
      'non nécessaire',
      'à obtenir',
      'reprise de L02 validée après essai',
      'sauf L02 — reprise après essai',
      'L03 — reprise de L02 après essai',
      'L02a — reprise après essai',
      'abandonner L02 — reprise après essai',
    ]
    assert.deepEqual(
      refused.filter((text) => agreementPr(resume, [text]).gates[1].ok),
      []
    )
    const { message } = agreementPr(resume, ['L02 — à obtenir']).gates[1]
    assert.include(message, 'ligne d’accord refusée')
    assert.include(message, 'Accord du propriétaire : L02 — <raison>')
    assert.include(
      agreementPr(resume, ['L02 — reprise validée'], { authorLogin: 'contributor' }).gates[1]
        .message,
      'PR du propriétaire'
    )
  })

  test('B4: refuses reasons that only postpone or announce an agreement', ({ assert }) => {
    const resume: [string, string][] = [['AUTH-2 | en attente', 'AUTH-2 | à faire']]
    const refused = [
      'accord en attente',
      'ACCORD EN ATTENTE !',
      '**accord** <b>en attente</b>',
      'l’accord est toujours en attente',
      'mon accord reste en attente',
      'accord à venir',
      'Accord a venir…',
      'plus tard',
      'à plus tard',
      'on verra plus tard',
      'je verrai après l’essai',
      'on verra ça au retour',
      'à voir et revoir plus tard',
      'pour le moment, en attente',
      'pour l’instant en suspens',
      'accord en cours',
      'accord en cours de discussion',
      'décision en cours de validation',
      'aval en cours de réflexion',
      'accord du propriétaire en cours',
      'la décision est encore en cours',
      'la décision reste toujours en cours',
      'mon accord, en cours',
      'accord attendu',
      'réponse attendue du propriétaire',
      'j’attends la réponse',
      'on attend le feu vert',
      'en attendant l’accord du propriétaire',
      'accord donné ultérieurement',
      'accord ultérieur',
      'confirmation ultérieure',
      'validation prochainement',
      'bientôt validé',
      'raisons et précisions à suivre',
      'l’accord suivra',
      'la réponse viendra',
      'la confirmation arrive demain',
      'l’accord arrivera',
      'accord reporté',
      'décision reportée',
      'accord différé',
      'décision différée',
      'décision remise à plus tard',
      'la décision sera prise',
      'je donnerai mon accord',
      'le propriétaire donnera son accord',
      'je confirmerai',
      'le propriétaire confirmera',
      'il validera',
      'je validerai',
      'il décidera',
      'je déciderai',
      'il répondra',
      'je répondrai',
      'accord manquant',
      'réponse manquante',
      'accord absent',
      'approbation absente',
      'toujours sans accord',
      'accord en attente du retour d’un proche',
      'accord en attente de son passage',
      'accord en attente d’un essai concluant',
      'accord en attente après la démo',
      'aval en attente avant la reprise',
      'feu vert en attente jusqu’à lundi',
      'accord en attente tant que la démo manque',
      'accord en attente car absence cette semaine',
      'accord en attente, le propriétaire voyage',
      'accord en attente, on relancera lundi',
      'accord en suspens avant la démo',
      'accord à venir après la démo',
      'accord plus tard, après la démo',
      'accord reporté à la semaine prochaine',
      'accord différé après la démo',
      'notre accord en attente de la démo',
      'l’accord en attente de la démo',
      'remise de la décision à plus tard',
      'encore sans accord',
      'voir plus tard',
      'revoir plus tard',
      'aval attendu',
      'accord remis à plus tard',
      'la raison suivra',
      'la précision suivra',
      'notre accord est en attente',
      'la décision est en attente de la démo',
      'mon accord reste en attente de la démo',
      'l’accord du propriétaire est toujours en attente de la démo',
      'accord encore en attente de la démo',
      'accord en cours de discussion avec un proche',
      'aval reporté à la semaine prochaine',
      'feu vert reporté au jalon suivant',
      'accord reporté jusqu’à la démo',
      'notre accord est à venir',
      'votre accord en attente',
      'votre accord en attente de la démo',
      'un accord est à venir',
      'c’est en attente',
      'c’est en cours',
      'c’est pour plus tard',
      'ce sera plus tard',
      'validation en cours',
      'accord en attente, déjà demandé',
      'accord en attente de publication, pas déjà signé',
      'accord en attente de publication, non déjà signé',
      'décision reportée à plus tard, trop de travail',
      'l’accord en attente est arrivé, reprise confirmée',
      'accord en attente de publication, déjà signé',
      'accord en attente de publication mais déjà donné',
      'feu vert en attente de publication, déjà obtenu',
      'aval en attente de publication, déjà confirmé',
      'accord en attente de publication, déjà validé',
      'décision en attente de publication, déjà prise',
      'décision en attente de publication, déjà signée',
      'accord en attente de signature, texte déjà validé',
      'accord en attente de publication, signé hier',
      'accord en attente depuis lundi',
      'accord en suspens, texte prêt',
      'accord à venir, texte prêt',
      'accord plus tard, texte prêt',
      'accord reporté, texte prêt',
      'accord différé, texte prêt',
      'un accord en attente de la démo',
      'son accord en attente de la démo',
      'cet accord en attente de la démo',
      'décision en suspens avant la démo',
      'décision à venir après la démo',
      'décision plus tard, après la démo',
      'décision différée à plus tard, trop de travail',
      'la décision en attente a été prise',
      'décision reportée de L11, prise hier',
      'décision reportée à L15 car le lot est trop gros',
      'décision reportée à L15 car il dépend des images',
      'décision reportée à L15 parce que les images manquent',
      'décision reportée à L15 puisque les images manquent',
      'décision reportée à L15 faute de maquette',
      'décision reportée au jalon 4, trop de travail ici',
      'décision différée au jalon 3 par choix',
      'décision reportée au jalon suivant',
      'décision différée jusqu’à la démo',
      'décision reportée à L15',
      'décision différée au jalon 3, le lot attend',
      'décision reportée au jalon 4 car',
      'décision reportée au jalon 4',
      'décision reportée à lundi',
      'décision reportée à une date ultérieure',
      'décision reportée à une date indéterminée',
      'décision reportée à demain',
      'décision en attente depuis lundi',
      'décision en suspens, texte prêt',
      'une décision reportée au jalon 4',
      'une décision reportée à une date ultérieure',
      'cette décision est en attente de publication',
      'cette décision est en attente de la démo',
      'ma décision est reportée à lundi',
      'sa décision est reportée à lundi',
      'la décision a été reportée à lundi',
      'la décision a été reportée à une date ultérieure',
      'l’accord a été reporté à lundi',
      'décision à venir, texte prêt',
      'décision plus tard, texte prêt',
      'réponse en cours',
      'décision en attente du second essai concluant',
      'décision en attente d’un proche',
      'décision en attente jusqu’à lundi',
      'décision en attente tant que la démo manque',
      'décision en attente car absence cette semaine',
      'décision en attente, le propriétaire voyage',
      'décision en attente, on relancera lundi',
      'accord reportée à lundi',
      'feu vert en cours',
      'la réponse est à venir',
      'un retour attendu',
      'notre réponse attendue',
      'votre réponse attendue',
      'la réponse reste attendue',
      'c’est reporté',
      'c’est différé',
      'confirmation en cours',
      'approbation en cours',
    ]
    assert.deepEqual(
      refused.filter((text) => agreementPr(resume, [`L02 — ${text}`]).gates[1].ok),
      []
    )
    const accepted = [
      'le Souhait en attente garde sa place',
      'la notification part plus tard, choix accepté',
      'la réponse en attente garde sa place',
      'décision prise en cours d’essai',
      'la validation en cours de frappe gêne la saisie',
      'décision en cours de jalon, l’essai le montre',
      'plus tard, la migration coûterait plus cher',
      'en attendant la refonte, l’écran suffit',
      'rappel à venir affiché dans l’accueil',
      'lot reporté au prochain jalon',
      'lot reporté au jalon 4',
      'une décision prise hier',
      'cette décision a été prise hier',
      'ma décision a été donnée après la démo',
      'l’accord a été signé hier',
      'une notification reportée à lundi suffit',
      'cette question en attente a été tranchée',
      'décision absente de la spec, tranchée ici',
      'on validera le formulaire sur le serveur',
      'la réponse arrive trop tard sur mobile',
      'accord donné après l’essai',
      'accord donné par le propriétaire',
      'décision confirmée après retour',
      'accord donné en cours de discussion',
      'l’essai est toujours en cours',
      'notre essai est en cours',
      'le retour est en cours',
      'l’essai du propriétaire est en cours',
      'décision prise en cours de validation',
      'accord signé le 3 mars',
      'l’accord n’est plus en attente, signé hier',
      'essai concluant, accord en attente de L12 levé',
      'attendre la réponse',
      'question en attente validée',
      'le retard est validé',
    ]
    assert.deepEqual(
      accepted.filter((text) => !agreementPr(resume, [`L02 — ${text}`]).gates[1].ok),
      []
    )
  })

  test('B4: reads a very long postponed reason in linear time', ({ assert }) => {
    const resume: [string, string][] = [['AUTH-2 | en attente', 'AUTH-2 | à faire']]
    const start = performance.now()
    for (const [filler, accepted] of [
      ['accord toujours ', true],
      ['accord encore du ', true],
      ['décision plus tard ', false],
      ['décision en attente ', false],
      ['accord plus tard ', false],
      ['accord en attente ', false],
    ] as const) {
      const [subject, ...rest] = filler.split(' ')
      const text = `L02 — ${subject} ${rest.join(' ').repeat(20_000)}garde sa place`
      assert.equal(agreementPr(resume, [text]).gates[1].ok, accepted, filler)
    }
    assert.isBelow(performance.now() - start, 5_000)
  })

  test('B1: lists each covered change with its line and refuses the ones left unnamed', ({
    assert,
  }) => {
    const changes: [string, string][] = [
      ['AUTH-2 | en attente', 'AUTH-2 | à faire'],
      ['- **B1** → L05 : premier constat\n', ''],
    ]
    const partial = agreementPr(changes, ['L02 — reprise après essai']).gates[1]
    assert.isFalse(partial.ok)
    assert.include(partial.message, 'Accord du propriétaire : B1 — <raison>')
    const full = agreementPr(changes, [
      'L02 — reprise après essai',
      'B1 — défaut constaté sans effet',
      'L04 — sujet sans rapport ici',
    ]).gates[1]
    assert.isTrue(full.ok, full.message)
    assert.match(full.message, /L02[^;]*en attente[^;]*Accord du propriétaire : L02 — reprise/)
    assert.match(full.message, /premier constat[^;]*Accord du propriétaire : B1 — défaut/)
    assert.include(
      full.message,
      'accord sans changement correspondant : Accord du propriétaire : L04'
    )
    // The two identifiers of a single change must share one line.
    const move: [string, string][] = [
      ['LST-1, LST-2', 'LST-1'],
      ['WSH-1 |', 'WSH-1, LST-2 |'],
    ]
    assert.isTrue(agreementPr(move, ['LST-2, L03, L04 — rangé avec les Souhaits']).gates[1].ok)
    assert.isFalse(
      agreementPr(move, ['LST-2 — rangé avec les Souhaits', 'L03, L04 — rangé avec les Souhaits'])
        .gates[1].ok
    )
  })

  test('B1: every kind of roadmap change requires its own identifiers', ({ assert }) => {
    const cases: [string, [string, string][], string][] = [
      ['level', [['| Souhaits | surveillé', '| Souhaits | ordinaire']], 'L04'],
      ['dependencies', [['surveillé | L03', 'surveillé | L01']], 'L04'],
      ['content', [['| Souhaits |', '| Autre |']], 'L04'],
      ['criteria order', [['LST-1, LST-2', 'LST-2, LST-1']], 'L03'],
      ['new criterion', [['WSH-1 |', 'WSH-1, WSH-2 |']], 'WSH-2, L04'],
      ['held lot', [['AUTH-2 | en attente', 'AUTH-2 | à faire']], 'L02'],
      ['deferred finding', [['second constat', 'constat réécrit']], 'B2'],
      [
        'new lot',
        [['END-1 | à faire |', 'END-1 | à faire |\n| L06 | Suite | ordinaire | L05 | | à faire |']],
        'L06',
      ],
      ['milestone', [['| L05 | Fin', '\n## Jalon 2\n| L05 | Fin']], 'L05'],
      [
        'lot order',
        [
          ['| L05 | Fin | ordinaire | L04 | END-1 | à faire |\n', ''],
          ['| L03 | Listes', '| L05 | Fin | ordinaire | L04 | END-1 | à faire |\n| L03 | Listes'],
        ],
        'L05',
      ],
    ]
    for (const [label, changes, ids] of cases) {
      const without = agreementPr(changes).gates[1]
      assert.isFalse(without.ok, label)
      const named = agreementPr(changes, [`${ids} — décision après essai`]).gates[1]
      assert.isTrue(named.ok, `${label}: ${named.message}`)
      assert.isFalse(agreementPr(changes, ['L01 — décision après essai']).gates[1].ok, label)
      for (const id of ids.split(', ')) {
        const others = ['L01', ...ids.split(', ').filter((other) => other !== id)].join(', ')
        assert.isFalse(
          agreementPr(changes, [`${others} — décision après essai`]).gates[1].ok,
          `${label} without ${id}`
        )
      }
    }
  })

  test('B1: a question without an identifier must be numbered before its removal', ({ assert }) => {
    const base = AGREEMENT_ROADMAP + '\n## Questions en attente\n- Which colour?\n  Two choices.\n'
    const run = (from: string, headRoadmapMarkdown: string, body = '') =>
      evaluateGates(
        validL01Pr({
          baseRoadmapMarkdown: from,
          headRoadmapMarkdown,
          body,
          files: [{ filename: 'docs/roadmap.md', status: 'modified' }],
        })
      )
    const numbered = base.replace('- Which', '- **Q1** Which')
    const removed = run(base, AGREEMENT_ROADMAP, 'Accord du propriétaire : Q1 — bleu choisi hier')
    assert.isFalse(removed.gates[1].ok)
    assert.include(removed.gates[1].message, '- **Q1** …')
    assert.isTrue(run(base, numbered).isFollowUpPr)
    assert.isFalse(run(base, numbered.replace('Which colour?', 'Which size?')).ok)
    const second = numbered + '- Second question?\n'
    assert.isTrue(run(second, second.replace('- Second', '- **Q2** Second')).isFollowUpPr)
    assert.isFalse(run(second, second.replace('- Second', '- **Q1** Second')).ok)
    assert.isFalse(run(numbered, numbered.replace('**Q1**', '**Q2**')).ok)
    assert.isFalse(run(numbered, numbered.replace('  Two choices.\n', '')).ok)
    assert.isTrue(
      run(numbered, AGREEMENT_ROADMAP, 'Accord du propriétaire : Q1 — bleu choisi hier').gates[1].ok
    )
  })

  test('B2: drops a criterion or a lot only when an agreement asks for it by name', ({
    assert,
  }) => {
    const criterion: [string, string][] = [['LST-1, LST-2', 'LST-1']]
    assert.isTrue(agreementPr(criterion, ['abandonner LST-2 — hors de la v1']).gates[1].ok)
    assert.isTrue(agreementPr(criterion, ['Abandonner LST-2 — hors de la v1']).gates[1].ok)
    for (const text of ['LST-2, L03 — hors de la v1', 'abandonner L03 — hors de la v1']) {
      assert.isFalse(agreementPr(criterion, [text]).gates[1].ok, text)
    }
    assert.isFalse(agreementPr(criterion).gates[1].ok)
    // Gate 5 keeps asking the reviewer to accept the removal.
    assert.isFalse(agreementPr(criterion, ['abandonner LST-2 — hors de la v1']).gates[4].ok)

    const doneCriterion: [string, string][] = [['INS-5, INS-8', 'INS-5']]
    const dropped = ['abandonner INS-8 — retiré du produit']
    assert.isTrue(agreementPr(doneCriterion, dropped).gates[1].ok)
    // Its text leaves the spec in the same PR, under the same agreement.
    const spec = {
      filename: 'docs/features/one.md',
      status: 'modified',
      baseContent: '- **INS-5** Kept.\n- **INS-8** Dropped.',
      headContent: '- **INS-5** Kept.',
    }
    assert.isTrue(agreementPr(doneCriterion, dropped, { files: [spec] }).gates[1].ok)
    assert.isFalse(agreementPr([], dropped, { files: [spec] }).gates[1].ok)

    const lot: [string, string][] = [['| L05 | Fin | ordinaire | L04 | END-1 | à faire |\n', '']]
    const abandoned = agreementPr(lot, ['abandonner L05, END-1 — hors de la v1']).gates[1]
    assert.isTrue(abandoned.ok, abandoned.message)
    assert.lengthOf(abandoned.message.match(/couvert par/g) ?? [], 1)
    for (const text of [
      'abandonner L05 — hors de la v1',
      'abandonner END-1 — hors de la v1',
      'L05, END-1 — hors de la v1',
      'fusionner L05, END-1 — hors de la v1',
    ]) {
      assert.isFalse(agreementPr(lot, [text]).gates[1].ok, text)
    }

    // An abandoned lot must not leave a dangling dependency, and a done lot stays.
    const dependency: [string, string][] = [
      ['| L04 | Souhaits | surveillé | L03 | WSH-1 | à faire |\n', ''],
    ]
    assert.isFalse(agreementPr(dependency, ['abandonner L04, WSH-1 — hors v1 ici']).gates[1].ok)
    const done: [string, string][] = [
      ['| L01 | Projet | surveillé | — | INS-5, INS-8 | fait |\n', ''],
      ['sensible | L01', 'sensible | —'],
      ['ordinaire | L01', 'ordinaire | —'],
    ]
    assert.isFalse(
      agreementPr(done, [
        'abandonner L01, INS-5, INS-8 — hors de la v1',
        'L02, L03 — sans dépendance désormais',
      ]).gates[1].ok
    )
  })

  test('B2: a whole approved removal passes every gate once the reviewer accepts it', ({
    assert,
  }) => {
    const accepted = 'critère abandonné dans `docs/roadmap.md`'
    const result = agreementPr([['LST-1, LST-2', 'LST-1']], [], {
      body: `Accord du propriétaire : abandonner LST-2 — hors de la v1\nAssouplissement : ${accepted}`,
      comments: [makeReviewComment({ accepted }), makeReviewComment({ id: 2, kind: 'attaque' })],
    })
    assert.isTrue(result.ok, result.gates.map((g) => g.message).join('\n'))
  })

  test('B2: merges two lots to do and refuses any other merge', ({ assert }) => {
    const row = (id: string, cells: string) => `| ${id} | ${cells} |\n`
    const l04 = row('L04', 'Souhaits | surveillé | L03 | WSH-1 | à faire')
    const l05 = row('L05', 'Fin | ordinaire | L04 | END-1 | à faire')
    const merge: [string, string][] = [
      [l05, ''],
      ['WSH-1 |', 'WSH-1, END-1 |'],
    ]
    const line = 'fusionner L04, L05 — même écran à faire'
    const merged = agreementPr(merge, [line]).gates[1]
    assert.isTrue(merged.ok, merged.message)
    assert.include(merged.message, 'END-1')
    for (const text of [
      'L04, L05, END-1 — même écran à faire',
      'abandonner L04, L05, END-1 — même écran à faire',
      'fusionner L05 — même écran à faire',
      'fusionner L03, L05 — même écran à faire',
    ]) {
      assert.isFalse(agreementPr(merge, [text]).gates[1].ok, text)
    }
    assert.isFalse(agreementPr(merge).gates[1].ok)

    // A criterion lost on the way is named on its own.
    const lossy: [string, string][] = [
      [row('L03', 'Listes | ordinaire | L01 | LST-1, LST-2 | à faire'), ''],
      ['surveillé | L03 | WSH-1', 'surveillé | L01 | WSH-1, LST-1'],
    ]
    const mergeLists = ['fusionner L03, L04 — même écran à faire', 'L04 — dépend du socle']
    assert.isFalse(agreementPr(lossy, mergeLists).gates[1].ok)
    assert.isTrue(
      agreementPr(lossy, [...mergeLists, 'abandonner LST-2 — hors de la v1']).gates[1].ok
    )

    // The kept lot loses neither the level nor the dependencies of the other one.
    const weaker: [string, string][] = [
      [l04, ''],
      ['ordinaire | L04 | END-1', 'ordinaire | L03 | END-1, WSH-1'],
    ]
    const weakerLines = [line, 'L05 — dépend des Listes']
    assert.isFalse(agreementPr(weaker, weakerLines).gates[1].ok)
    assert.isTrue(
      agreementPr(weaker, [...weakerLines, 'L04, L05 — niveau ordinaire suffisant']).gates[1].ok
    )
    const unlinked: [string, string][] = [
      [l04, ''],
      ['ordinaire | L04 | END-1', 'surveillé | L01 | END-1, WSH-1'],
    ]
    const unlinkedLines = [line, 'L05 — dépend du socle']
    assert.isFalse(agreementPr(unlinked, unlinkedLines).gates[1].ok)
    assert.isTrue(
      agreementPr(unlinked, [...unlinkedLines, 'L04, L05 — Listes déjà inutiles ici']).gates[1].ok
    )

    // Only lots still to do can be merged.
    const held = row('L02', 'Attente | sensible | L01 | AUTH-1, AUTH-2 | en attente')
    const fromHeld: [string, string][] = [
      [held, ''],
      ['ordinaire | L01 | LST-1', 'sensible | L01 | AUTH-1, AUTH-2, LST-1'],
    ]
    const intoHeld: [string, string][] = [
      [l05, ''],
      ['AUTH-1, AUTH-2', 'AUTH-1, AUTH-2, END-1'],
    ]
    const intoDone: [string, string][] = [
      [l05, ''],
      ['INS-5, INS-8', 'INS-5, INS-8, END-1'],
    ]
    const l03 = row('L03', 'Listes | ordinaire | L01 | LST-1, LST-2 | à faire')
    const dispersed: [string, string][] = [
      [l03, ''],
      ['surveillé | L03 | WSH-1', 'surveillé | L01 | WSH-1, LST-1'],
      ['L04 | END-1', 'L04 | END-1, LST-2'],
    ]
    const intoNew: [string, string][] = [
      [l05, row('L06', 'Fin | ordinaire | L04 | END-1 | à faire')],
    ]
    const intoCompleted: [string, string][] = [
      [l05, ''],
      ['LST-1, LST-2 | à faire', 'LST-1, LST-2, END-1 | fait'],
    ]
    const everything =
      'L01, L02, L03, L04, L05, L06, AUTH-1, AUTH-2, LST-1, LST-2, END-1 — même sujet ici'
    const lines = [everything, `fusionner ${everything}`, `abandonner ${everything}`]
    for (const changes of [fromHeld, intoHeld, intoDone, dispersed, intoNew, intoCompleted]) {
      const result = agreementPr(changes, lines).gates[1]
      assert.isFalse(result.ok)
      assert.include(result.message, 'une fusion réunit deux lots')
    }
  })

  test('B2: no agreement lets one PR complete two lots', ({ assert }) => {
    const result = agreementPr(
      [
        ['AUTH-2 | en attente', 'AUTH-2 | fait'],
        ['LST-2 | à faire', 'LST-2 | fait'],
      ],
      ['L02, L03 — reprise après essai']
    ).gates[1]
    assert.isFalse(result.ok)
    assert.include(result.message, 'un seul lot')
  })

  test('B2: a criterion never leaves a done lot, even with an agreement', ({ assert }) => {
    const everything = 'L01, L03, INS-8 — décision après essai'
    const result = agreementPr(
      [
        ['INS-5, INS-8', 'INS-5'],
        ['LST-1, LST-2', 'LST-1, LST-2, INS-8'],
      ],
      [everything, `déplacer ${everything}`, `abandonner ${everything}`]
    )
    assert.isFalse(result.gates[1].ok)
  })

  test('B2: rewrites or moves the criterion of a done lot only with a named agreement', ({
    assert,
  }) => {
    const spec = (filename: string, baseContent: string, headContent: string) => ({
      filename,
      status: 'modified',
      baseContent,
      headContent,
    })
    const accepted = 'critère revu dans `docs/features/one.md`'
    const run = (files: PullRequestData['files'], ...agreements: string[]) =>
      agreementPr([], [], {
        files,
        body: [
          ...agreements.map((text) => `Accord du propriétaire : ${text}`),
          `Assouplissement : ${accepted}`,
        ].join('\n'),
        comments: [makeReviewComment({ accepted }), makeReviewComment({ id: 2, kind: 'attaque' })],
      })
    const one = '- **INS-5** Old text.\n- **LST-1** Open text.'
    const rewritten = [spec('docs/features/one.md', one, one.replace('Old', 'New'))]
    const rewrite = run(rewritten, 'réécrire INS-5 — texte ambigu corrigé')
    assert.isTrue(rewrite.ok, rewrite.gates.map((g) => g.message).join('\n'))
    assert.include(rewrite.gates[1].message, 'New text.')
    assert.isTrue(run(rewritten, 'reecrire INS-5 — texte ambigu corrigé').ok)
    for (const text of [
      'INS-5 — texte ambigu corrigé',
      'déplacer INS-5 — texte ambigu corrigé',
      'réécrire INS-8, L01 — texte ambigu corrigé',
    ]) {
      assert.isFalse(run(rewritten, text).gates[1].ok, text)
    }
    assert.isFalse(run(rewritten).gates[1].ok)
    // The criterion of a lot still to do keeps its current regime.
    assert.isTrue(run([spec('docs/features/one.md', one, one.replace('Open', 'Clear'))]).ok)

    const without = '- **LST-1** Open text.'
    const moved = [
      spec('docs/features/one.md', one, without),
      spec('docs/features/two.md', '', '- **INS-5** Old text.'),
    ]
    const move = run(moved, 'déplacer INS-5 — mieux rangé ailleurs')
    assert.isTrue(move.ok, move.gates.map((g) => g.message).join('\n'))
    assert.include(move.gates[1].message, 'docs/features/two.md')
    assert.isFalse(run(moved).gates[1].ok)
    assert.isFalse(run(moved, 'réécrire INS-5 — mieux rangé ailleurs').gates[1].ok)

    const movedAndRewritten = [moved[0], spec('docs/features/two.md', '', '- **INS-5** Weak.')]
    assert.isFalse(run(movedAndRewritten, 'déplacer INS-5 — mieux rangé ailleurs').gates[1].ok)
    assert.isTrue(
      run(
        movedAndRewritten,
        'déplacer INS-5 — mieux rangé ailleurs',
        'réécrire INS-5 — texte ambigu corrigé'
      ).gates[1].ok
    )

    // Gone from every spec, or moved where criteria are not read: nothing can cover it.
    const every = ['INS-5', 'réécrire INS-5', 'déplacer INS-5', 'abandonner INS-5'].map(
      (ids) => `${ids} — décision après essai`
    )
    assert.isFalse(run([moved[0]], ...every).gates[1].ok)
    const duplicate = spec(
      'docs/features/two.md',
      '- **INS-5** Old text.',
      '- **INS-5** Old text.\n'
    )
    assert.isFalse(run([moved[0], duplicate], ...every).gates[1].ok)
    assert.isFalse(
      run([moved[0], spec('docs/notes.md', '', '- **INS-5** Old text.')], ...every).gates[1].ok
    )
    assert.isFalse(
      run(
        [
          {
            ...spec('docs/notes.md', one, one),
            status: 'renamed',
            previousFilename: 'docs/features/one.md',
          },
        ],
        ...every
      ).gates[1].ok
    )
  })

  test('B3: a split keeps the criteria of a held lot on hold', ({ assert }) => {
    const held = '| L02 | Attente | sensible | L01 | AUTH-1, AUTH-2 | en attente |\n'
    const split = (status: string): [string, string][] => [
      [
        held,
        '| L02 | Attente | sensible | L01 | AUTH-1 | en attente |\n' +
          `| L02b | Reprise | sensible | L01 | AUTH-2 | ${status} |\n`,
      ],
    ]
    const honest = agreementPr(split('en attente'))
    assert.isTrue(honest.isSplitPr)
    assert.isTrue(honest.gates[1].ok, honest.gates[1].message)

    const escape = agreementPr(split('à faire'))
    assert.isFalse(escape.isSplitPr)
    assert.isFalse(escape.gates[1].ok)
    assert.include(escape.gates[1].message, '« en attente »')
    assert.isFalse(agreementPr(split('à faire'), ['L02 — reprise partielle décidée']).gates[1].ok)
    assert.isTrue(
      agreementPr(split('à faire'), ['L02, L02b, AUTH-2 — reprise partielle décidée']).gates[1].ok
    )
    // Renaming the held lot while splitting it, or resuming it during a split, names that lot.
    const renamed: [string, string][] = [
      [
        held,
        '| L02a | Attente | sensible | L01 | AUTH-1 | en attente |\n' +
          '| L02b | Reprise | sensible | L01 | AUTH-2 | en attente |\n',
      ],
    ]
    const resumed: [string, string][] = [
      ['AUTH-2 | en attente', 'AUTH-2 | à faire'],
      [
        '| L03 | Listes | ordinaire | L01 | LST-1, LST-2 | à faire |\n',
        '| L03 | Listes | ordinaire | L01 | LST-1 | à faire |\n' +
          '| L03b | Listes 2 | ordinaire | L03 | LST-2 | à faire |\n',
      ],
      ['surveillé | L03', 'surveillé | L03b'],
    ]
    for (const changes of [renamed, resumed]) {
      const result = agreementPr(changes)
      assert.isTrue(result.isSplitPr)
      assert.isFalse(result.gates[1].ok)
      assert.isTrue(agreementPr(changes, ['L02 — reprise après essai']).gates[1].ok)
    }
    // Moving it into an existing lot while another lot is split does not hide the escape.
    assert.isFalse(
      agreementPr([
        ['AUTH-1, AUTH-2', 'AUTH-1'],
        [
          '| ordinaire | L01 | LST-1, LST-2 | à faire |\n',
          '| sensible | L01 | LST-1, AUTH-2 | à faire |\n' +
            '| L03b | Listes 2 | ordinaire | L03 | LST-2 | à faire |\n',
        ],
        ['surveillé | L03', 'surveillé | L03b'],
      ]).gates[1].ok
    )
  })
})

test.group('scripts/gates — entries and splits named by agreements', () => {
  const roadmapPr = (
    baseRoadmapMarkdown: string,
    headRoadmapMarkdown: string,
    ...agreements: string[]
  ) =>
    evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown,
        headRoadmapMarkdown,
        body: agreements.map((text) => `Accord du propriétaire : ${text}`).join('\n'),
        files: [{ filename: 'docs/roadmap.md', status: 'modified' }],
      })
    )
  const questions = (text: string) => `${AGREEMENT_ROADMAP}\n## Questions en attente\n${text}\n`
  const decided = (ids: string) => `${ids} — tranché après essai`

  test('A120: an agreement removes a whole entry, with its sub-bullets or its heading', ({
    assert,
  }) => {
    const entries = [
      '- **Q1** Payer ?\n  - Option A\n    - Détail\n  - Option B\n\n  Conseil : A.',
      '- **Q1** Payer ?\n\t- Option A\nSuite du texte',
      '1. **Q1** Payer ?\n   - Option A',
      '### Q1 — Payer ?\nContexte.\n\n- Option A\n- Option B\n\n#### Conseil\nOption A.',
      '### **Q1** Payer ?\n\n1. Option A\n2. Option B',
    ]
    for (const entry of entries) {
      const base = questions(`${entry}\n\n### Q2 — Autre ?\n- Option C`)
      const head = questions('### Q2 — Autre ?\n- Option C')
      const removed = roadmapPr(base, head, decided('Q1')).gates[1]
      assert.isTrue(removed.ok, `${entry}\n${removed.message}`)
      assert.isFalse(roadmapPr(base, head).gates[1].ok, entry)
      assert.isFalse(roadmapPr(base, head, decided('Q2')).gates[1].ok, entry)
      // Removing one line of the entry is still a change of that entry.
      const option = base.replace(/\n.*Option A(?=\n)/, '')
      assert.isFalse(roadmapPr(base, option).gates[1].ok, entry)
      assert.isTrue(roadmapPr(base, option, decided('Q1')).gates[1].ok, entry)
    }
  })

  test('A120: an unnumbered heading or list can be numbered, then removed', ({ assert }) => {
    const heading = questions('### Payer ?\n- Option A\n- Option B')
    for (const label of ['Q1 — ', 'Q1 : ', '**Q1** ']) {
      const numbered = heading.replace('### ', `### ${label}`)
      assert.isTrue(roadmapPr(heading, numbered).isFollowUpPr, label)
      assert.isTrue(roadmapPr(numbered, questions(''), decided('Q1')).gates[1].ok, label)
    }
    assert.isFalse(roadmapPr(heading, heading.replace('### Payer', '### Q1 — Offrir')).ok)
    const refused = roadmapPr(heading, questions(''), decided('Q1')).gates[1]
    assert.isFalse(refused.ok)
    assert.include(refused.message, '### Q1 — …')

    // Numbering neither drops a line nor takes the identifier of another entry.
    const list = questions('- Un ?\n  - Option A\n- **Q1** Deux ?')
    for (const head of ['- **Q2** Un ?\n- **Q1** Deux ?', '- **Q1** Un ?\n  - Option A']) {
      assert.isFalse(roadmapPr(list, questions(head), decided('Q1, Q2')).gates[1].ok, head)
    }

    // A lot is not the identifier of a question: an agreement on the lot must not cover it.
    for (const text of ['### L03 — Payer ?', '- **L03** Payer ?']) {
      assert.isFalse(roadmapPr(questions(text), questions(''), decided('L03')).gates[1].ok, text)
    }
  })

  test('A120: the lot in charge of a finding removes it with its sub-bullets', ({ assert }) => {
    const base = AGREEMENT_ROADMAP.replace(
      '- **B1** → L05 : premier constat\n',
      '- **B1** → L03 : premier constat\n  - Détail un\n  - Détail deux\n'
    )
    const done = base.replace('LST-2 | à faire', 'LST-2 | fait')
    const removed = done.replace(/- \*\*B1\*\*.*\n.*\n.*\n/, '')
    const result = roadmapPr(base, removed).gates[1]
    assert.isTrue(result.ok, result.message)
    assert.isFalse(roadmapPr(base, removed.replace('LST-2 | fait', 'LST-2 | à faire')).ok)
    assert.isFalse(roadmapPr(base, done.replace('  - Détail un\n', '')).gates[1].ok)
    const inHeading = (text: string) => text.replace('- **B1** →', '### B1 →')
    assert.isTrue(roadmapPr(inHeading(base), removed).gates[1].ok)
    assert.isFalse(roadmapPr(base, done.replace(/- \*\*B2\*\*.*\n/, '')).gates[1].ok)
  })

  test('A120: a line cannot slip from one entry to another', ({ assert }) => {
    const base = questions('- **Q1** Un ?\n  - Option A\n- **Q2** Deux ?')
    const moved = questions('- **Q1** Un ?\n- **Q2** Deux ?\n  - Option A')
    assert.isFalse(roadmapPr(base, moved).ok)
    assert.isFalse(
      roadmapPr(base, base.replace('  - Option A', '- **Q3** Trois ?\n  - Option A')).ok
    )
    const unnamed = questions('- Un ?\n- Deux ?')
    for (const adopted of [
      '- **Q1** Un ?\n  - Deux ?',
      '### Q1 — Nouvelle ?\n- Un ?\n- Deux ?',
      '- Un ?\n  - Deux ?',
    ]) {
      assert.isFalse(roadmapPr(unnamed, questions(adopted)).ok, adopted)
    }
  })

  test('A122: refuses two questions or findings with the same identifier', ({ assert }) => {
    const base = questions('- un ?\n- deux ?')
    const twins = [
      base.replace('- un', '- **Q1** un').replace('- deux', '- **Q1** deux'),
      base.replace('- un', '- **B1** un'),
      AGREEMENT_ROADMAP + '- **B1** → L05 : autre constat\n',
      AGREEMENT_ROADMAP + '* **B1** → L05 : autre constat\n',
      AGREEMENT_ROADMAP + '  - **B1** autre constat\n',
      AGREEMENT_ROADMAP + '\n### B1 — Autre constat\n',
    ]
    for (const head of twins) {
      const result = roadmapPr(head.includes('un ?') ? base : AGREEMENT_ROADMAP, head)
      assert.isFalse(result.isFollowUpPr, head)
      assert.isFalse(result.gates[1].ok, head)
      assert.match(result.gates[1].message, /identifiant [QB]1 en double/)
    }
    assert.isTrue(
      roadmapPr(AGREEMENT_ROADMAP, AGREEMENT_ROADMAP + '- **B3** → L05 : autre constat\n')
        .isFollowUpPr
    )

    // One agreement never covers twins that are already there; renumbering one is the way out.
    const twin = '- **B1** → L05 : autre constat\n'
    const both = AGREEMENT_ROADMAP + twin
    const none = AGREEMENT_ROADMAP.replace('- **B1** → L05 : premier constat\n', '')
    assert.isFalse(roadmapPr(both, none, decided('B1')).gates[1].ok)
    assert.isFalse(roadmapPr(both, AGREEMENT_ROADMAP, decided('B1')).gates[1].ok)
    assert.isTrue(roadmapPr(both, both.replace(twin, twin.replace('B1', 'B3'))).isFollowUpPr)
  })

  test('A124: an entry is covered only by its own identifier, whatever its bullet', ({
    assert,
  }) => {
    for (const second of [
      '* **Q2** Deux ?',
      '+ **Q2** Deux ?',
      '1. **Q2** Deux ?',
      '**Q2** Deux ?',
      '  * **Q2** Deux ?',
      '  - **Q2 — Deux ?**',
      '### Q2 — Deux ?',
    ]) {
      const base = questions(`- **Q1** Un ?\n${second}`)
      const head = questions('- **Q1** Un ?')
      assert.isFalse(roadmapPr(base, head, decided('Q1')).gates[1].ok, second)
      const named = roadmapPr(base, head, decided('Q2')).gates[1]
      assert.isTrue(named.ok, `${second}\n${named.message}`)
      assert.isFalse(roadmapPr(base, questions(''), decided('Q1')).gates[1].ok, second)
    }
    // Without an identifier of its own, a sibling is never covered by its neighbour.
    for (const second of ['* Deux ?', '+ Deux ?', ' - Deux ?', '\nDeux ?', '### Deux ?']) {
      const base = questions(`- **Q1** Un ?\n${second}`)
      assert.isFalse(roadmapPr(base, questions('- **Q1** Un ?'), decided('Q1')).gates[1].ok, second)
    }
    const headings = questions('### Q1 — Un ?\n### Deux ?')
    assert.isFalse(roadmapPr(headings, questions('### Q1 — Un ?'), decided('Q1')).gates[1].ok)
    const star = questions('* Un ?')
    assert.isTrue(roadmapPr(star, star.replace('* Un', '* **Q1** Un')).isFollowUpPr)
  })

  test('R70: anything added to an existing entry is a change of that entry', ({ assert }) => {
    const b1 = '- **B1** → L05 : premier constat\n'
    const later = 'Ce contrôle est reporté après L09'
    for (const added of [`  - ${later}\n`, `  ${later}\n`, `${later}\n`, `\n  ${later}\n`]) {
      const head = AGREEMENT_ROADMAP.replace(b1, b1 + added)
      const result = roadmapPr(AGREEMENT_ROADMAP, head)
      assert.isFalse(result.isFollowUpPr, added)
      assert.isFalse(result.gates[1].ok, added)
      assert.include(result.gates[1].message, 'ligne ajoutée : ')
      assert.include(result.gates[1].message, 'Accord du propriétaire : B1 — <raison>')
      assert.isFalse(roadmapPr(AGREEMENT_ROADMAP, head, decided('B2')).gates[1].ok, added)
      assert.isTrue(roadmapPr(AGREEMENT_ROADMAP, head, decided('B1')).gates[1].ok, added)
    }

    const base = questions('### Q1 — Payer ?\n- Option A\n- Option B')
    for (const text of [
      '### Q1 — Payer ?\n- Option A\n- Option B\n\nOption C',
      '### Q1 — Payer ?\n- Option B\n- Option A',
      '### Q1 — Payer ?\n- Option A\n- Option B\n- Option B',
    ]) {
      assert.isFalse(roadmapPr(base, questions(text)).isFollowUpPr, text)
      assert.isFalse(roadmapPr(base, questions(text)).gates[1].ok, text)
      assert.isTrue(roadmapPr(base, questions(text), decided('Q1')).gates[1].ok, text)
    }

    // Without an identifier, nothing can name the change: neither alone nor while numbering it.
    const unnamed = questions('- Un ?\n  - Option A')
    for (const text of [
      '- Un ?\n  - Option A\n  - Option B',
      '- **Q1** Un ?\n  - Option A\n  - Option B',
    ]) {
      assert.isFalse(roadmapPr(unnamed, questions(text), decided('Q1')).gates[1].ok, text)
    }
    const refused = roadmapPr(unnamed, questions('- Un ?\n  - Option A\n  - Option B')).gates[1]
    assert.include(refused.message, 'ligne ajoutée : - Option B')
    assert.notInclude(refused.message, 'ligne retirée')
    const shortened = roadmapPr(base, questions('### Q1 — Payer ?\n- Option A')).gates[1]
    assert.include(shortened.message, 'ligne retirée ou modifiée : - Option B')
    // Two entries that start alike are told apart by their other lines.
    const alike = ['- Un ?\n  - Option A', '- Un ?\n  - Option B']
    const swapped = roadmapPr(questions(alike.join('\n')), questions(alike.reverse().join('\n')))
    assert.isTrue(swapped.isFollowUpPr)
  })

  test('R70: a new entry needs its own identifier, and nothing else', ({ assert }) => {
    for (const added of [
      '- **B3** → L05 : autre constat\n  - Détail\n',
      '  - **B3** → L05 : autre constat\n',
      '\n### B3 — Autre constat\nTexte.\n',
    ]) {
      const result = roadmapPr(AGREEMENT_ROADMAP, AGREEMENT_ROADMAP + added)
      assert.isTrue(result.isFollowUpPr, added)
    }
    // Loose text would read as part of the entry above it.
    for (const added of ['\nCes constats sont reportés après L09\n', '- Constat annulé\n']) {
      const result = roadmapPr(AGREEMENT_ROADMAP, AGREEMENT_ROADMAP + added)
      assert.isFalse(result.isFollowUpPr, added)
      assert.isFalse(result.gates[1].ok, added)
      assert.include(result.gates[1].message, 'nouvelle entrée sans identifiant')
    }
  })

  test('R70: usual follow-up PRs still pass, and a done lot only closes its findings', ({
    assert,
  }) => {
    const base = `${AGREEMENT_ROADMAP}
## Bilan des lots
| Lot | PR | Bloquants | À corriger | Bilan |
|---|---|---|---|---|
| L01 | #1 | 0 | 0 | Rien. |
`
    const usual = base
      .replace('second constat\n', 'second constat\n- **B3** → L05 : autre constat\n')
      .replace('WSH-1 | à faire', 'WSH-1 | en attente')
      .concat('| L03 | #3 | 1 | 2 | Un défaut corrigé. |\n')
    assert.isTrue(roadmapPr(base, usual).isFollowUpPr)

    const finding = base.replace('**B1** → L05', '**B1** → L03')
    const done = finding.replace('LST-2 | à faire', 'LST-2 | fait')
    const moved = done.replace('**B1** → L03 : premier', '**B1** → L05 : premier')
    assert.isTrue(roadmapPr(finding, moved).gates[1].ok)
    for (const text of [done, moved]) {
      const extended = text.replace('premier constat\n', 'premier constat\n  - Sans objet\n')
      assert.isFalse(roadmapPr(finding, extended).gates[1].ok)
      assert.isTrue(roadmapPr(finding, extended, decided('B1')).gates[1].ok)
    }
  })

  test('R72: an entry behind a checkbox or a quote is named by its own identifier', ({
    assert,
  }) => {
    for (const second of [
      '- [ ] **Q2** Deux ?',
      '- [x] **Q2** Deux ?',
      '  - [X] **Q2 — Deux ?**',
      '1. [ ] **Q2** Deux ?',
      '  > **Q2** Deux ?',
      '  >**Q2** Deux ?',
      '  - ### Q2 — Deux ?',
    ]) {
      const base = questions(`- **Q1** Un ?\n${second}`)
      const head = questions('- **Q1** Un ?')
      const refused = roadmapPr(base, head, decided('Q1')).gates[1]
      assert.isFalse(refused.ok, second)
      assert.include(refused.message, 'Accord du propriétaire : Q2 — <raison>', second)
      assert.isTrue(roadmapPr(base, head, decided('Q2')).gates[1].ok, second)
      assert.isFalse(roadmapPr(base, questions(''), decided('Q1')).gates[1].ok, second)
    }
    const task = questions('- [ ] Un ?')
    assert.isTrue(roadmapPr(task, questions('- [ ] **Q1** Un ?')).isFollowUpPr)
    assert.isFalse(roadmapPr(task, questions('- [x] **Q1** Un ?')).isFollowUpPr)
    // The lot in charge is read behind the same markers.
    const base = AGREEMENT_ROADMAP.replace('- **B1** → L05', '- [ ] **B1** → L03')
    const removed = base
      .replace('LST-2 | à faire', 'LST-2 | fait')
      .replace('- [ ] **B1** → L03 : premier constat\n', '')
    assert.isTrue(roadmapPr(base, removed).gates[1].ok)
    // A bare identifier inside a bullet stays plain text.
    const plain = questions('- **Q1** Un ?\n  - Q2 — en dépend')
    assert.isTrue(roadmapPr(plain, questions(''), decided('Q1')).gates[1].ok)
  })

  test('R74: an entry moved under another title or entry is named by an agreement', ({
    assert,
  }) => {
    const titles = '### Q1 — Avant le jalon\n- **Q3** Quel lot ?\n\n### Q2 — Après le jalon'
    const cases: [string, string, string][] = [
      // Under another title, with or without an identifier, or under another entry.
      [titles, '### Q1 — Avant le jalon\n\n### Q2 — Après le jalon\n- **Q3** Quel lot ?', 'Q3'],
      ['### Avant\n- **Q3** Lot ?\n### Après', '### Avant\n### Après\n- **Q3** Lot ?', 'Q3'],
      [
        '- **Q1** Un ?\n  - **Q3** Lot ?\n- **Q2** Deux ?',
        '- **Q1** Un ?\n- **Q2** Deux ?\n  - **Q3** Lot ?',
        'Q3',
      ],
      // To the root and back, even when only the indentation says so.
      ['- **Q1** Un ?\n  - **Q3** Lot ?', '- **Q1** Un ?\n- **Q3** Lot ?', 'Q3'],
      ['- **Q1** Un ?\n- **Q3** Lot ?', '- **Q1** Un ?\n  - **Q3** Lot ?', 'Q3'],
      // Under another subtitle or bullet of the same entry, however deep.
      [
        '### Q1 — Lots\n#### Avant\n- **Q3** Lot ?\n#### Après',
        '### Q1 — Lots\n#### Avant\n#### Après\n- **Q3** Lot ?',
        'Q3',
      ],
      [
        '- **Q1** Lots\n  - Avant\n    - **Q3** Lot ?\n  - Après',
        '- **Q1** Lots\n  - Avant\n  - Après\n    - **Q3** Lot ?',
        'Q3',
      ],
      [
        '### Q1 — Lots\n#### Avant\n##### Web\n- **Q3** Lot ?\n#### Après\n##### Web',
        '### Q1 — Lots\n#### Avant\n##### Web\n#### Après\n##### Web\n- **Q3** Lot ?',
        'Q3',
      ],
      // A title inserted above an entry adopts it.
      ['- **Q3** Lot ?', '### Q1 — Après le jalon\n- **Q3** Lot ?', 'Q3'],
      // The title goes, or changes its identifier: what it held moves too.
      [titles, '### Q2 — Après le jalon\n- **Q3** Quel lot ?', 'Q1, Q3'],
      ['### Q1 — Avant\n- **Q3** Lot ?', '- **Q3** Lot ?', 'Q1, Q3'],
      [titles, titles.replace('Q1', 'Q4'), 'Q1, Q3'],
      // A subtitle without identifier is known by its text only.
      [
        '### Q1 — Lots\n#### Avant\n- **Q3** Lot ?',
        '### Q1 — Lots\n#### Après\n- **Q3** Lot ?',
        'Q1, Q3',
      ],
      // The title keeps its identifier: its new text is a change of the title alone.
      [titles, titles.replace('Avant', 'Pendant'), 'Q1'],
    ]
    for (const [before, after, ids] of cases) {
      const [base, head] = [questions(before), questions(after)]
      const refused = roadmapPr(base, head)
      assert.isFalse(refused.isFollowUpPr, after)
      assert.isFalse(refused.gates[1].ok, after)
      assert.include(refused.gates[1].message, `Accord du propriétaire : ${ids} — <raison>`, after)
      const named = roadmapPr(base, head, decided(ids)).gates[1]
      assert.isTrue(named.ok, `${after}\n${named.message}`)
      const last = ids.split(', ').at(-1)!
      const others = ['Q1', 'Q2', 'Q3', 'Q4'].filter((id) => id !== last).join(', ')
      assert.isFalse(roadmapPr(base, head, decided(others)).gates[1].ok, after)
    }
    const moved = roadmapPr(questions(cases[0][0]), questions(cases[0][1])).gates[1].message
    assert.include(moved, 'entrée déplacée : - **Q3** Quel lot ?')

    // A title without identifier cannot be renamed: it is numbered first.
    const plain = '### Avant\n- **Q3** Lot ?'
    const renamed = roadmapPr(
      questions(plain),
      questions(plain.replace('Avant', 'Après')),
      decided('Q3')
    )
    assert.isFalse(renamed.gates[1].ok)

    // The lot in charge may close its finding or rewrite it, not move it.
    const base = AGREEMENT_ROADMAP.replace('- **B1** → L05', '- **B1** → L03')
    const done = base.replace('LST-2 | à faire', 'LST-2 | fait')
    const line = '- **B1** → L03 : premier constat\n'
    const under = `${done.replace(line, '')}  ${line}`
    assert.isFalse(roadmapPr(base, under).gates[1].ok)
    assert.isTrue(roadmapPr(base, under, decided('B1')).gates[1].ok)

    // What a closed finding held takes its place, and goes nowhere else.
    const holder = (text: string) =>
      base.replace(/- \*\*B1[^]*/, `### B3 — Un\n#### Web\n${text}\n### B4 — Deux\n`)
    const held = holder('##### B1 → L03 : constat\n###### Détail\n- **B2** → L05 : autre')
    const close = (text: string) => holder(text).replace('LST-2 | à faire', 'LST-2 | fait')
    const kept = roadmapPr(held, close('- **B2** → L05 : autre')).gates[1]
    assert.isTrue(kept.ok, kept.message)
    const nested = held.replace('- **B2**', '###### B5 → L03 : constat\n- **B2**')
    assert.isTrue(roadmapPr(nested, close('- **B2** → L05 : autre')).gates[1].ok)
    // A finding that is only rewritten still holds its entries.
    const rewritten = close('##### B1 → L05 : reste\n###### Détail\n- **B2** → L05 : autre')
    assert.isTrue(roadmapPr(held, rewritten).gates[1].ok)
    const elsewhere = close('').replace('Deux\n', 'Deux\n- **B2** → L05 : autre\n')
    assert.isFalse(roadmapPr(held, elsewhere).gates[1].ok)
    assert.isTrue(roadmapPr(held, elsewhere, decided('B2')).gates[1].ok)
  })

  test('R74: reordering, adding or numbering entries moves none of them', ({ assert }) => {
    const cases: [string, string][] = [
      // Reordered under the same title, or with it.
      ['### Q1 — Un\n- **Q2** A ?\n- **Q3** B ?', '### Q1 — Un\n- **Q3** B ?\n- **Q2** A ?'],
      ['### Avant\n- **Q2** A ?\n- **Q3** B ?', '### Avant\n- **Q3** B ?\n- **Q2** A ?'],
      [
        '### Q1 — Un\n- **Q3** A ?\n### Q2 — Deux\n- **Q4** B ?',
        '### Q2 — Deux\n- **Q4** B ?\n### Q1 — Un\n- **Q3** A ?',
      ],
      ['- **Q1** Un ?\n- **Q2** Deux ?', '- **Q2** Deux ?\n- **Q1** Un ?'],
      // A new entry between, above or inside others.
      ['- **Q1** Un ?\n- **Q2** Deux ?', '- **Q1** Un ?\n- **Q3** Trois ?\n- **Q2** Deux ?'],
      [
        '### Q1 — Un\n- **Q3** A ?\n### Q2 — Deux\n- **Q4** B ?',
        '### Q1 — Un\n- **Q6** C ?\n- **Q3** A ?\n### Q5 — Neuf\n### Q2 — Deux\n- **Q4** B ?',
      ],
      [
        '- **Q1** Un ?\n  - Option A\n    - **Q2** Deux ?',
        '- **Q1** Un ?\n  - Option A\n    - **Q3** Trois ?\n    - **Q2** Deux ?',
      ],
      // Numbering a title keeps what it holds.
      ['### Avant\n- **Q3** Lot ?', '### Q1 — Avant\n- **Q3** Lot ?'],
      // Another indentation under the same entry.
      ['- **Q1** Un ?\n  - **Q2** Deux ?', '- **Q1** Un ?\n\n    - **Q2** Deux ?'],
      ['### Q1 — Un\nTexte.\n- **Q2** Deux ?', '### Q1 — Un\nTexte.\n - **Q2** Deux ?'],
    ]
    for (const [before, after] of cases) {
      const result = roadmapPr(questions(before), questions(after))
      assert.isTrue(result.isFollowUpPr, `${after}\n${result.gates[1].message}`)
    }
  })

  test('R74: titles are read as GitHub shows them', ({ assert }) => {
    const q3 = '- **Q3** Lot ?'
    // Each case moves Q3 from below the first title to below the second.
    for (const [first, second, line] of [
      ['### Q1 — Avant', ' ### Q2 — Après', q3],
      ['### Q1 — Avant', '  ### Q2 — Après ###', `10. ${q3.slice(2)}`],
      ['   ### Q1 — Avant', '   ### Q2 — Après', `10. ${q3.slice(2)}`],
      ['### Avant', ' ### Après', q3],
      ['### Q1 ###', '### Q2 ##', q3],
      ['### Q1 — Avant', ' ###', q3],
      ['### Q1 — Lots\n #### Avant', ' #### Après', q3],
      ['**Q1** Avant', ' ### Q2 — Après', q3],
      ['- **Q1** Avant', ' ### Q2 — Après', ` ${q3}`],
      // Titles inside a bullet hold what follows them in that bullet.
      ['- **Q1** Lots\n  ### Avant', '  ### Après', `  ${q3}`],
      ['- **Q1** Lots\n\n     ### Avant', '     ### Après', `  10. ${q3.slice(2)}`],
    ]) {
      const base = questions(`${first}\n${line}\n${second}`)
      const head = questions(`${first}\n${second}\n${line}`)
      const refused = roadmapPr(base, head)
      assert.isFalse(refused.isFollowUpPr, head)
      assert.include(refused.gates[1].message, `entrée déplacée : ${line.trim()}`, head)
      assert.include(refused.gates[1].message, 'Accord du propriétaire : Q3 — <raison>', head)
      assert.isTrue(roadmapPr(base, head, decided('Q3')).gates[1].ok, head)
    }

    // Still accepted: order under such a title, its indentation, and a new one.
    const base = questions(' ### Q1 — Avant ###\n- **Q3** A ?\n- **Q4** B ?')
    for (const text of [
      ' ### Q1 — Avant ###\n- **Q4** B ?\n- **Q3** A ?',
      '### Q1 — Avant ###\n- **Q3** A ?\n- **Q4** B ?',
      ' ### Q1 — Avant ###\n- **Q3** A ?\n- **Q4** B ?\n\n  ### Q2 — Après ###',
    ]) {
      const result = roadmapPr(base, questions(text))
      assert.isTrue(result.isFollowUpPr, `${text}\n${result.gates[1].message}`)
    }
    // A title inside a bullet ends with it.
    for (const [before, after] of [
      ['- **Q1** Un ?\n  ### Détail\n- **Q3** A ?', '- **Q3** A ?\n- **Q1** Un ?\n  ### Détail'],
      [
        '### Q1 — Un\n- **Q2** B ?\n  ### Détail\n- **Q3** A ?',
        '### Q1 — Un\n- **Q3** A ?\n- **Q2** B ?\n  ### Détail',
      ],
    ]) {
      assert.isTrue(roadmapPr(questions(before), questions(after)).isFollowUpPr, after)
    }
    const closed = questions('### Q1 ###')
    assert.isTrue(roadmapPr(closed, questions(''), decided('Q1')).gates[1].ok)
    // Four spaces make a block of code, under which nothing stands.
    const code = '- **Q3** A ?\n\n**Q1** Un ?\n\n    ### Exemple'
    assert.isTrue(roadmapPr(questions(code), questions(`${code}\n- **Q4** B ?`)).isFollowUpPr)
    const reordered = '**Q1** Un ?\n\n    ### Exemple\n- **Q3** A ?'
    assert.isTrue(roadmapPr(questions(code), questions(reordered)).isFollowUpPr)

    // The sections follow the same rule.
    const findings = '- **B1** → L05 : premier constat\n'
    for (const title of [
      ' ## Constats reportés',
      '## Constats reportés ##',
      '##  Constats reportés',
      '##\tConstats reportés  ',
    ]) {
      const before = AGREEMENT_ROADMAP.replace('## Constats reportés', title)
      const removed = roadmapPr(before, before.replace(findings, '')).gates[1]
      assert.isFalse(removed.ok, title)
      assert.include(removed.message, 'Accord du propriétaire : B1 — <raison>', title)
      const added = `${before}- **B3** → L05 : autre constat\n`
      assert.isTrue(roadmapPr(before, added).isFollowUpPr, title)
    }
  })

  test('R74: refuses an underlined title in the roadmap', ({ assert }) => {
    const base = questions('- **Q3** Lot ?')
    for (const title of ['Après\n---', 'Après\n===', '**Q2** Après\n  -----  ', 'Après\n-']) {
      const result = roadmapPr(base, questions(`${title}\n- **Q3** Lot ?`), decided('Q2, Q3'))
      assert.isFalse(result.isFollowUpPr, title)
      assert.isFalse(result.gates[1].ok, title)
      assert.include(result.gates[1].message, 'titre souligné', title)
    }
    // A rule after a blank line or a title is not an underline.
    for (const text of ['### Q2 — Après\n---\nTexte.', '- **Q2** Après\n\n  ---']) {
      const result = roadmapPr(base, questions(`- **Q3** Lot ?\n${text}`))
      assert.isTrue(result.isFollowUpPr, `${text}\n${result.gates[1].message}`)
    }
  })

  test('R75: an identifier in __bold__ reads like one in **bold**', ({ assert }) => {
    for (const second of [
      '- [ ] __Q2__ Quel lot ?',
      '  - [ ] __Q2__ Quel lot ?',
      '- __Q2__ Quel lot ?',
      '  - __Q2 — Quel lot ?__',
      '  > __Q2__ Quel lot ?',
      '__Q2__ Quel lot ?',
      '### __Q2__ Quel lot ?',
    ]) {
      const base = questions(`- **Q1** Un ?\n${second}`)
      const head = questions('- **Q1** Un ?')
      const refused = roadmapPr(base, head, decided('Q1')).gates[1]
      assert.isFalse(refused.ok, second)
      assert.include(refused.message, 'Accord du propriétaire : Q2 — <raison>', second)
      assert.isTrue(roadmapPr(base, head, decided('Q2')).gates[1].ok, second)
      assert.isTrue(roadmapPr(head, base).isFollowUpPr, second)
    }
    const unnamed = questions('- Un ?')
    assert.isTrue(roadmapPr(unnamed, questions('- __Q1__ Un ?')).isFollowUpPr)
    const twins = roadmapPr(questions('- **Q1** Un ?'), questions('- **Q1** Un ?\n- __Q1__ Deux ?'))
    assert.include(twins.gates[1].message, 'identifiant Q1 en double')
    // The lot in charge is read behind it, and a lot is still not an identifier.
    const base = AGREEMENT_ROADMAP.replace('- **B1** → L05', '- __B1__ → L03')
    const removed = base
      .replace('LST-2 | à faire', 'LST-2 | fait')
      .replace('- __B1__ → L03 : premier constat\n', '')
    assert.isTrue(roadmapPr(base, removed).gates[1].ok)
    const lot = questions('- __L03__ Payer ?')
    assert.isFalse(roadmapPr(lot, questions(''), decided('L03')).gates[1].ok)
    // Marks that do not match are not bold.
    for (const text of ['- **Q1__ Un ?', '- __Q1** Un ?']) {
      assert.isFalse(roadmapPr(questions(''), questions(text)).isFollowUpPr, text)
    }
  })

  test('A123: reads any agreement line in near-linear time', ({ assert }) => {
    const resume: [string, string][] = [['AUTH-2 | en attente', 'AUTH-2 | à faire']]
    const lots = Array.from({ length: 27 }, (_, index) => `L${index + 10}`).join(', ')
    const blank = ' '.repeat(150_000)
    const lines = [
      `${lots} : raison donnée ici`,
      `L02${blank}et L03 : raison`,
      `L02${blank}et L03 — reprise après essai`,
      `L02 — reprise après essai ${'<'.repeat(150_000)}`,
    ]
    for (const line of lines) {
      const start = performance.now()
      agreementPr(resume, [line])
      assert.isBelow(performance.now() - start, 1000, line.slice(0, 40))
    }
    assert.isTrue(agreementPr(resume, [`${lots}, L02 — reprise après essai`]).gates[1].ok)
    assert.isFalse(agreementPr(resume, ['L02 — <raison <du> propriétaire>']).gates[1].ok)
    // The suffix of a split lot is part of its identifier.
    const added: [string, string][] = [
      ['END-1 | à faire |', 'END-1 | à faire |\n| L05a | Suite | ordinaire | L05 | | à faire |'],
    ]
    assert.isTrue(agreementPr(added, ['L05a, L05 — suite décidée ensemble']).gates[1].ok)
    assert.isFalse(agreementPr(added, ['L05 — suite décidée ensemble']).gates[1].ok)
  })

  const l03 = '| L03 | Listes | ordinaire | L01 | LST-1, LST-2 | à faire |\n'
  const l05 = '| L05 | Fin | ordinaire | L04 | END-1 | à faire |\n'
  const l03b = '| L03b | Listes 2 | ordinaire | L03 | LST-2 | à faire |\n'
  const splitL03: [string, string][] = [
    [l03, '| L03 | Listes 1 | ordinaire | L01 | LST-1 | à faire |\n' + l03b],
    ['surveillé | L03 |', 'surveillé | L03b |'],
  ]

  test('A121: a faithful split needs no agreement', ({ assert }) => {
    const plain = agreementPr(splitL03)
    assert.isTrue(plain.isSplitPr)
    assert.isTrue(plain.gates[1].ok, plain.gates[1].message)
    const faithful: [string, string][][] = [
      // The first lot is replaced by two new ones.
      [
        [
          l03,
          '| L03a | Listes 1 | ordinaire | L01 | LST-1 | à faire |\n' +
            '| L03b | Listes 2 | sensible | L03a | LST-2 | à faire |\n',
        ],
        ['surveillé | L03 |', 'surveillé | L03b |'],
      ],
      // The new lot comes first.
      [
        [
          l03,
          '| L03a | Listes 1 | ordinaire | L01 | LST-1 | à faire |\n' +
            '| L03 | Listes | ordinaire | L03a | LST-2 | à faire |\n',
        ],
      ],
      [splitL03[0], ['surveillé | L03 |', 'surveillé | L03, L03b |']],
    ]
    for (const changes of faithful) {
      const result = agreementPr(changes)
      assert.isTrue(result.isSplitPr)
      assert.isTrue(result.gates[1].ok, result.gates[1].message)
    }
  })

  test('A121: a split never hides another change', ({ assert }) => {
    const cases: [string, [string, string][], string][] = [
      ['content', [...splitL03, ['| Fin |', '| Tout autre chose |']], 'L05'],
      ['level', [...splitL03, ['| Fin | ordinaire', '| Fin | sensible']], 'L05'],
      ['dependency', [...splitL03, ['L04 | END-1', 'L04, L01 | END-1']], 'L05'],
      ['milestone', [...splitL03, ['| L05 | Fin', '\n## Jalon 2\n| L05 | Fin']], 'L05'],
      ['criteria order', [...splitL03, ['AUTH-1, AUTH-2', 'AUTH-2, AUTH-1']], 'L02'],
      [
        'lot order',
        [
          ['| L02 | Attente | sensible | L01 | AUTH-1, AUTH-2 | en attente |\n', ''],
          [
            l03,
            l03.replace('LST-1, LST-2', 'LST-1') +
              l03b +
              '| L02 | Attente | sensible | L01 | AUTH-1, AUTH-2 | en attente |\n',
          ],
          splitL03[1],
        ],
        'L03',
      ],
      [
        'level of the split lot',
        [...splitL03, ['Listes 1 | ordinaire', 'Listes 1 | sensible']],
        'L03',
      ],
      ['dependency of the new lot', [...splitL03, ['L03 | LST-2', 'L03, L02 | LST-2']], 'L03b'],
      ['dependency of the split lot', [...splitL03, ['L01 | LST-1', 'L01, L02 | LST-1']], 'L03'],
      ['new lot elsewhere', [...splitL03, [l03b, ''], [l05, l05 + l03b]], 'L03, L04, L03b, LST-2'],
      [
        'new lot in another milestone',
        [...splitL03, [l03b, `\n## Jalon 2\n${l03b}\n## Jalon 1\n`]],
        'L03, L04, L03b, LST-2',
      ],
    ]
    for (const [label, changes, ids] of cases) {
      const without = agreementPr(changes)
      assert.isFalse(without.gates[1].ok, label)
      assert.isTrue(without.isSplitPr, label)
      assert.include(without.gates[1].message, `Accord du propriétaire : ${ids} — <raison>`, label)
      const named = agreementPr(changes, [decided(ids)]).gates[1]
      assert.isTrue(named.ok, `${label}: ${named.message}`)
      assert.isFalse(agreementPr(changes, [decided('L01')]).gates[1].ok, label)
    }
  })

  test('A121: a criterion that joins an existing lot, or a mixed lot, is named', ({ assert }) => {
    const joined: [string, string][] = [
      ...splitL03,
      ['AUTH-1, AUTH-2', 'AUTH-1'],
      ['LST-1 | à faire', 'LST-1, AUTH-2 | à faire'],
      ['Listes 1 | ordinaire', 'Listes 1 | sensible'],
    ]
    assert.isFalse(agreementPr(joined, [decided('L03')]).gates[1].ok)

    const base = AGREEMENT_ROADMAP.replace('END-1 |', 'END-1, END-2 |').replace(
      'WSH-1 |',
      'WSH-1, WSH-2 |'
    )
    const run = (head: string, ...agreements: string[]) => roadmapPr(base, head, ...agreements)
    const split = base
      .replace(l03, splitL03[0][1])
      .replace('surveillé | L03 |', 'surveillé | L03b |')
    const existing = split
      .replace('END-1, END-2 |', 'END-1 |')
      .replace('WSH-1, WSH-2 |', 'WSH-1, WSH-2, END-2 |')
    assert.isTrue(run(existing).isSplitPr)
    assert.isFalse(run(existing).gates[1].ok)
    assert.isTrue(run(existing, decided('END-2, L05, L04')).gates[1].ok)

    const mixed = base
      .replace(
        'WSH-1, WSH-2 | à faire |',
        'WSH-1 | à faire |\n| L04b | Mixte | surveillé | L04 | WSH-2, END-2 | à faire |'
      )
      .replace('L04 | END-1, END-2 |', 'L04b | END-1 |')
    const result = run(mixed)
    assert.isTrue(result.isSplitPr)
    assert.isFalse(result.gates[1].ok)
    assert.include(result.gates[1].message, 'END-2 passé de L05 à L04b')

    // The dependencies of another lot keep their list and their order.
    const chain = base.replace('L04 | END-1', 'L04, L01 | END-1')
    const chainSplit = split.replace('L04 | END-1', 'L04, L01 | END-1')
    assert.isTrue(roadmapPr(chain, chainSplit).gates[1].ok)
    for (const dependsOn of ['L04 | END-1', 'L01, L04 | END-1']) {
      const head = chainSplit.replace('L04, L01 | END-1', dependsOn)
      assert.isTrue(roadmapPr(chain, head).isSplitPr, dependsOn)
      assert.isFalse(roadmapPr(chain, head).gates[1].ok, dependsOn)
      assert.isTrue(roadmapPr(chain, head, decided('L05')).gates[1].ok, dependsOn)
    }

    // A lot replaced by its parts keeps its place, and all its criteria go to them.
    const parts =
      '| L03a | Listes 1 | ordinaire | L01 | LST-1 | à faire |\n' +
      '| L03b | Listes 2 | ordinaire | L03a | LST-2 | à faire |\n'
    const later = base
      .replace(l03, '')
      .replace('surveillé | L03 |', 'surveillé | L03b |')
      .replace('END-2 | à faire |\n', `END-2 | à faire |\n${parts}`)
    assert.isTrue(run(later).isSplitPr)
    assert.isFalse(run(later).gates[1].ok)
    assert.isTrue(run(later, decided('L03')).gates[1].ok)
    const wide = base.replace('LST-1, LST-2 |', 'LST-1, LST-2, LST-3 |')
    const leaked = base
      .replace(l03, parts)
      .replace('L03 | WSH-1, WSH-2 |', 'L03b | WSH-1, WSH-2, LST-3 |')
    assert.isTrue(roadmapPr(wide, leaked).isSplitPr)
    assert.isFalse(roadmapPr(wide, leaked).gates[1].ok)
    assert.include(roadmapPr(wide, leaked).gates[1].message, 'lot L03 retiré')

    // Renaming a lot under cover of another split is not a split.
    const renamed = split.replace('| L05 | Fin', '| L06 | Fin')
    assert.isTrue(run(renamed).isSplitPr)
    assert.isFalse(run(renamed).gates[1].ok)
  })
})

test.group('scripts/gates — finding lines in reviews', () => {
  const reviewGate = (bodyExtra: string, bloquants = 0) =>
    evaluateGates(
      validL01Pr({
        comments: [
          makeReviewComment({ bodyExtra, bloquants }),
          makeReviewComment({ id: 2, kind: 'attaque' }),
        ],
      })
    ).gates[3]

  test('G1: a bullet about a lot or a version is not a finding', ({ assert }) => {
    const prose = [
      '- L02 passé à « fait » sans erreur.',
      '- L03 (dépendance, commande) : passe.',
      '- v1 reste dans le périmètre prévu.',
      '* L100 relu avec sa spec.',
    ]
    assert.deepEqual(
      prose.filter((line) => !reviewGate(line).ok),
      []
    )
    const refused = [
      '- L02 — critique — `a.ts:1` — Scenario',
      '- L02 — contenu relu',
      '- L02: contenu relu',
      '- L02 à corriger dans la spec',
      '- L02 critique `a.ts:1` Scenario',
      '- L02  — contenu relu',
      '- L02 (Suggestion) relire la spec',
      '- L02 bloquant',
      '- L02 (_bloquant_)',
      '- **L02** relu',
      '- L2 relu avec sa spec',
      '- V1 relu avec sa spec',
      '- R1 relu avec sa spec',
      '- r1 relu avec sa spec',
      '- v1 — critique — `a.ts:1` — Scenario',
    ]
    assert.deepEqual(
      refused.filter((line) => reviewGate(line).ok),
      []
    )
    assert.include(reviewGate(refused[1]).message, 'fichier:ligne')
    assert.isFalse(reviewGate('- L02 — bloquant — `a.ts:1` — Scenario').ok)
  })

  test('G1: a finding may cite a line range or a bracketed path', ({ assert }) => {
    const locations = [
      '`app/x.ts:12-18`',
      '`app/x.ts:12–18`',
      'app/x.ts:12-18',
      '`pages/[id].vue:3`',
      '`pages/[...slug]/[[tab]].vue:3-9`',
      '`app/x.ts:12-18`, `pages/[id].vue:3`',
    ]
    for (const location of locations) {
      assert.isTrue(reviewGate(`- R1 — à corriger — ${location} — Scenario`).ok, location)
      const blocking = reviewGate(`- R1 — bloquant — ${location} — Scenario`, 1).message
      assert.notInclude(blocking, 'illisible')
      assert.include(blocking, 'bloquant R1 non résolu')
    }
    for (const location of [
      '`app/x.ts`',
      '`app/x.ts:12-`',
      '`app/x.ts:-18`',
      '`app/x.ts:12-18-20`',
      '`pages/[id.vue:3`',
      '`pages/id].vue:3`',
      '`pages/[].vue:3`',
      '`pages/[id].vue`',
    ]) {
      assert.isFalse(reviewGate(`- R1 — à corriger — ${location} — Scenario`).ok, location)
    }
  })

  test('R75: a finding may carry its identifier in either bold', ({ assert }) => {
    for (const id of ['**R1**', '__R1__']) {
      const minor = reviewGate(`- ${id} — à corriger — \`app/x.ts:1\` — Scenario`)
      assert.isTrue(minor.ok, minor.message)
      const blocking = `- ${id} — bloquant — \`app/x.ts:1\` — Scenario`
      assert.include(reviewGate(blocking, 1).message, 'bloquant R1 non résolu')
      assert.isFalse(reviewGate(blocking).ok, id)
    }
  })

  test('G2: an underlined severity outside a finding line is refused', ({ assert }) => {
    const refused = [
      'Un défaut _bloquant_ reste ouvert.',
      'Un défaut __bloquant__ reste ouvert.',
      'Des écarts ___bloquants___ restent ouverts.',
      'Faille _Bloquante_.',
      '_bloquant : a.ts:1_',
      'Un défaut *bloquant* reste ouvert.',
    ]
    assert.deepEqual(
      refused.filter((line) => reviewGate(line).ok),
      []
    )
    assert.isTrue(reviewGate('- R1 — fermé. Ancien _bloquant_.').ok)
    assert.isTrue(reviewGate('Aucun _blocage_ constaté.').ok)
  })

  test('R73: a severity hint is a whole word', ({ assert }) => {
    for (const line of [
      '- L02 corrigerait le problème au prochain jalon.',
      '- v1 suggestionne un autre ordre.',
      'Le débloquant attendu est arrivé.',
      'Le bloquantisme est un mot inventé.',
    ]) {
      assert.isTrue(reviewGate(line).ok, line)
    }
    for (const line of [
      '- L02 à corriger',
      '- L02 (à _corriger_) relire',
      '- L02 À CORRIGER : relire la spec',
      '- L02 Suggestions de relecture',
      '- L02 _suggestion_ relire',
      '- L02 relire a.ts:1',
      'Deux défauts bloquants.',
      'Une faille bloquante·s.',
      'Un défaut (bloquant).',
    ]) {
      assert.isFalse(reviewGate(line).ok, line)
    }
  })
})

test.group('scripts/gates — both paths of a renamed file count', () => {
  const renamed = (
    previousFilename: string,
    filename: string,
    baseContent: string,
    headContent = baseContent
  ) => ({ filename, previousFilename, status: 'renamed', baseContent, headContent })
  const gates = (...files: PullRequestFile[]) => evaluateGates(validL01Pr({ files })).gates

  test('R71: a spec renamed out of the specs keeps its criteria under gate 5', ({ assert }) => {
    const one = '- **LST-1** First text.\n- **LST-2** Second text.'
    const two = {
      filename: 'docs/features/two.md',
      status: 'modified',
      baseContent: '',
      headContent: '- **LST-1** Weaker text.',
    }
    const left = gates(renamed('docs/features/one.md', 'docs/notes.md', one), two)[4]
    assert.isFalse(left.ok)
    for (const id of ['LST-1', 'LST-2']) {
      assert.include(
        left.message,
        `critère ${id} retiré ou réécrit dans docs/notes.md (ancien : docs/features/one.md)`
      )
    }
    // Between two specs, only what changes is reported; a spec made from a note loses nothing.
    assert.isTrue(gates(renamed('docs/features/one.md', 'docs/features/1.md', one))[4].ok)
    const rewritten = gates(
      renamed('docs/features/one.md', 'docs/features/1.md', one, one.replace('First', 'Other'))
    )[4]
    assert.include(rewritten.message, 'critère LST-1 retiré ou réécrit dans docs/features/1.md')
    assert.notInclude(rewritten.message, 'LST-2')
    assert.isTrue(gates(renamed('docs/notes.md', 'docs/features/1.md', one, two.headContent))[4].ok)

    const unreadable = {
      ...renamed('docs/features/one.md', 'docs/notes.md', ''),
      headContent: undefined,
    }
    assert.include(gates(unreadable)[4].message, 'contenu indisponible')
  })

  test('R71: a lint configuration or a test renamed away is reported', ({ assert }) => {
    const config = gates(renamed('eslint.config.js', 'docs/old_eslint.txt', 'export default []'))[4]
    assert.isFalse(config.ok)
    assert.include(config.message, 'configuration lint/TypeScript modifiée')
    assert.include(config.message, 'eslint.config.js')
    assert.isFalse(gates(renamed('docs/a.txt', 'eslint.config.js', 'export default []'))[4].ok)

    const spec = `test('works', ({ assert }) => { assert.isTrue(true) })`
    const helper = 'export const add = (a: number, b: number) => a + b'
    for (const [from, to, source] of [
      ['tests/unit/a.spec.ts', 'tests/unit/a.ts', spec],
      ['tests/unit/a.spec.ts', 'tests/functional/a.spec.ts', spec],
      ['tests/helpers/add.ts', 'app/add.ts', helper],
      ['tests/helpers/add.ts', 'tests/helpers/add.txt', helper],
    ]) {
      const result = gates(renamed(from, to, source))[4]
      assert.isFalse(result.ok, to)
      assert.include(result.message, `renommé hors de sa suite : ${from} -> ${to}`)
    }
    assert.isTrue(gates(renamed('tests/unit/a.spec.ts', 'tests/unit/b.spec.ts', spec))[4].ok)
    assert.isTrue(gates(renamed('tests/helpers/add.ts', 'tests/helpers/sum.ts', helper))[4].ok)
  })

  test('R71: a directive counts only once its file is code', ({ assert }) => {
    const source = '// @ts-nocheck\nexport const a = 1'
    assert.isFalse(gates(renamed('docs/a.txt', 'app/a.ts', source))[4].ok)
    assert.isTrue(gates(renamed('app/a.ts', 'docs/a.txt', 'export const a = 1', source))[4].ok)
    assert.isTrue(gates(renamed('app/a.ts', 'app/b.ts', source))[4].ok)
    const unreadable = { ...renamed('app/a.ts', 'docs/a.txt', ''), baseContent: undefined }
    assert.include(gates(unreadable)[4].message, 'contenu indisponible')
  })

  test('R71: a gate PR allows neither path outside the gates', ({ assert }) => {
    const mixed = (...files: PullRequestFile[]) =>
      evaluateGates(
        validL01Pr({
          baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
          headRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
          hasSecrecyRoutesAtHead: true,
          secrecyRoutesNonEmptyAtHead: true,
          files,
          comments: [
            makeReviewComment({ id: 1, kind: 'relecture' }),
            makeReviewComment({ id: 2, kind: 'attaque' }),
          ],
        })
      )
    const code = 'export const a = 1'
    const gate = renamed('scripts/gates/a.ts', 'scripts/gates/b.ts', code)
    for (const files of [
      [renamed('app/a.ts', 'scripts/gates/a.ts', code)],
      [renamed('scripts/gates/a.ts', 'app/a.ts', code)],
      [gate, renamed('app/a.ts', 'tests/unit/scripts/a.ts', code)],
      [gate, renamed('app/a.md', 'docs/a.md', 'Text')],
    ]) {
      const result = mixed(...files)
      assert.isTrue(result.isGateChangePr)
      assert.isFalse(result.gates[3].ok, files.at(-1)!.filename)
      assert.include(result.gates[3].message, 'PR séparée')
    }
    const pkg = {
      filename: 'package.json',
      status: 'modified',
      baseContent: '{"scripts":{"lint":"eslint ."}}',
      headContent: '{"scripts":{"lint":"eslint app"}}',
    }
    // Without a control script, `package.json` is not a gate.
    const dependency = { ...pkg, headContent: '{"scripts":{"lint":"eslint ."},"dependencies":{}}' }
    assert.isFalse(mixed(gate, dependency).gates[3].ok)
    assert.isTrue(mixed(gate, pkg, renamed('docs/a.md', 'docs/b.md', 'Text')).gates[3].ok)
  })

  test('R71: a file renamed to the roadmap is not a follow-up PR', ({ assert }) => {
    const file = renamed('docs/old.md', 'docs/roadmap.md', '', AGREEMENT_ROADMAP)
    assert.isTrue(agreementPr([]).isFollowUpPr)
    assert.isFalse(agreementPr([], [], { files: [file] }).isFollowUpPr)
  })
})
