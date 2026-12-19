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
  test('parses roadmap lots with levels, dependencies, criteria, and statuses', ({ assert }) => {
    const md = `
| Lot | Contenu | Niveau | Dépend de | Critères | Statut |
|---|---|---|---|---|---|
| L01 | Projet | surveillé | — | INS-5, INS-8, DEP-4 | fait |
| L02 | UI | surveillé | L01 | INS-6, SEC-1 | à faire |
`
    const lots = parseRoadmap(md)
    assert.equal(lots.length, 2)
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

  test('extracts only active tests and ignores disabled/skipped/pinned/empty/early-return tests', ({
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

  test('requires DEP-4 in docker suite, SEC-1 in secrecy suite, and valid execution reports', ({
    assert,
    cleanup,
  }) => {
    const dir = mkdtempSync(join(tmpdir(), 'gifts-criteria-'))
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

    // DEP-4 in functional instead of docker -> fails
    writeFileSync(
      join(dir, 'tests/functional/h.spec.ts'),
      `test('INS-5 ok', ({ assert }) => { assert.isTrue(true) })\ntest('DEP-4 wrong', ({ assert }) => { assert.isTrue(true) })\n`
    )
    const wrongSuite = checkCriteria(dir, { requireReports: false })
    assert.isFalse(wrongSuite.ok)
    assert.isTrue(wrongSuite.errors.some((e) => e.includes('DEP-4') && e.includes('docker')))

    // Move DEP-4 to docker, but missing reports when requireReports: true -> fails
    writeFileSync(
      join(dir, 'tests/functional/h.spec.ts'),
      `test('INS-5 ok', ({ assert }) => { assert.isTrue(true) })\n`
    )
    writeFileSync(
      join(dir, 'tests/docker/d.spec.ts'),
      `test('DEP-4 ok', ({ assert }) => { assert.isTrue(true) })\n`
    )
    const missingReports = checkCriteria(dir, { requireReports: true })
    assert.isFalse(missingReports.ok)

    // Write passing functional report and failing (.fails()) docker report -> fails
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
    writeFileSync(
      join(dir, 'tmp/test-reports/docker.json'),
      JSON.stringify({
        suite: 'docker',
        hasError: false,
        tests: [
          {
            title: 'DEP-4 ok',
            suite: 'docker',
            isSkipped: false,
            isTodo: false,
            isFailing: true,
            isPinned: false,
            hasError: false,
          },
        ],
      })
    )
    const failingReport = checkCriteria(dir, { requireReports: true })
    assert.isFalse(failingReport.ok)

    // Fix docker report -> passes
    writeFileSync(
      join(dir, 'tmp/test-reports/docker.json'),
      JSON.stringify({
        suite: 'docker',
        hasError: false,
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
    const okReport = checkCriteria(dir, { requireReports: true })
    assert.isTrue(okReport.ok, okReport.errors.join('; '))
  })
})
