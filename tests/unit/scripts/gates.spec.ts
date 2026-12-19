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
  const lotAuthor = opts.lotAuthor ?? 'providerA'
  const reviewAuthor = opts.reviewAuthor ?? 'providerB'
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
        lotAuthor: 'providerA',
        reviewAuthor: 'providerB',
      }),
      makeReviewComment({
        id: 2,
        kind: 'attaque',
        lotAuthor: 'providerA',
        reviewAuthor: 'providerC',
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
            lotAuthor: 'SameCo',
            reviewAuthor: 'sameco',
          }),
          makeReviewComment({
            id: 2,
            kind: 'attaque',
            lotAuthor: 'SameCo',
            reviewAuthor: 'OtherCo',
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
          lotAuthor: 'providerA',
          reviewAuthor: 'providerD',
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

  test('changing gate files after L01 requires a separate PR reviewed as sensible', ({
    assert,
  }) => {
    // Mixed with app code -> rejected
    const mixed = evaluateGates(
      validL01Pr({
        baseRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
        headRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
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
        baseRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
        headRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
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
        baseRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
        headRoadmapMarkdown: BASE_ROADMAP_L01_DONE,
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
})
