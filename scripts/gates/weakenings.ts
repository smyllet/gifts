import ts from 'typescript'
import { parse as parseVueSfc } from 'vue/compiler-sfc'
import {
  extractActiveTestsFromSource,
  extractDisabledTestCallsFromSource,
  type RoadmapLot,
} from '../check_criteria.ts'
import { findRemovedCriteriaInRoadmap } from './roadmap.ts'
import { CONTROL_SCRIPT_NAMES, type PullRequestFile, type WeakeningFinding } from './types.ts'

const GATE_FILE_PATTERNS = [
  /^scripts\/gates\.ts$/,
  /^scripts\/gates\/.+$/,
  /^scripts\/check_criteria\.ts$/,
  /^\.github\/workflows\/.+$/,
  /^tests\/secrecy\/neutralized_values\.ts$/,
  /(?:^|\/)eslint\.config\..+$/,
  /(?:^|\/)\.eslintrc(?:\..+)?$/,
  /^\.prettierignore$/,
  /(?:^|\/)tsconfig(?:\..+)?\.json$/,
]

const SCREEN_FILE_PATTERNS = [
  /^inertia\/pages\/.+/,
  /^inertia\/layouts\/.+/,
  /^inertia\/components\/.+/,
  /^inertia\/css\/.+/,
]

const LINT_OR_TS_CONFIG_PATTERNS = [
  /(?:^|\/)eslint\.config\..+$/,
  /(?:^|\/)\.eslintrc(?:\..+)?$/,
  /(?:^|\/)tsconfig(?:\..+)?\.json$/,
]

/**
 * A25: Only the exact Tuyau-generated registry files may carry the single Prettier directive
 * emitted by `node ace codegen`. Any other file under `.adonisjs/` or any other directive is checked.
 */
const GENERATED_TUYAU_REGISTRY_FILES = new Set([
  '.adonisjs/client/registry/index.ts',
  '.adonisjs/client/registry/schema.d.ts',
  '.adonisjs/client/registry/tree.d.ts',
])

const ALLOWED_TUYAU_DIRECTIVE = '/* eslint-disable prettier/prettier */'

export function isControlScriptName(name: string): boolean {
  if (CONTROL_SCRIPT_NAMES.has(name)) return true
  if (name.startsWith('pre') && CONTROL_SCRIPT_NAMES.has(name.slice(3))) return true
  if (name.startsWith('post') && CONTROL_SCRIPT_NAMES.has(name.slice(4))) return true
  return false
}

function matchesGatePath(path: string): boolean {
  return GATE_FILE_PATTERNS.some((pattern) => pattern.test(path))
}

export function isScreenFile(filename: string): boolean {
  return SCREEN_FILE_PATTERNS.some((pattern) => pattern.test(filename))
}

export function isLintOrTsConfigFile(filename: string): boolean {
  return LINT_OR_TS_CONFIG_PATTERNS.some((pattern) => pattern.test(filename))
}

export function isCriteriaDocFile(filename: string): boolean {
  return (
    filename === 'docs/secrecy.md' ||
    filename === 'docs/deployment.md' ||
    /^docs\/features\/.+\.md$/.test(filename)
  )
}

export function isCodeFile(filename: string): boolean {
  return /\.(?:ts|js|vue|mts|cts|mjs|cjs)$/.test(filename)
}

export function isSpecFile(filename: string): boolean {
  return /^tests\/[^/]+\/.+\.spec\.(?:ts|js)$/.test(filename)
}

export function testSuiteOf(filename: string): string | null {
  const match = filename.match(/^tests\/([^/]+)\/.+\.spec\.(?:ts|js)$/)
  return match ? match[1] : null
}

export function getChangedControlScripts(file: PullRequestFile): string[] {
  if (file.baseContent === undefined || file.headContent === undefined) {
    return ['<unreadable>']
  }
  try {
    const basePkg = JSON.parse(file.baseContent || '{}') as { scripts?: Record<string, string> }
    const headPkg = JSON.parse(file.headContent || '{}') as { scripts?: Record<string, string> }
    const baseScripts = basePkg.scripts ?? {}
    const headScripts = headPkg.scripts ?? {}
    const keys = new Set([...Object.keys(baseScripts), ...Object.keys(headScripts)])
    const changed: string[] = []
    for (const key of keys) {
      if (!isControlScriptName(key)) continue
      if (baseScripts[key] !== headScripts[key]) {
        changed.push(key)
      }
    }
    return changed.sort()
  } catch {
    return ['<unreadable>']
  }
}

interface ParsedAdonisTests {
  normalizedText: string
  forceExit: string | null
  suites: Array<{ name: string; files: string }>
}

function parseAdonisTestsSection(source: string): ParsedAdonisTests | null {
  const sf = ts.createSourceFile('adonisrc.ts', source, ts.ScriptTarget.Latest, true)
  let testsNode: ts.ObjectLiteralExpression | null = null

  function findTestsProp(node: ts.Node) {
    if (testsNode) return
    if (
      ts.isPropertyAssignment(node) &&
      ((ts.isIdentifier(node.name) && node.name.text === 'tests') ||
        (ts.isStringLiteral(node.name) && node.name.text === 'tests')) &&
      ts.isObjectLiteralExpression(node.initializer)
    ) {
      testsNode = node.initializer
      return
    }
    ts.forEachChild(node, findTestsProp)
  }

  findTestsProp(sf)
  if (!testsNode) return null

  const obj = testsNode as ts.ObjectLiteralExpression
  const suites: Array<{ name: string; files: string }> = []
  let forceExit: string | null = null

  for (const prop of obj.properties) {
    if (!ts.isPropertyAssignment(prop)) continue
    const propName = ts.isIdentifier(prop.name)
      ? prop.name.text
      : ts.isStringLiteral(prop.name)
        ? prop.name.text
        : ''

    if (propName === 'forceExit') {
      forceExit = prop.initializer.getText(sf).trim()
    } else if (propName === 'suites' && ts.isArrayLiteralExpression(prop.initializer)) {
      for (const el of prop.initializer.elements) {
        if (!ts.isObjectLiteralExpression(el)) continue
        let name = ''
        let files = ''
        for (const sp of el.properties) {
          if (!ts.isPropertyAssignment(sp)) continue
          const spName = ts.isIdentifier(sp.name)
            ? sp.name.text
            : ts.isStringLiteral(sp.name)
              ? sp.name.text
              : ''
          if (spName === 'name' && ts.isStringLiteral(sp.initializer)) {
            name = sp.initializer.text
          } else if (spName === 'files') {
            files = sp.initializer.getText(sf).replace(/\s+/g, ' ').trim()
          }
        }
        if (name) suites.push({ name, files })
      }
    }
  }

  return {
    normalizedText: obj.getText(sf).replace(/\s+/g, ' ').trim(),
    forceExit,
    suites,
  }
}

export function adonisRcTestsChanged(file: PullRequestFile): boolean {
  if (file.baseContent === undefined || file.headContent === undefined) return true
  const baseTests = parseAdonisTestsSection(file.baseContent)
  const headTests = parseAdonisTestsSection(file.headContent)
  if (!baseTests || !headTests) return baseTests?.normalizedText !== headTests?.normalizedText
  return baseTests.normalizedText !== headTests.normalizedText
}

export function isGateFile(filename: string, file?: PullRequestFile): boolean {
  if (matchesGatePath(filename)) return true
  if (file?.previousFilename && matchesGatePath(file.previousFilename)) return true

  if (filename === 'package.json' || file?.previousFilename === 'package.json') {
    return file ? getChangedControlScripts(file).length > 0 : true
  }
  if (filename === 'adonisrc.ts' || file?.previousFilename === 'adonisrc.ts') {
    return file ? adonisRcTestsChanged(file) : true
  }
  return false
}

function isCheckScriptOnlyAddingSuites(baseCmd: string, headCmd: string): boolean {
  const baseParts = baseCmd.split('&&').map((s) => s.trim())
  const headParts = headCmd.split('&&').map((s) => s.trim())
  if (baseParts.length !== headParts.length) return false

  return baseParts.every((bp, idx) => {
    const hp = headParts[idx]
    if (bp === hp) return true
    if (bp.startsWith('pnpm test ') && hp.startsWith(`${bp} `)) {
      const added = hp.slice(bp.length).trim().split(/\s+/)
      return added.length > 0 && added.every((suite) => /^[a-z][a-z0-9_-]*$/.test(suite))
    }
    return false
  })
}

function parseWorkflowJobs(
  yaml: string
): Map<string, { runs: string[]; uses: string[]; ifs: string[] }> {
  const jobs = new Map<string, { runs: string[]; uses: string[]; ifs: string[] }>()
  const lines = yaml.replace(/\r\n/g, '\n').split('\n')
  let inJobs = false
  let currentJob: string | null = null
  let inRunBlock = false
  let runBlockIndent = 0

  for (const line of lines) {
    if (/^jobs:\s*$/.test(line)) {
      inJobs = true
      currentJob = null
      inRunBlock = false
      continue
    }
    if (!inJobs) continue
    if (/^\S/.test(line) && !line.startsWith('#')) {
      inJobs = false
      currentJob = null
      inRunBlock = false
      continue
    }

    const jobMatch = line.match(/^ {2}([a-zA-Z0-9_-]+):\s*$/)
    if (jobMatch) {
      currentJob = jobMatch[1]
      inRunBlock = false
      jobs.set(currentJob, { runs: [], uses: [], ifs: [] })
      continue
    }

    if (!currentJob) continue
    const entry = jobs.get(currentJob)!

    if (inRunBlock) {
      const trimmed = line.trim()
      if (trimmed.length === 0) continue
      const indent = line.length - line.trimStart().length
      if (indent > runBlockIndent) {
        if (!trimmed.startsWith('#')) entry.runs.push(trimmed)
        continue
      }
      inRunBlock = false
    }

    const ifMatch = line.match(/^\s+(?:-\s+)?if:\s*(.+?)\s*$/)
    if (ifMatch) {
      entry.ifs.push(ifMatch[1])
      continue
    }

    const usesMatch = line.match(/^\s+(?:-\s+)?uses:\s*(\S+)/)
    if (usesMatch) {
      entry.uses.push(usesMatch[1])
      continue
    }

    const runMultiMatch = line.match(/^(\s+)(?:-\s+)?run:\s*[|>][-+]?\s*$/)
    if (runMultiMatch) {
      inRunBlock = true
      runBlockIndent = runMultiMatch[1].length
      continue
    }

    const runSingleMatch = line.match(/^\s+(?:-\s+)?run:\s*(.+?)\s*$/)
    if (runSingleMatch) {
      entry.runs.push(runSingleMatch[1])
    }
  }

  return jobs
}

function isWorkflowControlWeakenedDuringL02(baseYaml: string, headYaml: string): boolean {
  const baseJobs = parseWorkflowJobs(baseYaml)
  const headJobs = parseWorkflowJobs(headYaml)

  for (const [jobName, baseJob] of baseJobs) {
    // L02 replaces the pre-L02 browser placeholder job with the real Playwright suite
    if (jobName === 'browser') continue

    const headJob = headJobs.get(jobName)
    if (!headJob) return true

    if (headJob.ifs.length !== baseJob.ifs.length) return true
    for (let i = 0; i < baseJob.ifs.length; i++) {
      if (headJob.ifs[i] !== baseJob.ifs[i]) return true
    }

    for (const u of baseJob.uses) {
      if (!headJob.uses.includes(u)) return true
    }

    for (const cmd of baseJob.runs) {
      const preserved = headJob.runs.some((hCmd) => {
        if (hCmd === cmd) return true
        if (cmd.startsWith('pnpm test ') && hCmd.startsWith(`${cmd} `)) {
          const added = hCmd.slice(cmd.length).trim().split(/\s+/)
          return added.length > 0 && added.every((suite) => /^[a-z][a-z0-9_-]*$/.test(suite))
        }
        return false
      })
      if (!preserved) return true
    }
  }

  return false
}

/**
 * R15: During L02 (l01DoneOnBase && !l02DoneOnBase), adding a new suite/job or creating
 * `tests/secrecy/neutralized_values.ts` is allowed, but modifying any existing control
 * requires an accepted Assouplissement.
 */
function detectL02ControlModifications(file: PullRequestFile): WeakeningFinding[] {
  const findings: WeakeningFinding[] = []

  if (file.filename === 'package.json') {
    const changed = getChangedControlScripts(file)
    if (changed.length === 0) return findings
    if (changed.includes('<unreadable>')) {
      findings.push({
        message: 'scripts de contrôle illisibles dans package.json',
        file: file.filename,
      })
      return findings
    }
    const basePkg = JSON.parse(file.baseContent || '{}') as { scripts?: Record<string, string> }
    const headPkg = JSON.parse(file.headContent || '{}') as { scripts?: Record<string, string> }
    for (const name of changed) {
      const baseCmd = basePkg.scripts?.[name] ?? ''
      const headCmd = headPkg.scripts?.[name] ?? ''
      if (name === 'check' && baseCmd && isCheckScriptOnlyAddingSuites(baseCmd, headCmd)) {
        continue
      }
      findings.push({
        message: `commande de contrôle "${name}" modifiée dans package.json`,
        file: file.filename,
      })
    }
    return findings
  }

  if (file.filename === 'adonisrc.ts' && adonisRcTestsChanged(file)) {
    const baseTests = file.baseContent ? parseAdonisTestsSection(file.baseContent) : null
    const headTests = file.headContent ? parseAdonisTestsSection(file.headContent) : null
    if (!baseTests || !headTests) {
      findings.push({
        message: 'section tests de adonisrc.ts illisible ou supprimée',
        file: file.filename,
      })
      return findings
    }
    if (baseTests.forceExit !== headTests.forceExit) {
      findings.push({
        message: 'option forceExit modifiée dans adonisrc.ts',
        file: file.filename,
      })
    }
    for (const baseSuite of baseTests.suites) {
      const match = headTests.suites.find(
        (s) => s.name === baseSuite.name && s.files === baseSuite.files
      )
      if (!match) {
        findings.push({
          message: `suite existante "${baseSuite.name}" modifiée ou supprimée dans adonisrc.ts`,
          file: file.filename,
        })
      }
    }
    return findings
  }

  if (/^\.github\/workflows\/.+/.test(file.filename)) {
    if (file.status === 'added') return findings
    if (file.baseContent === undefined || file.headContent === undefined) {
      findings.push({
        message: `contenu du workflow indisponible pour ${file.filename}`,
        file: file.filename,
      })
      return findings
    }
    if (isWorkflowControlWeakenedDuringL02(file.baseContent, file.headContent)) {
      findings.push({
        message: `contrôle CI existant modifié dans ${file.filename}`,
        file: file.filename,
      })
    }
    return findings
  }

  if (file.filename === 'tests/secrecy/neutralized_values.ts' && file.status === 'added') {
    return findings
  }

  // Any other gate file (scripts/gates*, scripts/check_criteria.ts, .prettierignore, etc.)
  // Note: lint/TS config files are already reported by the lint/TS config check below
  if (
    (matchesGatePath(file.filename) ||
      (file.previousFilename ? matchesGatePath(file.previousFilename) : false)) &&
    !isLintOrTsConfigFile(file.filename)
  ) {
    findings.push({
      message: `contrôle existant modifié : ${file.filename}`,
      file: file.filename,
    })
  }

  return findings
}

export function extractTsComments(sourceText: string, filePath: string): string[] {
  const sf = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true)
  const seen = new Set<number>()
  const comments: string[] = []

  function record(ranges: ts.CommentRange[] | undefined) {
    if (!ranges) return
    for (const r of ranges) {
      if (seen.has(r.pos)) continue
      seen.add(r.pos)
      comments.push(sourceText.slice(r.pos, r.end))
    }
  }

  function walk(node: ts.Node) {
    const children = node.getChildren(sf)
    if (children.length === 0) {
      record(ts.getLeadingCommentRanges(sourceText, node.getFullStart()))
      record(ts.getTrailingCommentRanges(sourceText, node.getEnd()))
    } else {
      for (const child of children) {
        walk(child)
      }
    }
  }

  walk(sf)
  return comments
}

interface ExtractedComment {
  raw: string
  isHtml: boolean
}

function extractVueComments(sourceText: string, filePath: string): ExtractedComment[] {
  const results: ExtractedComment[] = []
  const { descriptor } = parseVueSfc(sourceText, { filename: filePath })

  if (descriptor.script?.content) {
    for (const c of extractTsComments(descriptor.script.content, `${filePath}.script.ts`)) {
      results.push({ raw: c, isHtml: false })
    }
  }
  if (descriptor.scriptSetup?.content) {
    for (const c of extractTsComments(
      descriptor.scriptSetup.content,
      `${filePath}.script-setup.ts`
    )) {
      results.push({ raw: c, isHtml: false })
    }
  }

  // Walk parsed template AST for real HTML comments and JS comments inside template expressions
  function walkTemplateNode(node: unknown) {
    if (!node || typeof node !== 'object') return
    const n = node as Record<string, unknown>
    if (n.type === 3 && typeof n.content === 'string') {
      results.push({ raw: `<!--${n.content}-->`, isHtml: true })
      return
    }
    if (n.type === 5 && n.content && typeof n.content === 'object') {
      const exp = (n.content as Record<string, unknown>).content
      if (typeof exp === 'string') {
        for (const c of extractTsComments(exp, `${filePath}.expr.ts`)) {
          results.push({ raw: c, isHtml: false })
        }
      }
    }
    if (Array.isArray(n.props)) {
      for (const prop of n.props) {
        if (prop && typeof prop === 'object') {
          const p = prop as Record<string, unknown>
          if (p.type === 7 && p.exp && typeof p.exp === 'object') {
            const exp = (p.exp as Record<string, unknown>).content
            if (typeof exp === 'string') {
              for (const c of extractTsComments(exp, `${filePath}.dir.ts`)) {
                results.push({ raw: c, isHtml: false })
              }
            }
          }
        }
      }
    }
    if (Array.isArray(n.children)) {
      for (const child of n.children) {
        walkTemplateNode(child)
      }
    }
  }

  if (descriptor.template?.ast) {
    walkTemplateNode(descriptor.template.ast)
  }

  // Capture top-level HTML comments outside every SFC block (<template>, <script>, <style>, etc.)
  const chars = [...sourceText]
  const blocks = [
    descriptor.template,
    descriptor.script,
    descriptor.scriptSetup,
    ...descriptor.styles,
    ...descriptor.customBlocks,
  ].filter((b): b is NonNullable<typeof b> => b !== null && b !== undefined)

  for (const block of blocks) {
    const start = block.loc.start.offset
    const end = block.loc.end.offset
    for (let i = start; i < end && i < chars.length; i++) {
      chars[i] = ' '
    }
  }
  const outsideBlocks = chars.join('')
  for (const match of outsideBlocks.matchAll(/<!--[\s\S]*?-->/g)) {
    results.push({ raw: match[0], isHtml: true })
  }

  return results
}

function isDirectiveComment(comment: ExtractedComment, filename: string): boolean {
  const raw = comment.raw.trim()

  if (GENERATED_TUYAU_REGISTRY_FILES.has(filename) && raw === ALLOWED_TUYAU_DIRECTIVE) {
    return false
  }

  if (comment.isHtml) {
    const inner = raw.replace(/^<!--/, '').replace(/-->$/, '').trim()
    return /^eslint-disable(?:-next-line|-line)?(?:\s|$)/.test(inner) || /^eslint\s+/.test(inner)
  }

  if (raw.startsWith('//')) {
    const inner = raw.replace(/^\/+/, '').trim()
    return (
      /^eslint-disable(?:-next-line|-line)?(?:\s|$)/.test(inner) ||
      /^@ts-(?:ignore|expect-error|nocheck)\b/.test(inner)
    )
  }

  if (raw.startsWith('/*')) {
    const inner = raw.replace(/^\/\*/, '').replace(/\*\/$/, '').trim()
    if (
      /^eslint-disable(?:-next-line|-line)?(?:\s|$)/.test(inner) ||
      /^eslint\s+/.test(inner) ||
      /^@ts-(?:ignore|expect-error|nocheck)\b/.test(inner)
    ) {
      return true
    }
    // Check multiline block comments where a line starts with @ts-* after optional leading *
    for (const line of inner.split(/\r?\n/)) {
      const cleaned = line.trim().replace(/^\*+\s*/, '')
      if (/^@ts-(?:ignore|expect-error|nocheck)\b/.test(cleaned)) {
        return true
      }
    }
  }

  return false
}

export function extractDirectiveComments(sourceText: string, filename: string): string[] {
  const comments: ExtractedComment[] = filename.endsWith('.vue')
    ? extractVueComments(sourceText, filename)
    : extractTsComments(sourceText, filename).map((raw) => ({ raw, isHtml: false }))

  return comments
    .filter((c) => isDirectiveComment(c, filename))
    .map((c) => c.raw.replace(/\s+/g, ' ').trim())
}

function countMultiset(items: string[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const item of items) {
    counts.set(item, (counts.get(item) ?? 0) + 1)
  }
  return counts
}

function addedMultisetItems(baseItems: string[], headItems: string[]): string[] {
  const baseCounts = countMultiset(baseItems)
  const added: string[] = []
  for (const item of headItems) {
    const rem = baseCounts.get(item) ?? 0
    if (rem > 0) {
      baseCounts.set(item, rem - 1)
    } else {
      added.push(item)
    }
  }
  return added
}

function extractCriterionLines(markdown: string): Map<string, string> {
  const map = new Map<string, string>()
  for (const rawLine of markdown.replace(/\r\n/g, '\n').split('\n')) {
    const trimmed = rawLine.trim()
    const match = trimmed.match(/^-\s+\*\*([A-Z]+-\d+)\*\*/)
    if (match) {
      map.set(match[1], trimmed)
    }
  }
  return map
}

export function detectWeakenings(
  files: PullRequestFile[],
  baseLots: RoadmapLot[],
  headLots: RoadmapLot[],
  l01DoneOnBase: boolean,
  l02DoneOnBase: boolean
): WeakeningFinding[] {
  const findings: WeakeningFinding[] = []

  const removedRoadmapCriteria = findRemovedCriteriaInRoadmap(baseLots, headLots)
  for (const id of removedRoadmapCriteria) {
    findings.push({
      message: `critère ${id} retiré de docs/roadmap.md`,
      file: 'docs/roadmap.md',
      criterion: id,
    })
  }

  // Build head active tests per suite across all touched spec files so same-suite refactors work
  // while every active base test (with or without a criterion ID) MUST remain active (A19)
  const headActiveBySuite = new Map<string, Map<string, number>>()
  for (const file of files) {
    if (file.status === 'removed' || !isSpecFile(file.filename)) continue
    const suite = testSuiteOf(file.filename)!
    if (file.headContent === undefined) continue
    const active = extractActiveTestsFromSource(file.headContent, file.filename, suite)
    let suiteMap = headActiveBySuite.get(suite)
    if (!suiteMap) {
      suiteMap = new Map()
      headActiveBySuite.set(suite, suiteMap)
    }
    for (const t of active) {
      suiteMap.set(t.title, (suiteMap.get(t.title) ?? 0) + 1)
    }
  }

  for (const file of files) {
    const isTest = isSpecFile(file.filename) || /^tests\/.+\.(?:ts|js)$/.test(file.filename)
    const isSpec = isSpecFile(file.filename)
    const isCritDoc = isCriteriaDocFile(file.filename)
    const isCode = isCodeFile(file.filename)

    // R15: During L02, modifying an existing control requires an Assouplissement
    if (l01DoneOnBase && !l02DoneOnBase) {
      findings.push(...detectL02ControlModifications(file))
    }

    if (file.previousFilename) {
      const prevSuite = testSuiteOf(file.previousFilename)
      const currSuite = testSuiteOf(file.filename)
      if (prevSuite !== null && currSuite !== prevSuite) {
        findings.push({
          message: `fichier de test renommé hors de sa suite : ${file.previousFilename} -> ${file.filename}`,
          file: file.filename,
        })
      }
    }

    if (isTest && file.status === 'removed') {
      findings.push({
        message: `fichier de test supprimé : ${file.filename}`,
        file: file.filename,
      })
      continue
    }

    if (isLintOrTsConfigFile(file.filename)) {
      const isInitialL01Config =
        file.status === 'added' &&
        !l01DoneOnBase &&
        (!file.filename.includes('/') || file.filename === 'inertia/tsconfig.json')
      if (!isInitialL01Config) {
        findings.push({
          message: `configuration lint/TypeScript modifiée : ${file.filename}`,
          file: file.filename,
        })
      }
    }

    // Fail closed if required source content is unavailable
    const needsHead = file.status !== 'removed' && (isSpec || isCritDoc || isCode)
    const needsBase = file.status !== 'added' && (isSpec || isCritDoc || isCode)
    if (
      (needsHead && file.headContent === undefined) ||
      (needsBase && file.baseContent === undefined)
    ) {
      findings.push({
        message: `contenu indisponible (échec fermé) pour ${file.filename}`,
        file: file.filename,
      })
      continue
    }

    const baseText = file.baseContent ?? ''
    const headText = file.headContent ?? ''

    // AST-based test analysis (R12, A19, A6, A9)
    if (isSpec) {
      const basePath = file.previousFilename ?? file.filename
      const baseSuite = testSuiteOf(basePath) ?? testSuiteOf(file.filename)!
      if (file.status !== 'added') {
        const baseActive = extractActiveTestsFromSource(baseText, basePath, baseSuite)
        const suiteMap = headActiveBySuite.get(baseSuite)
        for (const baseTest of baseActive) {
          const remaining = suiteMap?.get(baseTest.title) ?? 0
          if (remaining > 0) {
            suiteMap!.set(baseTest.title, remaining - 1)
          } else {
            findings.push({
              message: `test actif retiré ou neutralisé dans ${file.filename} : "${baseTest.title}"`,
              file: file.filename,
            })
          }
        }
      }

      const baseDisabled =
        file.status === 'added' ? [] : extractDisabledTestCallsFromSource(baseText, basePath)
      const headDisabled = extractDisabledTestCallsFromSource(headText, file.filename)
      const addedDisabled = addedMultisetItems(baseDisabled, headDisabled)
      for (const call of addedDisabled) {
        findings.push({
          message: `test ignoré, isolé ou marqué fails ajouté dans ${file.filename} (${call})`,
          file: file.filename,
        })
      }
    }

    // Criteria docs comparison (A7)
    if (isCritDoc) {
      const baseCriteria = extractCriterionLines(baseText)
      const headCriteria = extractCriterionLines(headText)
      for (const [id, baseLine] of baseCriteria) {
        if (headCriteria.get(id) !== baseLine) {
          findings.push({
            message: `critère ${id} retiré ou réécrit dans ${file.filename}`,
            file: file.filename,
            criterion: id,
          })
        }
      }
    }

    // AST-based lint/TS directive detection in real comments (R12, R8, A8, A25)
    if (isCode && file.status !== 'removed') {
      const baseDirectives =
        file.status === 'added'
          ? []
          : extractDirectiveComments(baseText, file.previousFilename ?? file.filename)
      const headDirectives = extractDirectiveComments(headText, file.filename)
      const addedDirectives = addedMultisetItems(baseDirectives, headDirectives)
      for (const directive of addedDirectives) {
        findings.push({
          message: `règle lint/TypeScript désactivée dans ${file.filename} (${directive})`,
          file: file.filename,
        })
      }
    }
  }

  return findings
}

export function extractDeclaredRelaxations(prBody: string): string[] {
  const relaxations: string[] = []
  for (const rawLine of prBody.normalize('NFC').replace(/\r\n/g, '\n').split('\n')) {
    const match = rawLine.trim().match(/^Assouplissement\s*:\s*(.+?)\s*$/i)
    if (match && match[1].trim().length > 0) {
      relaxations.push(match[1].trim())
    }
  }
  return relaxations
}

/**
 * R16: Exact relative path matching only (no basename matching), bounded so `app/index.ts`
 * does not accidentally match `other/app/index.ts` or `app/index.ts.bak`.
 */
export function mentionsExactPath(relaxText: string, filePath: string): boolean {
  const escaped = filePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|[\\s\`'"(])${escaped}(?:$|[\\s\`'".,;:)])`).test(relaxText)
}

export function matchRelaxationToFinding(relaxText: string, finding: WeakeningFinding): boolean {
  if (finding.file && mentionsExactPath(relaxText, finding.file)) {
    return true
  }
  if (finding.criterion && new RegExp(`\\b${finding.criterion}\\b`).test(relaxText)) {
    return true
  }
  return false
}
