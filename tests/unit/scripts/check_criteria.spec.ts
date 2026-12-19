import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from '@japa/runner'
import {
  checkCriteria,
  extractActiveTestsFromSource,
  parseCriteriaFromMarkdown,
  parseRoadmap,
} from '../../../scripts/check_criteria.ts'

test.group('scripts/check_criteria', () => {
  test('parses roadmap lots including split lot IDs with levels, dependencies, criteria, and statuses', ({
    assert,
  }) => {
    const md = `
| Lot | Contenu | Niveau | Dépend de | Critères | Statut |
|---|---|---|---|---|---|
| L01 | Projet | surveillé | — | INS-5, INS-8, DEP-4 | fait |
| L02 | UI | surveillé | L01 | INS-6, SEC-1 | à faire |
| L03a | Auth partie 1 | sensible | L02 | AUTH-1 | à faire |
| L03b | Auth partie 2 | sensible | L03a | AUTH-2 | à faire |
`
    const lots = parseRoadmap(md)
    assert.equal(lots.length, 4)
    assert.deepEqual(lots[0], {
      id: 'L01',
      content: 'Projet',
      level: 'surveillé',
      dependsOn: [],
      criteria: ['INS-5', 'INS-8', 'DEP-4'],
      status: 'fait',
    })
    assert.deepEqual(lots[1].dependsOn, ['L01'])
    assert.equal(lots[1].status, 'à faire')
    assert.equal(lots[2].id, 'L03a')
    assert.deepEqual(lots[3].dependsOn, ['L03a'])
  })

  test('parses e2e and non-e2e criteria from feature markdown', ({ assert }) => {
    const md = `
- **INS-5** Health check
- **SEC-8** (e2e) Browser check
`
    const defs = parseCriteriaFromMarkdown(md, 'docs/secrecy.md')
    assert.deepEqual(defs, [
      { id: 'INS-5', isE2e: false, sourceFile: 'docs/secrecy.md' },
      { id: 'SEC-8', isE2e: true, sourceFile: 'docs/secrecy.md' },
    ])
  })

  test('extracts only active tests and ignores disabled/skipped/pinned/empty/early-return/noop tests', ({
    assert,
  }) => {
    const skipWord = 'skip'
    const pinWord = 'pin'
    const failsWord = 'fails'
    const source = [
      `import { test } from '@japa/runner'`,
      `test.group('g', () => {`,
      `  test('INS-5 active test', ({ assert }) => { assert.isTrue(true) })`,
      `  test('INS-5 empty body', () => {})`,
      `  test('INS-5 noop expression', () => undefined)`,
      `  test('INS-5 early return', ({ assert }) => { if (true) return; assert.isTrue(true) })`,
      `  test.${skipWord}('INS-8 skipped dot test', ({ assert }) => { assert.isTrue(true) })`,
      `  test('INS-9 chained skipped test', ({ assert }) => { assert.isTrue(true) }).${skipWord}(true)`,
      `  test('INS-9 timeout then skipped', ({ assert }) => { assert.isTrue(true) }).timeout(1000).${skipWord}(true)`,
      `  test('INS-9 failing test', ({ assert }) => { assert.isTrue(true) }).${failsWord}('later')`,
      `  test('DEP-4 pinned test', ({ assert }) => { assert.isTrue(true) }).${pinWord}()`,
      `})`,
      `test.group('disabled group', () => {`,
      `  test('SEC-1 inside skipped group', ({ assert }) => { assert.isTrue(true) })`,
      `}).${skipWord}(true)`,
    ].join('\n')

    const found = extractActiveTestsFromSource(
      source,
      'tests/functional/sample.spec.ts',
      'functional'
    )
    assert.deepEqual(found, [
      {
        title: 'INS-5 active test',
        file: 'tests/functional/sample.spec.ts',
        suite: 'functional',
      },
    ])
  })

  test('R19: requires DEP-4 in docker suite, SEC-1 in secrecy suite, (e2e) in browser suite, and valid execution reports', ({
    assert,
    cleanup,
  }) => {
    const dir = mkdtempSync(join(tmpdir(), 'gifts-criteria-'))
    cleanup(() => rmSync(dir, { recursive: true, force: true }))

    mkdirSync(join(dir, 'docs/features'), { recursive: true })
    mkdirSync(join(dir, 'tests/functional'), { recursive: true })
    mkdirSync(join(dir, 'tests/secrecy'), { recursive: true })
    mkdirSync(join(dir, 'tests/browser'), { recursive: true })
    mkdirSync(join(dir, 'tests/docker'), { recursive: true })
    mkdirSync(join(dir, 'tmp/test-reports'), { recursive: true })

    writeFileSync(
      join(dir, 'docs/roadmap.md'),
      [
        `| Lot | Contenu | Niveau | Dépend de | Critères | Statut |`,
        `|---|---|---|---|---|---|`,
        `| L01 | Init | surveillé | — | INS-5, DEP-4 | fait |`,
        `| L02 | Socle | surveillé | L01 | SEC-1 | fait |`,
        `| L03 | Auth | sensible | L02 | AUTH-1 | fait |`,
      ].join('\n')
    )
    writeFileSync(join(dir, 'docs/features/01-instance.md'), `- **INS-5** Health\n`)
    writeFileSync(join(dir, 'docs/features/02-auth.md'), `- **AUTH-1** (e2e) Login flow\n`)
    writeFileSync(join(dir, 'docs/deployment.md'), `- **DEP-4** Docker\n`)
    writeFileSync(join(dir, 'docs/secrecy.md'), `- **SEC-1** Route registry\n`)

    // Put DEP-4, SEC-1, and AUTH-1 (e2e) all in functional -> all three must fail their suite checks
    writeFileSync(
      join(dir, 'tests/functional/h.spec.ts'),
      [
        `test('INS-5 ok', ({ assert }) => { assert.isTrue(true) })`,
        `test('DEP-4 wrong', ({ assert }) => { assert.isTrue(true) })`,
        `test('SEC-1 wrong', ({ assert }) => { assert.isTrue(true) })`,
        `test('AUTH-1 wrong', ({ assert }) => { assert.isTrue(true) })`,
      ].join('\n')
    )
    const wrongSuites = checkCriteria(dir, { requireReports: false })
    assert.isFalse(wrongSuites.ok)
    assert.isTrue(wrongSuites.errors.some((e) => e.includes('DEP-4') && e.includes('docker')))
    assert.isTrue(wrongSuites.errors.some((e) => e.includes('SEC-1') && e.includes('secrecy')))
    assert.isTrue(wrongSuites.errors.some((e) => e.includes('AUTH-1') && e.includes('browser')))

    // Move each test to its required suite
    writeFileSync(
      join(dir, 'tests/functional/h.spec.ts'),
      `test('INS-5 ok', ({ assert }) => { assert.isTrue(true) })\n`
    )
    writeFileSync(
      join(dir, 'tests/docker/d.spec.ts'),
      `test('DEP-4 ok', ({ assert }) => { assert.isTrue(true) })\n`
    )
    writeFileSync(
      join(dir, 'tests/secrecy/s.spec.ts'),
      `test('SEC-1 ok', ({ assert }) => { assert.isTrue(true) })\n`
    )
    writeFileSync(
      join(dir, 'tests/browser/b.spec.ts'),
      `test('AUTH-1 ok', ({ assert }) => { assert.isTrue(true) })\n`
    )

    // Missing reports when requireReports: true -> fails
    const missingReports = checkCriteria(dir, { requireReports: true })
    assert.isFalse(missingReports.ok)

    const writeReport = (suite: string, title: string, overrides: Record<string, unknown> = {}) => {
      writeFileSync(
        join(dir, `tmp/test-reports/${suite}.json`),
        JSON.stringify({
          suite,
          hasError: false,
          tests: [
            {
              title,
              suite,
              isSkipped: false,
              isTodo: false,
              isFailing: false,
              isPinned: false,
              hasError: false,
              ...overrides,
            },
          ],
        })
      )
    }

    writeReport('functional', 'INS-5 ok')
    writeReport('secrecy', 'SEC-1 ok')
    writeReport('browser', 'AUTH-1 ok')
    writeReport('docker', 'DEP-4 ok', { isFailing: true })

    const failingReport = checkCriteria(dir, { requireReports: true })
    assert.isFalse(failingReport.ok)

    writeReport('docker', 'DEP-4 ok')
    const okReport = checkCriteria(dir, { requireReports: true })
    assert.isTrue(okReport.ok, okReport.errors.join('; '))
  })

  test('R20: local check without --require-reports passes when L02 criteria are in secrecy and only functional report exists', ({
    assert,
    cleanup,
  }) => {
    const dir = mkdtempSync(join(tmpdir(), 'gifts-criteria-r20-'))
    cleanup(() => rmSync(dir, { recursive: true, force: true }))

    mkdirSync(join(dir, 'docs/features'), { recursive: true })
    mkdirSync(join(dir, 'tests/functional'), { recursive: true })
    mkdirSync(join(dir, 'tests/secrecy'), { recursive: true })
    mkdirSync(join(dir, 'tmp/test-reports'), { recursive: true })

    writeFileSync(
      join(dir, 'docs/roadmap.md'),
      [
        `| Lot | Contenu | Niveau | Dépend de | Critères | Statut |`,
        `|---|---|---|---|---|---|`,
        `| L01 | Init | surveillé | — | INS-5 | fait |`,
        `| L02 | Socle | surveillé | L01 | INS-6, INS-7, SEC-1 | fait |`,
      ].join('\n')
    )
    writeFileSync(
      join(dir, 'docs/features/01-instance.md'),
      `- **INS-5** Health\n- **INS-6** Errors\n- **INS-7** Robots\n`
    )
    writeFileSync(join(dir, 'docs/deployment.md'), ``)
    writeFileSync(join(dir, 'docs/secrecy.md'), `- **SEC-1** Routes\n`)

    writeFileSync(
      join(dir, 'tests/functional/h.spec.ts'),
      `test('INS-5 ok', ({ assert }) => { assert.isTrue(true) })\n`
    )
    writeFileSync(
      join(dir, 'tests/secrecy/s.spec.ts'),
      [
        `test('INS-6 ok', ({ assert }) => { assert.isTrue(true) })`,
        `test('INS-7 ok', ({ assert }) => { assert.isTrue(true) })`,
        `test('SEC-1 ok', ({ assert }) => { assert.isTrue(true) })`,
      ].join('\n')
    )
    // Only functional.json exists (as left by local `pnpm check`)
    writeFileSync(
      join(dir, 'tmp/test-reports/functional.json'),
      JSON.stringify({
        suite: 'functional',
        hasError: false,
        tests: [
          {
            title: 'INS-5 ok',
            suite: 'functional',
            isSkipped: false,
            isTodo: false,
            isFailing: false,
            isPinned: false,
            hasError: false,
          },
        ],
      })
    )

    const localResult = checkCriteria(dir, { requireReports: false })
    assert.isTrue(localResult.ok, localResult.errors.join('; '))

    const ciResult = checkCriteria(dir, { requireReports: true })
    assert.isFalse(ciResult.ok)
  })

  test('A28: rejects execution reports with mismatched suite name or missing required fields', ({
    assert,
    cleanup,
  }) => {
    const dir = mkdtempSync(join(tmpdir(), 'gifts-criteria-a28-'))
    cleanup(() => rmSync(dir, { recursive: true, force: true }))

    mkdirSync(join(dir, 'docs/features'), { recursive: true })
    mkdirSync(join(dir, 'tests/functional'), { recursive: true })
    mkdirSync(join(dir, 'tests/docker'), { recursive: true })
    mkdirSync(join(dir, 'tmp/test-reports'), { recursive: true })

    writeFileSync(
      join(dir, 'docs/roadmap.md'),
      `| Lot | Contenu | Niveau | Dépend de | Critères | Statut |\n|---|---|---|---|---|---|\n| L01 | Init | surveillé | — | INS-5, DEP-4 | fait |\n`
    )
    writeFileSync(join(dir, 'docs/features/01-instance.md'), `- **INS-5** Health\n`)
    writeFileSync(join(dir, 'docs/deployment.md'), `- **DEP-4** Docker\n`)
    writeFileSync(join(dir, 'docs/secrecy.md'), ``)

    writeFileSync(
      join(dir, 'tests/functional/h.spec.ts'),
      `test('INS-5 ok', ({ assert }) => { assert.isTrue(true) })\n`
    )
    writeFileSync(
      join(dir, 'tests/docker/d.spec.ts'),
      `test('DEP-4 ok', ({ assert }) => { assert.isTrue(true) })\n`
    )
    writeFileSync(
      join(dir, 'tmp/test-reports/functional.json'),
      JSON.stringify({
        suite: 'functional',
        hasError: false,
        tests: [
          {
            title: 'INS-5 ok',
            suite: 'functional',
            isSkipped: false,
            isTodo: false,
            isFailing: false,
            isPinned: false,
            hasError: false,
          },
        ],
      })
    )

    // Mismatched suite name inside docker.json
    writeFileSync(
      join(dir, 'tmp/test-reports/docker.json'),
      JSON.stringify({
        suite: 'functional',
        hasError: false,
        tests: [
          {
            title: 'DEP-4 ok',
            suite: 'functional',
            isSkipped: false,
            isTodo: false,
            isFailing: false,
            isPinned: false,
            hasError: false,
          },
        ],
      })
    )
    const mismatchedSuite = checkCriteria(dir, { requireReports: true })
    assert.isFalse(mismatchedSuite.ok)

    // Missing required boolean fields on test entry
    writeFileSync(
      join(dir, 'tmp/test-reports/docker.json'),
      JSON.stringify({
        suite: 'docker',
        hasError: false,
        tests: [{ title: 'DEP-4 ok', suite: 'docker' }],
      })
    )
    const missingFields = checkCriteria(dir, { requireReports: true })
    assert.isFalse(missingFields.ok)

    // Missing top-level hasError boolean
    writeFileSync(
      join(dir, 'tmp/test-reports/docker.json'),
      JSON.stringify({
        suite: 'docker',
        tests: [
          {
            title: 'DEP-4 ok',
            suite: 'docker',
            isSkipped: false,
            isTodo: false,
            isFailing: false,
            isPinned: false,
            hasError: false,
          },
        ],
      })
    )
    const missingTopHasError = checkCriteria(dir, { requireReports: true })
    assert.isFalse(missingTopHasError.ok)
  })
})

test('A30/A31: verifies execution of ordinary, generated and data-driven tests across due suites', ({
  assert,
  cleanup,
}) => {
  const dir = mkdtempSync(join(tmpdir(), 'gifts-executed-tests-'))
  cleanup(() => rmSync(dir, { recursive: true, force: true }))
  for (const subdir of ['docs/features', 'tests/functional', 'tests/unit', 'tmp/test-reports']) {
    mkdirSync(join(dir, subdir), { recursive: true })
  }
  writeFileSync(join(dir, 'docs/roadmap.md'), '| L01 | Init | surveillé | — | INS-5 | fait |\n')
  writeFileSync(join(dir, 'docs/features/01-instance.md'), '- **INS-5** Health\n')
  writeFileSync(join(dir, 'docs/deployment.md'), '')
  writeFileSync(join(dir, 'docs/secrecy.md'), '')
  writeFileSync(
    join(dir, 'tests/functional/health.spec.ts'),
    [
      "test('INS-5 health').with([1]).run(({ assert }, n) => assert.equal(n, 1))",
      'for (const route of routes) { test(`route ${route}`, ({ assert }) => assert.isTrue(true)) }',
    ].join('\n')
  )
  writeFileSync(
    join(dir, 'tests/unit/check.spec.ts'),
    "test('ordinary check', ({ assert }) => assert.isTrue(true))"
  )
  const writeReport = (suite: string, titles: string[], flags = {}) =>
    writeFileSync(
      join(dir, `tmp/test-reports/${suite}.json`),
      JSON.stringify({
        suite,
        hasError: false,
        tests: titles.map((title) => ({
          title,
          suite,
          hasError: false,
          isSkipped: false,
          isTodo: false,
          isFailing: false,
          isPinned: false,
          ...flags,
        })),
      })
    )
  writeReport('functional', ['INS-5 health', 'route /health/live'])
  writeReport('unit', ['ordinary check'])
  const check = () => checkCriteria(dir, { requireReports: true })
  const valid = check()
  assert.isTrue(valid.ok, valid.errors.join('\n'))
  for (const titles of [[], ['another test']]) {
    writeReport('unit', titles)
    assert.isFalse(check().ok)
  }
  for (const flag of ['isSkipped', 'isTodo', 'isFailing', 'isPinned', 'hasError']) {
    writeReport('unit', ['ordinary check'], { [flag]: true })
    assert.isFalse(check().ok, flag)
  }
  writeReport('unit', ['ordinary check'])
  writeReport('functional', ['INS-5 health', 'unrelated'])
  assert.isFalse(check().ok)
})
