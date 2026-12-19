import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'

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

function listSpecFiles(dir: string): string[] {
  const results: string[] = []
  let entries: string[]
  try {
    entries = readdirSync(dir)
  } catch {
    return results
  }

  for (const entry of entries.sort()) {
    const full = join(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) {
      results.push(...listSpecFiles(full))
    } else if (/\.spec\.(?:ts|js)$/.test(entry)) {
      results.push(full)
    }
  }

  return results
}

const DISABLED_CHAIN_METHODS = new Set(['skip', 'pin', 'disable', 'fails', 'todo', 'only'])

function hasDisabledChain(node: ts.CallExpression): boolean {
  if (
    ts.isPropertyAccessExpression(node.expression) &&
    DISABLED_CHAIN_METHODS.has(node.expression.name.text)
  ) {
    return true
  }

  let current: ts.Node = node
  while (current.parent) {
    if (ts.isPropertyAccessExpression(current.parent) && current.parent.expression === current) {
      if (DISABLED_CHAIN_METHODS.has(current.parent.name.text)) {
        return true
      }
      if (
        current.parent.parent &&
        ts.isCallExpression(current.parent.parent) &&
        current.parent.parent.expression === current.parent
      ) {
        current = current.parent.parent
        continue
      }
      break
    }
    break
  }
  return false
}

function hasEarlyReturnInTestScope(body: ts.Block): boolean {
  let found = false

  function scan(node: ts.Node) {
    if (found) return
    if (ts.isReturnStatement(node)) {
      found = true
      return
    }
    if (
      ts.isFunctionDeclaration(node) ||
      ts.isFunctionExpression(node) ||
      ts.isArrowFunction(node) ||
      ts.isClassDeclaration(node) ||
      ts.isClassExpression(node)
    ) {
      return
    }
    ts.forEachChild(node, scan)
  }

  for (const stmt of body.statements) {
    scan(stmt)
  }
  return found
}

function isSubstantiveTestCallback(callbackNode: ts.Expression): boolean {
  if (!ts.isArrowFunction(callbackNode) && !ts.isFunctionExpression(callbackNode)) {
    return false
  }
  if (!ts.isBlock(callbackNode.body)) {
    return ts.isCallExpression(callbackNode.body) || ts.isAwaitExpression(callbackNode.body)
  }
  const nonEmptyStatements = callbackNode.body.statements.filter((s) => !ts.isEmptyStatement(s))
  if (nonEmptyStatements.length === 0) {
    return false
  }
  if (hasEarlyReturnInTestScope(callbackNode.body)) {
    return false
  }
  return true
}

export function extractDisabledTestCallsFromSource(sourceText: string, filePath: string): string[] {
  const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true)
  const disabled: string[] = []

  function isTestRootCall(node: ts.CallExpression): string | null {
    if (
      ts.isIdentifier(node.expression) &&
      (node.expression.text === 'test' ||
        node.expression.text === 'it' ||
        node.expression.text === 'describe')
    ) {
      return node.expression.text
    }
    if (ts.isPropertyAccessExpression(node.expression)) {
      const expr = node.expression.expression
      const name = node.expression.name.text
      if (
        ts.isIdentifier(expr) &&
        (expr.text === 'test' || expr.text === 'it' || expr.text === 'describe') &&
        name !== 'macro'
      ) {
        return `${expr.text}.${name}`
      }
      if (
        ts.isPropertyAccessExpression(expr) &&
        ts.isIdentifier(expr.expression) &&
        expr.expression.text === 'test' &&
        expr.name.text === 'group'
      ) {
        return `test.group.${name}`
      }
    }
    return null
  }

  function visit(node: ts.Node) {
    if (ts.isCallExpression(node)) {
      const rootName = isTestRootCall(node)
      if (rootName && hasDisabledChain(node)) {
        const firstArg = node.arguments[0]
        const title =
          firstArg && (ts.isStringLiteral(firstArg) || ts.isNoSubstitutionTemplateLiteral(firstArg))
            ? firstArg.text
            : ''
        disabled.push(title ? `${rootName}:${title}` : rootName)
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(sourceFile)
  return disabled
}

export function extractActiveTestsFromSource(
  sourceText: string,
  filePath: string,
  suite: string
): DiscoveredTest[] {
  const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true)
  const tests: DiscoveredTest[] = []

  function visit(node: ts.Node, inDisabledOrConditional: boolean) {
    if (
      ts.isIfStatement(node) ||
      ts.isConditionalExpression(node) ||
      ts.isSwitchStatement(node) ||
      ts.isWhileStatement(node) ||
      ts.isDoStatement(node) ||
      ts.isForStatement(node) ||
      ts.isForInStatement(node) ||
      ts.isForOfStatement(node) ||
      (ts.isBinaryExpression(node) &&
        (node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
          node.operatorToken.kind === ts.SyntaxKind.BarBarToken))
    ) {
      ts.forEachChild(node, (child) => visit(child, true))
      return
    }

    if (ts.isCallExpression(node)) {
      const isGroupCall =
        (ts.isPropertyAccessExpression(node.expression) &&
          ts.isIdentifier(node.expression.expression) &&
          node.expression.expression.text === 'test' &&
          node.expression.name.text === 'group') ||
        (ts.isPropertyAccessExpression(node.expression) &&
          ts.isPropertyAccessExpression(node.expression.expression) &&
          ts.isIdentifier(node.expression.expression.expression) &&
          node.expression.expression.expression.text === 'test' &&
          node.expression.expression.name.text === 'group')

      if (isGroupCall) {
        const groupDisabled = inDisabledOrConditional || hasDisabledChain(node)
        ts.forEachChild(node, (child) => visit(child, groupDisabled))
        return
      }

      const isDirectTestCall = ts.isIdentifier(node.expression) && node.expression.text === 'test'
      const isTestMethodCall =
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === 'test' &&
        node.expression.name.text !== 'group' &&
        node.expression.name.text !== 'macro'

      if (
        !inDisabledOrConditional &&
        (isDirectTestCall || isTestMethodCall) &&
        !hasDisabledChain(node) &&
        node.arguments.length >= 2
      ) {
        const titleArg = node.arguments[0]
        const callbackArg = node.arguments[1]
        if (
          (ts.isStringLiteral(titleArg) || ts.isNoSubstitutionTemplateLiteral(titleArg)) &&
          isSubstantiveTestCallback(callbackArg)
        ) {
          tests.push({
            title: titleArg.text,
            file: filePath,
            suite,
          })
        }
      }
    }

    ts.forEachChild(node, (child) => visit(child, inDisabledOrConditional))
  }

  visit(sourceFile, false)
  return tests
}

export function discoverActiveTests(rootDir: string): DiscoveredTest[] {
  const testsDir = join(rootDir, 'tests')
  const specFiles = listSpecFiles(testsDir)
  const discovered: DiscoveredTest[] = []

  for (const file of specFiles) {
    const rel = relative(rootDir, file)
    const parts = relative(testsDir, file).split(/[/\\]/)
    const suite = parts[0] ?? 'unknown'
    const source = readFileSync(file, 'utf8')
    discovered.push(...extractActiveTestsFromSource(source, rel, suite))
  }

  return discovered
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
  const activeTests = discoverActiveTests(rootDir)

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
  const dueSuites = new Set<string>()
  const reports = new Map<string, SuiteReportReadResult>()
  const reportedInvalidSuites = new Set<string>()

  const getReport = (suite: string): SuiteReportReadResult => {
    if (!reports.has(suite)) {
      const read = readSuiteReport(rootDir, suite)
      reports.set(suite, read)
      if (read.status === 'invalid' && !reportedInvalidSuites.has(suite)) {
        reportedInvalidSuites.add(suite)
        errors.push(read.error)
      }
    }
    return reports.get(suite)!
  }

  if (doneLots.some((l) => l.id === 'L02')) {
    dueSuites.add('browser')
    dueSuites.add('secrecy')
  }

  for (const lot of doneLots) {
    for (const id of lot.criteria) {
      checkedCriteria.push(id)
      const def = definitions.get(id)
      const allowedSuites = allowedSuitesForCriterion(id, def)
      const titleRegex = new RegExp(`^${id}(?:\\s|$)`)
      const matchingTests = activeTests.filter((t) => titleRegex.test(t.title))

      if (matchingTests.length === 0) {
        errors.push(
          `Missing active test for ${id} (lot ${lot.id}): expected a test whose title starts with "${id}"`
        )
        continue
      }

      const validStaticTests = matchingTests.filter((t) => allowedSuites.includes(t.suite))
      if (validStaticTests.length === 0) {
        errors.push(
          `Criterion ${id} (lot ${lot.id}) must be covered in ${allowedSuites.join(' or ')} suite (found only in: ${matchingTests.map((t) => t.file).join(', ')})`
        )
        continue
      }

      const coveredSuites = [...new Set(validStaticTests.map((t) => t.suite))]
      for (const s of coveredSuites) {
        dueSuites.add(s)
      }

      // Check execution reports only for suites where the criterion's static tests live (R20)
      const coveredReads = coveredSuites.map((s) => ({ suite: s, read: getReport(s) }))
      const validCoveredReports = coveredReads.filter(
        (entry): entry is { suite: string; read: { status: 'ok'; report: SuiteReport } } =>
          entry.read.status === 'ok'
      )
      const hasInvalidCoveredReport = coveredReads.some((entry) => entry.read.status === 'invalid')

      if (validCoveredReports.length > 0) {
        const passedInReport = validCoveredReports.some(({ read }) => {
          const report = read.report
          if (report.hasError) return false
          return report.tests.some(
            (t) =>
              titleRegex.test(t.title) &&
              !t.hasError &&
              !t.isSkipped &&
              !t.isTodo &&
              !t.isFailing &&
              !t.isPinned
          )
        })
        if (!passedInReport) {
          errors.push(
            `Criterion ${id} (lot ${lot.id}) did not pass in execution report for ${validCoveredReports.map((e) => e.suite).join(', ')}`
          )
        }
      } else if (options.requireReports && !hasInvalidCoveredReport) {
        errors.push(
          `Missing execution report for criterion ${id} (lot ${lot.id}, expected suite: ${coveredSuites.join(' or ')})`
        )
      }
    }
  }

  for (const suite of dueSuites) {
    const read = getReport(suite)
    if (read.status === 'invalid') {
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
