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
    if (!/^L\d{2}$/.test(id)) continue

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

function hasDisabledChain(node: ts.CallExpression): boolean {
  let current: ts.Node = node
  while (current.parent) {
    if (
      ts.isPropertyAccessExpression(current.parent) &&
      current.parent.expression === current &&
      ['skip', 'pin', 'disable'].includes(current.parent.name.text)
    ) {
      return true
    }
    if (ts.isCallExpression(current.parent) && current.parent.expression === current) {
      current = current.parent
      continue
    }
    break
  }
  return false
}

export function extractActiveTestsFromSource(
  sourceText: string,
  filePath: string,
  suite: string
): DiscoveredTest[] {
  const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true)
  const tests: DiscoveredTest[] = []

  function visit(node: ts.Node, inDisabledGroup: boolean) {
    if (ts.isCallExpression(node)) {
      // Detect test.group(...).skip(...) or test.group.skip(...)
      if (
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === 'test' &&
        node.expression.name.text === 'group'
      ) {
        const groupDisabled = inDisabledGroup || hasDisabledChain(node)
        ts.forEachChild(node, (child) => visit(child, groupDisabled))
        return
      }

      if (
        !inDisabledGroup &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === 'test' &&
        !hasDisabledChain(node) &&
        node.arguments.length >= 2
      ) {
        const titleArg = node.arguments[0]
        if (ts.isStringLiteral(titleArg) || ts.isNoSubstitutionTemplateLiteral(titleArg)) {
          tests.push({
            title: titleArg.text,
            file: filePath,
            suite,
          })
        }
      }
    }

    ts.forEachChild(node, (child) => visit(child, inDisabledGroup))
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

export function checkCriteria(rootDir: string): CriteriaCheckResult {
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

  for (const lot of doneLots) {
    for (const id of lot.criteria) {
      checkedCriteria.push(id)
      const def = definitions.get(id)
      const titleRegex = new RegExp(`^${id}(?:\\s|$)`)
      const matchingTests = activeTests.filter((t) => titleRegex.test(t.title))

      if (matchingTests.length === 0) {
        errors.push(
          `Missing active test for ${id} (lot ${lot.id}): expected a test whose title starts with "${id}"`
        )
        continue
      }

      if (def?.isE2e) {
        const hasBrowserTest = matchingTests.some((t) => t.suite === 'browser')
        if (!hasBrowserTest) {
          errors.push(
            `Criterion ${id} (lot ${lot.id}) is (e2e) and must be covered in tests/browser/ (found only in: ${matchingTests.map((t) => t.file).join(', ')})`
          )
        }
      } else {
        const allowedSuites = new Set(['functional', 'secrecy', 'docker'])
        const hasValidSuiteTest = matchingTests.some((t) => allowedSuites.has(t.suite))
        if (!hasValidSuiteTest) {
          errors.push(
            `Criterion ${id} (lot ${lot.id}) must be covered in functional, secrecy, or docker suite (found only in: ${matchingTests.map((t) => t.file).join(', ')})`
          )
        }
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
  const result = checkCriteria(rootDir)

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
