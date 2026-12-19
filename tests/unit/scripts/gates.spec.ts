import { test } from '@japa/runner'
import {
  EXPECTED_CI_JOBS,
  evaluateGates,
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
| L05 | Admin | ordinaire | L04 | ADM-1 | à faire |
`

const HEAD_ROADMAP_L01_DONE = `
| Lot | Contenu | Niveau | Dépend de | Critères | Statut |
|---|---|---|---|---|---|
| L01 | Projet | surveillé | — | INS-5, INS-8, INS-9, DEP-4 | fait |
| L02 | UI | surveillé | L01 | INS-6, INS-7, SEC-1 | à faire |
| L05 | Admin | ordinaire | L04 | ADM-1 | à faire |
`

const BASE_ROADMAP_L01_DONE = HEAD_ROADMAP_L01_DONE

const HEAD_ROADMAP_L02_DONE = `
| Lot | Contenu | Niveau | Dépend de | Critères | Statut |
|---|---|---|---|---|---|
| L01 | Projet | surveillé | — | INS-5, INS-8, INS-9, DEP-4 | fait |
| L02 | UI | surveillé | L01 | INS-6, INS-7, SEC-1 | fait |
| L05 | Admin | ordinaire | L04 | ADM-1 | à faire |
`

const BASE_ROADMAP_L02_DONE = HEAD_ROADMAP_L02_DONE

const BASE_ROADMAP_L02_DONE_WITH_L03 = `
| Lot | Contenu | Niveau | Dépend de | Critères | Statut |
|---|---|---|---|---|---|
| L01 | Projet | surveillé | — | INS-5, INS-8, INS-9, DEP-4 | fait |
| L02 | UI | surveillé | L01 | INS-6, INS-7, SEC-1 | fait |
| L03 | Auth | sensible | L02 | AUTH-1 | à faire |
| L05 | Admin | ordinaire | L04 | ADM-1 | à faire |
`

const HEAD_ROADMAP_L03_DONE = `
| Lot | Contenu | Niveau | Dépend de | Critères | Statut |
|---|---|---|---|---|---|
| L01 | Projet | surveillé | — | INS-5, INS-8, INS-9, DEP-4 | fait |
| L02 | UI | surveillé | L01 | INS-6, INS-7, SEC-1 | fait |
| L03 | Auth | sensible | L02 | AUTH-1 | fait |
| L05 | Admin | ordinaire | L04 | ADM-1 | à faire |
`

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
  createdAt?: string
}): PullRequestComment {
  const kind = opts.kind ?? 'relecture'
  const sha = opts.sha ?? HEAD_SHA
  const lotAuthor = opts.lotAuthor ?? 'Google'
  const reviewAuthor = opts.reviewAuthor ?? 'OpenAI'
  const bloquants = opts.bloquants ?? 0
  const accepted = opts.accepted ?? 'aucun'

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
      'Vérifié : spec, tests, sécurité.',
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
        patch: '+export default class HealthChecksController {}',
      },
      {
        filename: 'docs/roadmap.md',
        status: 'modified',
        patch:
          '-| L01 | Projet | surveillé | — | INS-5, INS-8, INS-9, DEP-4 | à faire |\n+| L01 | Projet | surveillé | — | INS-5, INS-8, INS-9, DEP-4 | fait |',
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

test.group('scripts/gates', () => {
  test('passes all 5 gates on a valid L01 PR', ({ assert }) => {
    const result = evaluateGates(validL01Pr())
    assert.isTrue(result.ok, result.gates.map((g) => `${g.gate}:${g.ok}:${g.message}`).join('\n'))
    assert.equal(result.gates.length, 5)
  })

  test('attack: rejects PR from a fork', ({ assert }) => {
    const result = evaluateGates(
      validL01Pr({
        headRepoFork: true,
        headRepoFullName: 'attacker/gifts',
      })
    )
    assert.isFalse(result.ok)
    assert.isFalse(result.gates[0].ok)
  })

  test('attack: rejects branch behind main', ({ assert }) => {
    const result = evaluateGates(validL01Pr({ behindBy: 2 }))
    assert.isFalse(result.ok)
    assert.isFalse(result.gates[0].ok)
  })

  test('attack: rejects skipped or missing CI job', ({ assert }) => {
    const checksWithSkipped = greenChecks().map((c) =>
      c.name === 'docker' ? { ...c, conclusion: 'skipped' } : c
    )
    const resultSkipped = evaluateGates(validL01Pr({ checkRuns: checksWithSkipped }))
    assert.isFalse(resultSkipped.ok)
    assert.isFalse(resultSkipped.gates[0].ok)

    const checksWithMissing = greenChecks().filter((c) => c.name !== 'browser')
    const resultMissing = evaluateGates(validL01Pr({ checkRuns: checksWithMissing }))
    assert.isFalse(resultMissing.ok)
    assert.isFalse(resultMissing.gates[0].ok)
  })

  test('attack: ignores review comments written by third-party accounts', ({ assert }) => {
    const result = evaluateGates(
      validL01Pr({
        comments: [
          makeReviewComment({ id: 1, authorLogin: 'random-user', kind: 'relecture' }),
          makeReviewComment({ id: 2, authorLogin: 'random-user', kind: 'attaque' }),
        ],
      })
    )
    assert.isFalse(result.ok)
    assert.isFalse(result.gates[3].ok)
  })

  test('attack: rejects review on an old SHA', ({ assert }) => {
    const result = evaluateGates(
      validL01Pr({
        comments: [
          makeReviewComment({ id: 1, kind: 'relecture', sha: OLD_SHA }),
          makeReviewComment({ id: 2, kind: 'attaque', sha: HEAD_SHA }),
        ],
      })
    )
    assert.isFalse(result.ok)
    assert.isFalse(result.gates[3].ok)
  })

  test('attack: rejects relecture review from the same provider as lot author', ({ assert }) => {
    const result = evaluateGates(
      validL01Pr({
        comments: [
          makeReviewComment({
            id: 1,
            kind: 'relecture',
            lotAuthor: 'Google',
            reviewAuthor: 'google',
          }),
          makeReviewComment({
            id: 2,
            kind: 'attaque',
            lotAuthor: 'Google',
            reviewAuthor: 'OpenAI',
          }),
        ],
      })
    )
    assert.isFalse(result.ok)
    assert.isFalse(result.gates[3].ok)
  })

  test('attack: never silently ignores an earlier blocking review on the same SHA', ({
    assert,
  }) => {
    const result = evaluateGates(
      validL01Pr({
        comments: [
          makeReviewComment({
            id: 1,
            kind: 'relecture',
            bloquants: 1,
            createdAt: '2026-12-19T12:00:00Z',
          }),
          makeReviewComment({
            id: 2,
            kind: 'relecture',
            bloquants: 0,
            createdAt: '2026-12-19T12:05:00Z',
          }),
          makeReviewComment({ id: 3, kind: 'attaque', bloquants: 0 }),
        ],
      })
    )
    assert.isFalse(result.ok)
    assert.isFalse(result.gates[3].ok)
  })

  test('requires visuel review when an inertia screen file changes', ({ assert }) => {
    const pr = validL01Pr({
      files: [
        {
          filename: 'inertia/pages/home.vue',
          status: 'added',
          patch: '+<template><h1/></template>',
        },
      ],
    })
    const withoutVisual = evaluateGates(pr)
    assert.isFalse(withoutVisual.ok)
    assert.isFalse(withoutVisual.gates[3].ok)

    const withVisual = evaluateGates({
      ...pr,
      comments: [
        ...pr.comments,
        makeReviewComment({
          id: 3,
          kind: 'visuel',
          lotAuthor: 'Google',
          reviewAuthor: 'Anthropic',
        }),
      ],
    })
    assert.isTrue(withVisual.ok)
  })

  test('gate 3 fails once L02 is done if tests/secrecy/routes.ts is missing', ({ assert }) => {
    const result = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
        headRoadmapMarkdown: HEAD_ROADMAP_L02_DONE,
        hasSecrecyRoutesAtHead: false,
        secrecyRoutesNonEmptyAtHead: false,
      })
    )
    assert.isFalse(result.ok)
    assert.isFalse(result.gates[2].ok)

    const withRoutes = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
        headRoadmapMarkdown: HEAD_ROADMAP_L02_DONE,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
      })
    )
    assert.isTrue(withRoutes.ok)
  })

  test('gate 5 detects weakened tests and lint suppressions unless matched by accepted Assouplissement', ({
    assert,
  }) => {
    const disableComment = ['//', 'eslint-disable-next-line'].join(' ')
    const prWithWeakening = validL01Pr({
      files: [
        {
          filename: 'app/controllers/health_checks_controller.ts',
          status: 'modified',
          patch: `+${disableComment}\n+export default class HealthChecksController {}`,
        },
      ],
    })

    const rejected = evaluateGates(prWithWeakening)
    assert.isFalse(rejected.ok)
    assert.isFalse(rejected.gates[4].ok)

    const relaxationText = 'eslint-disable temporaire sur health_checks_controller.ts'
    const accepted = evaluateGates({
      ...prWithWeakening,
      body: `Lot L01\nAssouplissement : ${relaxationText}`,
      comments: [
        makeReviewComment({ id: 1, kind: 'relecture', accepted: relaxationText }),
        makeReviewComment({ id: 2, kind: 'attaque' }),
      ],
    })
    assert.isTrue(accepted.ok)

    // Non-owner PR body cannot declare an Assouplissement
    const forgedByThirdParty = evaluateGates({
      ...prWithWeakening,
      authorLogin: 'attacker',
      body: `Assouplissement : ${relaxationText}`,
      comments: [
        makeReviewComment({ id: 1, kind: 'relecture', accepted: relaxationText }),
        makeReviewComment({ id: 2, kind: 'attaque' }),
      ],
    })
    assert.isFalse(forgedByThirdParty.ok)
    assert.isFalse(forgedByThirdParty.gates[4].ok)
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
            patch: '+| L01 | #1 | 1 | 0 | OK |',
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
        files: [{ filename: 'docs/roadmap.md', status: 'modified', patch: '+fait' }],
        comments: [],
      })
    )
    assert.isFalse(disguisedLotPr.isFollowUpPr)
    assert.isFalse(disguisedLotPr.ok)
  })

  test('changing gate files after L02 requires a separate PR reviewed as sensible', ({
    assert,
  }) => {
    // Mixed with app code -> rejected
    const mixed = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        headRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          { filename: 'scripts/gates.ts', status: 'modified', patch: '+// tweak' },
          {
            filename: 'app/controllers/health_checks_controller.ts',
            status: 'modified',
            patch: '+// mix',
          },
        ],
      })
    )
    assert.isTrue(mixed.isGateChangePr)
    assert.isFalse(mixed.ok)
    assert.isFalse(mixed.gates[3].ok)

    // Separate PR with only relecture (no attaque) -> rejected because sensible requires attaque
    const missingAttack = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        headRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [{ filename: 'scripts/gates.ts', status: 'modified', patch: '+// tweak' }],
        comments: [makeReviewComment({ id: 1, kind: 'relecture' })],
      })
    )
    assert.isTrue(missingAttack.isGateChangePr)
    assert.isFalse(missingAttack.ok)
    assert.isFalse(missingAttack.gates[3].ok)

    // Separate PR with relecture + attaque -> passes
    const validGatePr = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        headRoadmapMarkdown: BASE_ROADMAP_L02_DONE,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [{ filename: 'scripts/gates.ts', status: 'modified', patch: '+// tweak' }],
        comments: [
          makeReviewComment({ id: 1, kind: 'relecture' }),
          makeReviewComment({ id: 2, kind: 'attaque' }),
        ],
      })
    )
    assert.isTrue(validGatePr.isGateChangePr)
    assert.isTrue(validGatePr.ok)
  })

  test('A13: honest L02 PR completing gate files and honest L03 PR afterwards both pass', ({
    assert,
  }) => {
    const l02Pr = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
        headRoadmapMarkdown: HEAD_ROADMAP_L02_DONE,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          { filename: 'adonisrc.ts', status: 'modified', patch: '+// add browser and secrecy' },
          {
            filename: '.github/workflows/ci.yml',
            status: 'modified',
            patch: '+pnpm test browser',
          },
          { filename: 'tests/secrecy/routes.ts', status: 'added', patch: '+export default []' },
          { filename: 'tests/browser/home.spec.ts', status: 'added', patch: '+test()' },
          { filename: 'inertia/pages/home.vue', status: 'modified', patch: '+<h1>Gifts</h1>' },
          { filename: 'docs/roadmap.md', status: 'modified', patch: '+fait' },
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
    assert.isTrue(l02Pr.ok, l02Pr.gates.map((g) => `${g.gate}:${g.message}`).join('\n'))

    const l03Pr = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE_WITH_L03,
        headRoadmapMarkdown: HEAD_ROADMAP_L03_DONE,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          { filename: 'tests/secrecy/routes.ts', status: 'modified', patch: '+// auth route' },
          { filename: 'tests/browser/auth.spec.ts', status: 'added', patch: '+test()' },
          { filename: 'docs/roadmap.md', status: 'modified', patch: '+fait' },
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

  test('A1: package.json scripts change triggers gate regime, dependency addition does not', ({
    assert,
  }) => {
    const depOnly = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE_WITH_L03,
        headRoadmapMarkdown: HEAD_ROADMAP_L03_DONE,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          {
            filename: 'package.json',
            status: 'modified',
            baseContent: JSON.stringify({
              scripts: { check: 'pnpm lint' },
              dependencies: {},
            }),
            headContent: JSON.stringify({
              scripts: { check: 'pnpm lint' },
              dependencies: { luxon: '^3.7.2' },
            }),
          },
          { filename: 'docs/roadmap.md', status: 'modified', patch: '+fait' },
        ],
      })
    )
    assert.isFalse(depOnly.isGateChangePr)
    assert.isTrue(depOnly.ok)

    const scriptsChanged = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE_WITH_L03,
        headRoadmapMarkdown: HEAD_ROADMAP_L03_DONE,
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        files: [
          {
            filename: 'package.json',
            status: 'modified',
            baseContent: JSON.stringify({ scripts: { lint: 'eslint .' } }),
            headContent: JSON.stringify({ scripts: { lint: 'true' } }),
          },
        ],
      })
    )
    assert.isTrue(scriptsChanged.isGateChangePr)
    assert.isFalse(scriptsChanged.ok)
  })

  test('R4/A2/A3/A14: roadmap level, dependencies, content, and criteria cannot be tampered', ({
    assert,
  }) => {
    // A2: downgrading level in PR roadmap still requires attaque from main's level
    const downgradedLevel = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE_WITH_L03,
        headRoadmapMarkdown: HEAD_ROADMAP_L03_DONE.replace('sensible', 'ordinaire'),
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
        comments: [makeReviewComment({ id: 1, kind: 'relecture' })],
      })
    )
    assert.isFalse(downgradedLevel.ok)

    // A14: L05 cannot pass to fait while L04 is not fait
    const skippedDep = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE_WITH_L03,
        headRoadmapMarkdown: BASE_ROADMAP_L02_DONE_WITH_L03.replace(
          '| L05 | Admin | ordinaire | L04 | ADM-1 | à faire |',
          '| L05 | Admin | ordinaire | L04 | ADM-1 | fait |'
        ),
        hasSecrecyRoutesAtHead: true,
        secrecyRoutesNonEmptyAtHead: true,
      })
    )
    assert.isFalse(skippedDep.ok)
    assert.isFalse(skippedDep.gates[1].ok)

    // R4/A14: follow-up PR cannot alter lot content or dependencies
    const tamperedFollowUp = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L02_DONE_WITH_L03,
        headRoadmapMarkdown: BASE_ROADMAP_L02_DONE_WITH_L03.replace('| Auth |', '| Rien |'),
        files: [{ filename: 'docs/roadmap.md', status: 'modified', patch: '-Auth\n+Rien' }],
        comments: [],
      })
    )
    assert.isFalse(tamperedFollowUp.isFollowUpPr)
    assert.isFalse(tamperedFollowUp.ok)
  })

  test('R5: ignores check runs from other workflows even with higher ID', ({ assert }) => {
    const checks = [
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
    const result = evaluateGates(validL01Pr({ checkRuns: checks }))
    assert.isFalse(result.ok)
    assert.isFalse(result.gates[0].ok)
  })

  test('R7/R8/A6/A7/A8: Gate 5 enforces 1-to-1 relaxations, exempts .adonisjs, and catches renames, criterion rewrites, and inline/nested eslint bypasses', ({
    assert,
  }) => {
    // R7: one relaxation covers only one weakening, not an unrelated test deletion
    const twoWeakeningsOneRelax = evaluateGates(
      validL01Pr({
        body: 'Lot L01\nAssouplissement : eslint-disable temporaire sur health_checks_controller.ts',
        files: [
          {
            filename: 'app/controllers/health_checks_controller.ts',
            status: 'modified',
            patch: '+// eslint-disable-next-line\n+export default class A {}',
          },
          {
            filename: 'tests/functional/instance/health.spec.ts',
            status: 'modified',
            patch: "-  test('INS-5 ok', () => {})",
          },
        ],
        comments: [
          makeReviewComment({
            id: 1,
            kind: 'relecture',
            accepted: 'eslint-disable temporaire sur health_checks_controller.ts',
          }),
          makeReviewComment({ id: 2, kind: 'attaque' }),
        ],
      })
    )
    assert.isFalse(twoWeakeningsOneRelax.ok)
    assert.isFalse(twoWeakeningsOneRelax.gates[4].ok)

    // R8: .adonisjs/ generated files are exempted
    const adonisGenerated = evaluateGates(
      validL01Pr({
        files: [
          {
            filename: '.adonisjs/client/registry/index.ts',
            status: 'modified',
            patch: '+/* eslint-disable */\n+export const registry = {}',
          },
        ],
      })
    )
    assert.isTrue(adonisGenerated.ok)

    // A6: renaming test file out of its suite fails Gate 5
    const renamedOut = evaluateGates(
      validL01Pr({
        files: [
          {
            filename: 'tests/secrecy/health.spec.ts',
            previousFilename: 'tests/functional/instance/health.spec.ts',
            status: 'renamed',
            patch: '',
          },
        ],
      })
    )
    assert.isFalse(renamedOut.gates[4].ok)

    // A7: rewriting criterion text fails Gate 5
    const rewrittenCriterion = evaluateGates(
      validL01Pr({
        files: [
          {
            filename: 'docs/features/01-instance.md',
            status: 'modified',
            patch: '- - **INS-5** Old text\n+ - **INS-5** New text',
          },
        ],
      })
    )
    assert.isFalse(rewrittenCriterion.gates[4].ok)

    // A8: /* eslint eqeqeq: 'off' */ and nested eslint.config.js fail Gate 5
    const inlineEslint = evaluateGates(
      validL01Pr({
        files: [
          {
            filename: 'app/controllers/health_checks_controller.ts',
            status: 'modified',
            patch: "+/* eslint eqeqeq: 'off' */",
          },
        ],
      })
    )
    assert.isFalse(inlineEslint.gates[4].ok)

    const nestedEslintConfig = evaluateGates(
      validL01Pr({
        files: [{ filename: 'app/eslint.config.js', status: 'added', patch: '+export default []' }],
      })
    )
    assert.isFalse(nestedEslintConfig.gates[4].ok)
  })

  test('R9/R11/A10/A11/A15: dismissed blocker requires pilot reason + second reviewer agreement, NFC/single-space, closed providers, and no indented/malformed reviews', ({
    assert,
  }) => {
    // R11: single space + NFD decomposed accent
    const nfdReview: PullRequestComment = {
      id: 1,
      authorLogin: 'repo-owner',
      createdAt: '2026-12-19T12:00:00Z',
      body: [
        'Avis : relecture',
        `SHA : ${HEAD_SHA}`,
        "Auteur du lot : Google Auteur de l'avis : OpenAI",
        `Bloquants : 0   A\u0300 corriger : 1   Suggestions : 0`,
        'Assouplissements accepte\u0301s : aucun',
      ].join('\n'),
    }
    const r11Ok = evaluateGates(
      validL01Pr({
        comments: [nfdReview, makeReviewComment({ id: 2, kind: 'attaque' })],
      })
    )
    assert.isTrue(r11Ok.ok, r11Ok.gates.map((g) => `${g.gate}:${g.message}`).join('\n'))

    // A10: malformed owner review fails Gate 4
    const malformed = evaluateGates(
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
    )
    assert.isFalse(malformed.gates[3].ok)

    // A11: inconsistent lotAuthorProvider across reviews fails Gate 4
    const inconsistentAuthor = evaluateGates(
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
    )
    assert.isFalse(inconsistentAuthor.gates[3].ok)

    // A15: 4-space indented review is ignored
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
    const indented = evaluateGates(
      validL01Pr({
        comments: [indentedReview, makeReviewComment({ id: 2, kind: 'attaque' })],
      })
    )
    assert.isFalse(indented.gates[3].ok)

    // R9: dismissed blocker passes ONLY with pilot Écartement + second reviewer Accord écartement
    const blockingReview: PullRequestComment = {
      id: 1,
      authorLogin: 'repo-owner',
      createdAt: '2026-12-19T12:00:00Z',
      body: [
        'Avis : relecture',
        `SHA : ${HEAD_SHA}`,
        "Auteur du lot : Google   Auteur de l'avis : OpenAI",
        'Bloquants : 1   À corriger : 0   Suggestions : 0',
        'Assouplissements acceptés : aucun',
        '',
        '- R9 — bloquant — `scripts/gates.ts:1` — Faux positif.',
      ].join('\n'),
    }
    const pilotDismissal: PullRequestComment = {
      id: 3,
      authorLogin: 'repo-owner',
      createdAt: '2026-12-19T12:05:00Z',
      body: `Écartement : R9 | SHA : ${HEAD_SHA} | Raison : couvert par le test existant`,
    }
    const secondReviewerAgreement: PullRequestComment = {
      id: 4,
      authorLogin: 'repo-owner',
      createdAt: '2026-12-19T12:10:00Z',
      body: `Accord écartement : R9 | SHA : ${HEAD_SHA} | Relecteur : Anthropic`,
    }

    const withoutAgreement = evaluateGates(
      validL01Pr({
        comments: [blockingReview, makeReviewComment({ id: 2, kind: 'attaque' }), pilotDismissal],
      })
    )
    assert.isFalse(withoutAgreement.gates[3].ok)

    const withAgreement = evaluateGates(
      validL01Pr({
        comments: [
          blockingReview,
          makeReviewComment({ id: 2, kind: 'attaque' }),
          pilotDismissal,
          secondReviewerAgreement,
        ],
      })
    )
    assert.isTrue(
      withAgreement.ok,
      withAgreement.gates.map((g) => `${g.gate}:${g.message}`).join('\n')
    )
  })
})
