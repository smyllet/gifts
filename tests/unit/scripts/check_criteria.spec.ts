import { test } from '@japa/runner'
import {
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

  test('extracts only active tests and ignores disabled/skipped/pinned tests', ({ assert }) => {
    const skipWord = 'skip'
    const pinWord = 'pin'
    const source = [
      `import { test } from '@japa/runner'`,
      `test.group('g', () => {`,
      `  test('INS-5 active test', () => {})`,
      `  test.${skipWord}('INS-8 skipped dot test', () => {})`,
      `  test('INS-9 chained skipped test', () => {}).${skipWord}(true)`,
      `  test('DEP-4 pinned test', () => {}).${pinWord}()`,
      `})`,
      `test.group('disabled group', () => {`,
      `  test('SEC-1 inside skipped group', () => {})`,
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
})
