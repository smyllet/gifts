import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { analyzeTestSource, testSuiteOf } from './gates/test_sources.ts'

export type LotLevel = 'ordinaire' | 'surveillé' | 'sensible'
export type LotStatus = 'à faire' | 'en attente' | 'fait'

export interface RoadmapLot {
  id: string
  content: string
  level: LotLevel
  dependsOn: string[]
  criteria: string[]
  status: LotStatus
}

export interface CriterionDefinition {
  id: string
  isE2e: boolean
  sourceFile: string
}

export interface DiscoveredTest {
  title: string
  file: string
  suite: string
}

export interface SuiteReportTest {
  title: string
  expandedTitle?: string
  suite: string
  isSkipped: boolean
  isTodo: boolean
  isFailing: boolean
  isPinned: boolean
  hasError: boolean
}

export interface SuiteReport {
  suite: string
  hasError: boolean
  tests: SuiteReportTest[]
}

export interface CheckCriteriaOptions {
  requireReports?: boolean
}

export interface CriteriaCheckResult {
  ok: boolean
  errors: string[]
  checkedLots: string[]
  checkedCriteria: string[]
}

const VALID_LEVELS = new Set<LotLevel>(['ordinaire', 'surveillé', 'sensible'])
const VALID_STATUSES = new Set<LotStatus>(['à faire', 'en attente', 'fait'])

export function parseRoadmap(markdown: string): RoadmapLot[] {
  const lots: RoadmapLot[] = []
  const lines = markdown.split(/\r?\n/)

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('|')) continue

    const cells = trimmed
      .slice(1, trimmed.endsWith('|') ? -1 : undefined)
      .split('|')
      .map((c) => c.trim())

    if (cells.length < 6) continue
    const [id, content, levelRaw, dependsRaw, criteriaRaw, statusRaw] = cells
    if (!/^L\d{2,3}[a-z]?$/.test(id)) continue

    const level = levelRaw as LotLevel
    const status = statusRaw as LotStatus

    if (!VALID_LEVELS.has(level)) {
      throw new Error(`Invalid level "${levelRaw}" for lot ${id} in docs/roadmap.md`)
    }
    if (!VALID_STATUSES.has(status)) {
      throw new Error(`Invalid status "${statusRaw}" for lot ${id} in docs/roadmap.md`)
    }

    const dependsOn =
      dependsRaw === '—' || dependsRaw === '-' || dependsRaw === ''
        ? []
        : dependsRaw
            .split(',')
            .map((d) => d.trim())
            .filter(Boolean)

    const criteria = criteriaRaw
      .split(',')
      .map((c) => c.trim())
      .filter((c) => /^[A-Z]+-\d+$/.test(c))

    lots.push({ id, content, level, dependsOn, criteria, status })
  }

  return lots
}

export function parseCriteriaFromMarkdown(
  markdown: string,
  sourceFile: string
): CriterionDefinition[] {
  const definitions: CriterionDefinition[] = []
  const lines = markdown.split(/\r?\n/)

  for (const line of lines) {
    const match = line.match(/^-\s+\*\*([A-Z]+-\d+)\*\*(.*)$/)
    if (!match) continue
    const id = match[1]
    const rest = match[2] ?? ''
    const isE2e = /^\s*\(e2e\)/i.test(rest)
    definitions.push({ id, isE2e, sourceFile })
  }

  return definitions
}

export function collectCriteriaDefinitions(rootDir: string): Map<string, CriterionDefinition> {
  const map = new Map<string, CriterionDefinition>()
  const docFiles = [join(rootDir, 'docs/secrecy.md'), join(rootDir, 'docs/deployment.md')]

  const featuresDir = join(rootDir, 'docs/features')
  for (const entry of readdirSync(featuresDir).sort()) {
    if (entry.endsWith('.md')) {
      docFiles.push(join(featuresDir, entry))
    }
  }

  for (const file of docFiles) {
    const content = readFileSync(file, 'utf8')
    const rel = relative(rootDir, file)
    for (const def of parseCriteriaFromMarkdown(content, rel)) {
      if (map.has(def.id)) {
        throw new Error(
          `Duplicate criterion ${def.id} in ${rel} and ${map.get(def.id)!.sourceFile}`
        )
      }
      map.set(def.id, def)
    }
  }

  return map
}

function discoverTests(rootDir: string) {
  const directory = join(rootDir, 'tests')
  const tests: ReturnType<typeof analyzeTestSource>['tests'] = []
  const errors: string[] = []
  for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:[cm]?[jt]s|[jt]sx)$/.test(entry.name)) continue
    const path = join(entry.parentPath, entry.name)
    const file = relative(rootDir, path)
    const result = analyzeTestSource(readFileSync(path, 'utf8'), file, testSuiteOf(file))
    tests.push(...result.tests.filter((test) => test.valid))
    errors.push(...result.errors)
  }
  return { tests, errors }
}

export function extractActiveTestsFromSource(
  source: string,
  file: string,
  suite: string
): DiscoveredTest[] {
  return analyzeTestSource(source, file, suite)
    .tests.filter((test) => test.valid)
    .map(({ title }) => ({ title, file, suite }))
}

export function allowedSuitesForCriterion(id: string, def?: CriterionDefinition): string[] {
  if (def?.isE2e) return ['browser']
  if (id === 'DEP-4') return ['docker']
  if (/^SEC-[1-6]$/.test(id)) return ['secrecy']
  return ['functional', 'secrecy']
}

type SuiteReportReadResult =
  | { status: 'missing' }
  | { status: 'invalid'; error: string }
  | { status: 'ok'; report: SuiteReport }

function validateSuiteReport(raw: unknown, expectedSuite: string): SuiteReport | string {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return `Execution report "${expectedSuite}.json" is not a JSON object`
  }
  const record = raw as Record<string, unknown>
  if (typeof record.suite !== 'string' || record.suite !== expectedSuite) {
    return `Execution report "${expectedSuite}.json" declares suite "${String(record.suite)}" instead of "${expectedSuite}"`
  }
  if (typeof record.hasError !== 'boolean') {
    return `Execution report "${expectedSuite}.json" is missing boolean field "hasError"`
  }
  if (!Array.isArray(record.tests)) {
    return `Execution report "${expectedSuite}.json" is missing array field "tests"`
  }

  for (let i = 0; i < record.tests.length; i++) {
    const entry = record.tests[i]
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return `Execution report "${expectedSuite}.json" has invalid test entry at index ${i}`
    }
    const t = entry as Record<string, unknown>
    if (typeof t.title !== 'string' || t.title.length === 0) {
      return `Execution report "${expectedSuite}.json" test #${i} is missing string field "title"`
    }
    if (typeof t.suite !== 'string' || t.suite !== expectedSuite) {
      return `Execution report "${expectedSuite}.json" test "${t.title}" declares suite "${String(t.suite)}" instead of "${expectedSuite}"`
    }
    for (const flag of ['isSkipped', 'isTodo', 'isFailing', 'isPinned', 'hasError'] as const) {
      if (typeof t[flag] !== 'boolean') {
        return `Execution report "${expectedSuite}.json" test "${t.title}" is missing boolean field "${flag}"`
      }
    }
  }

  return record as unknown as SuiteReport
}

function readSuiteReport(rootDir: string, suite: string): SuiteReportReadResult {
  const reportPath = join(rootDir, 'tmp/test-reports', `${suite}.json`)
  let raw: string
  try {
    raw = readFileSync(reportPath, 'utf8')
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code
    if (code === 'ENOENT') {
      return { status: 'missing' }
    }
    return { status: 'invalid', error: `Unable to read execution report "${suite}.json"` }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { status: 'invalid', error: `Execution report "${suite}.json" contains invalid JSON` }
  }

  const validated = validateSuiteReport(parsed, suite)
  if (typeof validated === 'string') {
    return { status: 'invalid', error: validated }
  }
  return { status: 'ok', report: validated }
}

export function checkCriteria(
  rootDir: string,
  options: CheckCriteriaOptions = {}
): CriteriaCheckResult {
  const errors: string[] = []
  const roadmapPath = join(rootDir, 'docs/roadmap.md')
  const roadmap = parseRoadmap(readFileSync(roadmapPath, 'utf8'))
  const definitions = collectCriteriaDefinitions(rootDir)
  const { tests: activeTests, errors: sourceErrors } = discoverTests(rootDir)
  errors.push(...sourceErrors)

  // Verify consistency between roadmap and spec docs
  const seenInRoadmap = new Map<string, string>()
  for (const lot of roadmap) {
    for (const id of lot.criteria) {
      if (seenInRoadmap.has(id)) {
        errors.push(`Criterion ${id} is listed in both ${seenInRoadmap.get(id)} and ${lot.id}`)
      }
      seenInRoadmap.set(id, lot.id)
      if (!definitions.has(id)) {
        errors.push(`Criterion ${id} (lot ${lot.id}) is not defined in docs/`)
      }
    }
  }

  for (const [id, def] of definitions) {
    if (!seenInRoadmap.has(id)) {
      errors.push(
        `Criterion ${id} (${def.sourceFile}) is not assigned to any lot in docs/roadmap.md`
      )
    }
  }

  const doneLots = roadmap.filter((lot) => lot.status === 'fait')
  const checkedCriteria: string[] = []
  const dueSuites = new Set(activeTests.map((test) => test.suite))
  if (doneLots.some((l) => l.id === 'L02')) {
    dueSuites.add('browser')
    dueSuites.add('secrecy')
  }

  for (const lot of doneLots) {
    for (const id of lot.criteria) {
      checkedCriteria.push(id)
      const def = definitions.get(id)
      const allowedSuites = allowedSuitesForCriterion(id, def)
      const prefix = new RegExp(`^${id}(?:\\s|$)`)
      const matchingTests = activeTests.filter((test) =>
        prefix.test(test.templateParts ? test.templateParts[0] + '…' : test.title)
      )

      if (matchingTests.length === 0) {
        errors.push(
          `Missing active test for ${id} (lot ${lot.id}): expected a test whose title starts with "${id}"`
        )
        continue
      }

      if (!matchingTests.some((test) => allowedSuites.includes(test.suite))) {
        errors.push(
          `Criterion ${id} (lot ${lot.id}) must be covered in ${allowedSuites.join(' or ')} suite (found only in: ${matchingTests.map((test) => test.file).join(', ')})`
        )
      }
    }
  }

  for (const suite of dueSuites) {
    const read = readSuiteReport(rootDir, suite)
    if (read.status === 'invalid') {
      errors.push(read.error)
      continue
    }
    if (read.status === 'missing') {
      if (options.requireReports) {
        errors.push(`Missing execution report for due suite "${suite}"`)
      }
      continue
    }
    if (read.report.hasError) {
      errors.push(`Execution report for suite "${suite}" has errors`)
    } else if (options.requireReports && read.report.tests.length === 0) {
      errors.push(`Execution report for due suite "${suite}" is empty`)
    }
    for (const test of read.report.tests) {
      if (test.isSkipped || test.isTodo || test.isPinned || test.isFailing || test.hasError) {
        errors.push(
          `Test "${test.title}" in suite "${suite}" did not execute successfully without modifiers`
        )
      }
    }

    const available = [...read.report.tests]
    const declared = activeTests.filter((test) => test.suite === suite)
    // Match exact titles first so template cases cannot consume a literal test's execution.
    for (const test of [
      ...declared.filter((t) => !t.templateParts),
      ...declared.filter((t) => t.templateParts),
    ]) {
      const pattern = test.templateParts
        ? new RegExp(`^${test.templateParts.map((part) => RegExp.escape(part)).join('[\\s\\S]*')}$`)
        : null
      const index = available.findIndex((entry) =>
        pattern ? pattern.test(entry.title) : entry.title === test.title
      )
      if (index < 0) {
        errors.push(
          `Test "${test.title}" (${test.file}) absent from execution report for suite "${suite}"`
        )
      } else {
        available.splice(index, 1)
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    checkedLots: doneLots.map((l) => l.id),
    checkedCriteria,
  }
}

function main() {
  const rootDir = resolve(process.cwd())
  const requireReports = process.argv.includes('--require-reports')
  const result = checkCriteria(rootDir, { requireReports })

  if (!result.ok) {
    console.error('Criteria check FAILED:')
    for (const err of result.errors) {
      console.error(`  - ${err}`)
    }
    process.exit(1)
  }

  console.log(
    `Criteria check OK: ${result.checkedCriteria.length} criterion(s) verified across ${result.checkedLots.length} completed lot(s) (${result.checkedLots.join(', ') || 'none'}).`
  )
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main()
}
