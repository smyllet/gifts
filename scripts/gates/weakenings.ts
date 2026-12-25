import ts from 'typescript'
import { parse as parseVueSfc } from 'vue/compiler-sfc'
import { isDeepStrictEqual } from 'node:util'
import { parseDocument } from 'yaml'
import type { RoadmapLot } from '../check_criteria.ts'
import { analyzeTestSource, testSuiteOf } from './test_sources.ts'
import type { ProtectedChange } from './agreements.ts'
import { protocolLines } from './reviews.ts'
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
  return /^(?:inertia|resources\/views)\/.+/.test(filename)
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
  return /\.(?:[cm]?[jt]s|[jt]sx|vue)$/.test(filename)
}

export function isSpecFile(filename: string): boolean {
  return /^tests\/[^/]+\/.+\.spec\.(?:ts|js)$/.test(filename)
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function staticProperties(node: ts.ObjectLiteralExpression) {
  const values = new Map<string, ts.Expression>()
  for (const prop of node.properties) {
    if (
      !ts.isPropertyAssignment(prop) ||
      !(ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name))
    ) {
      return null
    }
    if (values.has(prop.name.text)) return null
    values.set(prop.name.text, prop.initializer)
  }
  return values
}

function literal(node: ts.Expression): unknown {
  if (ts.isStringLiteralLike(node)) return node.text
  if (ts.isNumericLiteral(node)) return Number(node.text)
  if (node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword) {
    return node.kind === ts.SyntaxKind.TrueKeyword
  }
  if (node.kind === ts.SyntaxKind.NullKeyword) return null
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(literal)
  if (ts.isObjectLiteralExpression(node)) {
    const properties = staticProperties(node)
    if (properties)
      return Object.fromEntries([...properties].map(([key, value]) => [key, literal(value)]))
  }
  throw new Error('expected a literal test configuration')
}

function parseAdonisTestsSection(source: string) {
  const tree = ts.createSourceFile('adonisrc.ts', source, ts.ScriptTarget.Latest, true)
  const exported = tree.statements.find(ts.isExportAssignment)?.expression
  if (
    !exported ||
    !ts.isCallExpression(exported) ||
    !ts.isIdentifier(exported.expression) ||
    exported.expression.text !== 'defineConfig' ||
    exported.arguments.length !== 1 ||
    !ts.isObjectLiteralExpression(exported.arguments[0])
  )
    return null
  const config = staticProperties(exported.arguments[0])
  const tests = config?.get('tests')
  if (!tests || !ts.isObjectLiteralExpression(tests)) return null
  try {
    const { suites, ...settings } = literal(tests) as Record<string, unknown>
    if (
      !Array.isArray(suites) ||
      !suites.every((suite) => isRecord(suite) && typeof suite.name === 'string')
    ) {
      return null
    }
    if (new Set(suites.map((suite) => suite.name)).size !== suites.length) return null
    return { suites, settings }
  } catch {
    return null
  }
}

export function adonisRcTestsChanged(file: PullRequestFile): boolean {
  const base = parseAdonisTestsSection(file.baseContent ?? '')
  const head = parseAdonisTestsSection(file.headContent ?? '')
  return !base || !head || !isDeepStrictEqual(base, head)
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

function parseWorkflow(source: string) {
  try {
    const doc = parseDocument(source)
    if (doc.errors.length || doc.warnings.length) return null
    const workflow: unknown = doc.toJS({ maxAliasCount: 0 })
    if (!isRecord(workflow) || !isRecord(workflow.jobs)) return null
    const { jobs, ...settings } = workflow
    return { jobs, settings }
  } catch {
    return null
  }
}

function onlyAddsWorkflowJobsAndSteps(baseSource: string, headSource: string): boolean {
  const base = parseWorkflow(baseSource)
  const head = parseWorkflow(headSource)
  if (!base || !head || !isDeepStrictEqual(base.settings, head.settings)) return false
  const usedNames = new Set(
    Object.entries(base.jobs).map(([id, job]) => (isRecord(job) ? (job.name ?? id) : id))
  )
  for (const [id, job] of Object.entries(head.jobs)) {
    if (Object.hasOwn(base.jobs, id)) continue
    const name = isRecord(job) ? (job.name ?? id) : null
    if (typeof name !== 'string' || name.includes('${{') || usedNames.has(name)) return false
    usedNames.add(name)
  }
  return Object.entries(base.jobs).every(([name, job]) => {
    const next = Object.hasOwn(head.jobs, name) ? head.jobs[name] : null
    if (!isRecord(job) || !isRecord(next)) return false
    const { steps: baseSteps, ...baseSettings } = job
    const { steps: headSteps, ...headSettings } = next
    if (!isDeepStrictEqual(baseSettings, headSettings)) return false
    if (!Array.isArray(baseSteps) || !Array.isArray(headSteps))
      return isDeepStrictEqual(baseSteps, headSteps)
    return isDeepStrictEqual(baseSteps, headSteps.slice(0, baseSteps.length))
  })
}

function detectL02ControlModifications(file: PullRequestFile): WeakeningFinding[] {
  const { filename, previousFilename, baseContent = '', headContent = '' } = file
  if (filename === 'package.json' && !previousFilename) {
    const changed = getChangedControlScripts(file)
    if (changed.length === 0) return []
    if (changed.includes('<unreadable>')) {
      return [{ file: filename, message: 'scripts de contrôle illisibles dans package.json' }]
    }
    const base = JSON.parse(baseContent).scripts ?? {}
    const head = JSON.parse(headContent).scripts ?? {}
    return changed
      .filter(
        (name) =>
          !(
            name === 'check' &&
            typeof base.check === 'string' &&
            typeof head.check === 'string' &&
            isCheckScriptOnlyAddingSuites(base.check, head.check)
          )
      )
      .map((name) => ({
        file: filename,
        message: `commande de contrôle "${name}" modifiée dans package.json`,
      }))
  }

  if (filename === 'adonisrc.ts' && !previousFilename) {
    const base = parseAdonisTestsSection(baseContent)
    const head = parseAdonisTestsSection(headContent)
    if (
      base &&
      head &&
      isDeepStrictEqual(base.settings, head.settings) &&
      isDeepStrictEqual(
        base.suites,
        head.suites.filter((suite) => base.suites.some((existing) => existing.name === suite.name))
      )
    )
      return []
    return [
      {
        file: filename,
        message:
          'contrôle modifié dans adonisrc.ts : ajouter des suites littérales sans modifier les réglages existants',
      },
    ]
  }

  if (
    filename === '.github/workflows/ci.yml' &&
    file.status === 'modified' &&
    !previousFilename &&
    onlyAddsWorkflowJobsAndSteps(baseContent, headContent)
  )
    return []

  if (filename === 'tests/secrecy/neutralized_values.ts' && file.status === 'added') return []

  if (isGateFile(filename, file) && !isLintOrTsConfigFile(filename)) {
    return [
      {
        file: filename,
        message: `contrôle existant modifié : ${filename} (dans ci.yml, ajouter seulement des jobs ou des étapes en fin de job)`,
      },
    ]
  }
  return []
}

export function extractTsComments(sourceText: string, filePath: string): string[] {
  const sf = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true)
  const seen = new Set<number>()
  const comments: string[] = []

  function addRanges(ranges: ts.CommentRange[] | undefined) {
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
      addRanges(ts.getLeadingCommentRanges(sourceText, node.getFullStart()))
      addRanges(ts.getTrailingCommentRanges(sourceText, node.getEnd()))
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
  const { descriptor } = parseVueSfc(sourceText, {
    filename: filePath,
    templateParseOptions: { comments: true },
  })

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
  const chars = sourceText.split('')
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

function isDirectiveComment({ raw, isHtml }: ExtractedComment, filename: string): boolean {
  const comment = raw.trim()
  if (GENERATED_TUYAU_REGISTRY_FILES.has(filename) && comment === ALLOWED_TUYAU_DIRECTIVE) {
    return false
  }
  const inner = comment
    .replace(/^(?:<!--|\/\*|\/+)/, '')
    .replace(/(?:-->|\*\/)$/, '')
    .trim()
  if (/^eslint-disable(?:-next-line|-line)?(?:\s|$)/.test(inner)) return true
  if ((isHtml || comment.startsWith('/*')) && /^eslint\s+/.test(inner)) return true
  if (isHtml) return /@vue-(?:ignore|expect-error|skip|nocheck)\b/.test(inner)
  return inner
    .split(/\r?\n/)
    .some((line) => /^\s*\**\s*@ts-(?:ignore|expect-error|nocheck)\b/.test(line))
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

/** Compares the spec text of the criteria of completed lots, which only the owner can change. */
export function compareCompletedCriteria(files: PullRequestFile[], completed: Set<string>) {
  const changes: ProtectedChange[] = []
  const refusals: string[] = []
  const specs = files.map((file) => {
    const read = (path: string, source = '') =>
      isCriteriaDocFile(path) ? extractCriterionLines(source) : new Map<string, string>()
    return {
      filename: file.filename,
      base: read(file.previousFilename ?? file.filename, file.baseContent),
      head: read(file.filename, file.status === 'removed' ? '' : file.headContent),
    }
  })
  for (const spec of specs) {
    for (const [id, before] of spec.base) {
      if (!completed.has(id) || spec.head.get(id) === before) continue
      const target = spec.head.has(id)
        ? spec
        : specs.find((other) => other.head.has(id) && !other.base.has(id))
      const after = target?.head.get(id)
      if (!target || after === undefined) {
        refusals.push(`critère ${id} d’un lot fait retiré de ${spec.filename} sans être déplacé`)
        continue
      }
      if (target !== spec) {
        changes.push({
          message: `critère ${id} déplacé de ${spec.filename} à ${target.filename}`,
          ids: [id],
          action: 'déplacer',
        })
      }
      if (after !== before) {
        changes.push({
          message: `critère ${id} réécrit dans ${target.filename} (« ${before} » -> « ${after} »)`,
          ids: [id],
          action: 'réécrire',
        })
      }
    }
  }
  return { changes, refusals }
}

export function detectWeakenings(
  files: PullRequestFile[],
  baseLots: RoadmapLot[],
  headLots: RoadmapLot[],
  l01DoneOnBase: boolean,
  l02DoneOnBase: boolean
) {
  const findings: WeakeningFinding[] = []

  const removedRoadmapCriteria = findRemovedCriteriaInRoadmap(baseLots, headLots)
  for (const id of removedRoadmapCriteria) {
    findings.push({
      message: `critère ${id} retiré de docs/roadmap.md`,
      file: 'docs/roadmap.md',
      criterion: id,
    })
  }

  const testSources = files.map((file) => {
    const analyze = (path: string, source: string | undefined) =>
      path.startsWith('tests/') && isCodeFile(path) && source !== undefined
        ? analyzeTestSource(source, path, testSuiteOf(path))
        : { tests: [], hooks: [], errors: [] }
    return {
      file,
      base: analyze(file.previousFilename ?? file.filename, file.baseContent),
      head: analyze(file.filename, file.headContent),
    }
  })
  const headTests = testSources.flatMap(({ head }) => head.tests)
  const changedTests: string[] = []
  for (const { file, base, head } of testSources) {
    for (const message of addedMultisetItems(base.errors, head.errors)) {
      findings.push({ file: file.filename, message })
    }
    if (file.status === 'removed') continue
    if ((base.tests.length || base.hooks.length) && !isDeepStrictEqual(base.hooks, head.hooks)) {
      changedTests.push(`${file.filename} — hooks modifiés`)
    }
    for (const test of base.tests) {
      const match = (candidate: (typeof headTests)[number]) =>
        candidate.suite === test.suite && candidate.title === test.title
      let index = headTests.findIndex(
        (candidate) =>
          match(candidate) &&
          candidate.body === test.body &&
          isDeepStrictEqual(test.loops, candidate.loops)
      )
      if (index < 0) index = headTests.findIndex(match)
      if (index < 0) {
        findings.push({
          file: file.filename,
          message: `test actif retiré ou neutralisé dans ${file.filename} : "${test.title}"`,
        })
      } else {
        const [current] = headTests.splice(index, 1)
        if (test.body !== current.body || !isDeepStrictEqual(test.loops, current.loops)) {
          changedTests.push(`${current.file} — "${current.title}"`)
        }
      }
    }
  }

  for (const file of files) {
    // A renamed file is judged under both of its paths
    const previous = file.previousFilename ?? file.filename
    const isEither = (check: (path: string) => boolean) => check(file.filename) || check(previous)
    const isTest = (path: string) => path.startsWith('tests/') && isCodeFile(path)
    const isCritDoc = isEither(isCriteriaDocFile)
    const isCode = isEither(isCodeFile)
    const formerPath = file.previousFilename ? ` (ancien : ${file.previousFilename})` : ''

    // R15: During L02, modifying an existing control requires an Assouplissement
    if (l01DoneOnBase && !l02DoneOnBase) {
      findings.push(...detectL02ControlModifications(file))
    }

    const leavesSuite = isSpecFile(previous)
      ? !isSpecFile(file.filename) || testSuiteOf(file.filename) !== testSuiteOf(previous)
      : isTest(previous) && !isTest(file.filename)
    if (leavesSuite) {
      findings.push({
        message: `fichier de test renommé hors de sa suite : ${previous} -> ${file.filename}`,
        file: file.filename,
      })
    }

    if (isTest(file.filename) && file.status === 'removed') {
      findings.push({
        message: `fichier de test supprimé : ${file.filename}`,
        file: file.filename,
      })
      continue
    }

    if (isEither(isLintOrTsConfigFile)) {
      const isInitialL01Config =
        file.status === 'added' &&
        !l01DoneOnBase &&
        (!file.filename.includes('/') || file.filename === 'inertia/tsconfig.json')
      if (!isInitialL01Config) {
        findings.push({
          message: `configuration lint/TypeScript modifiée : ${file.filename}${formerPath}`,
          file: file.filename,
        })
      }
    }

    // Fail closed if required source content is unavailable
    const needsHead = file.status !== 'removed' && (isCritDoc || isCode)
    const needsBase = file.status !== 'added' && (isCritDoc || isCode)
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

    // Criteria docs comparison (A7)
    if (isCritDoc) {
      const read = (path: string, text: string) =>
        extractCriterionLines(isCriteriaDocFile(path) ? text : '')
      const baseCriteria = read(previous, baseText)
      const headCriteria = read(file.filename, headText)
      for (const [id, baseLine] of baseCriteria) {
        if (headCriteria.get(id) !== baseLine) {
          findings.push({
            message: `critère ${id} retiré ou réécrit dans ${file.filename}${formerPath}`,
            file: file.filename,
            criterion: id,
          })
        }
      }
    }

    // AST-based lint/TS directive detection in real comments (R12, R8, A8, A25)
    if (isCodeFile(file.filename) && file.status !== 'removed') {
      const baseDirectives =
        file.status === 'added' || !isCodeFile(previous)
          ? []
          : extractDirectiveComments(baseText, previous)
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

  return { findings, changedTests }
}

export function extractDeclaredRelaxations(prBody: string): string[] {
  return protocolLines(prBody).flatMap(
    (line) => line.match(/^Assouplissement\s*:\s*(\S.*)$/i)?.[1] ?? []
  )
}

export function matchRelaxationToFinding(relaxText: string, finding: WeakeningFinding): boolean {
  const ticks = [...relaxText.matchAll(/`+/g)]
  for (let i = 0; i < ticks.length; i++) {
    const start = ticks[i]
    if (relaxText[start.index - 1] === '\\') continue
    const end = ticks.findIndex((tick, index) => index > i && tick[0].length === start[0].length)
    if (end === -1) continue
    if (
      start[0].length === 1 &&
      relaxText.slice(start.index + 1, ticks[end].index) === finding.file
    ) {
      return true
    }
    i = end
  }
  return false
}
