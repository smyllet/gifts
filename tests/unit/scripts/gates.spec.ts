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
    assert.isTrue(run(cases[0], 'Accord du propriétaire : reprise validée').ok)
    assert.isFalse(run(cases[0], 'Accord du propriétaire : reprise validée', 'contributor').ok)
    assert.isTrue(run(base + '\n## Bilan des lots\n| L01 | #1 |').isFollowUpPr)
    assert.isTrue(
      run(cases[2].replace('INS-6, INS-7, SEC-1 | à faire', 'INS-6, INS-7, SEC-1 | fait')).gates[1]
        .ok
    )
  })
})

test.group('scripts/gates — pre-L02 regressions', () => {
  test('A42: requires a visible, substantive owner agreement and shows it', ({ assert }) => {
    const base = BASE_ROADMAP_L01_DONE + '\n## Questions en attente\n- Question still open\n'
    const run = (body: string) =>
      evaluateGates(
        validL01Pr({
          baseRoadmapMarkdown: base,
          headRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
          files: [{ filename: 'docs/roadmap.md', status: 'modified' }],
          body,
        })
      ).gates[1]
    const agreement = 'Accord du propriétaire : Le retour confirme la reprise.'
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
      ].map((reason) => 'Accord du propriétaire : ' + reason),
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
      body = 'Accord du propriétaire : Retours du premier jalon validés.'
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
