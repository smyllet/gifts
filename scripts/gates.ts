import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseRoadmap, type LotLevel, type RoadmapLot } from './check_criteria.ts'

export const EXPECTED_CI_JOBS = ['lint', 'test', 'browser', 'criteria', 'docker'] as const
export const VALID_PROVIDERS = ['Anthropic', 'Google', 'OpenAI'] as const
export type ProviderName = (typeof VALID_PROVIDERS)[number]

export type ReviewKind = 'relecture' | 'attaque' | 'visuel'

export interface CheckRun {
  id: number
  name: string
  status: string
  conclusion: string | null
  workflowPath?: string
  appSlug?: string
}

export interface PullRequestFile {
  filename: string
  status: string
  patch?: string
  previousFilename?: string
  baseContent?: string
  headContent?: string
}

export interface PullRequestComment {
  id: number
  authorLogin: string
  body: string
  createdAt: string
}

export interface PullRequestData {
  number: number
  repoOwner: string
  repoFullName: string
  defaultBranch: string
  baseRef: string
  baseSha: string
  baseRepoFullName: string
  headSha: string
  headRepoFullName: string | null
  headRepoFork: boolean
  authorLogin: string
  body: string
  behindBy: number
  checkRuns: CheckRun[]
  files: PullRequestFile[]
  comments: PullRequestComment[]
  baseRoadmapMarkdown: string
  headRoadmapMarkdown: string
  hasSecrecyRoutesAtHead: boolean
  secrecyRoutesNonEmptyAtHead: boolean
}

export interface ParsedReview {
  commentId: number
  kind: ReviewKind
  sha: string
  lotAuthorProvider: ProviderName
  reviewAuthorProvider: ProviderName
  bloquants: number
  aCorriger: number
  suggestions: number
  acceptedRelaxations: string[]
  blockingIds: string[]
  createdAt: string
}

export interface DismissalEntry {
  findingId: string
  sha: string
  reason: string
}

export interface DismissalAgreement {
  findingId: string
  sha: string
  reviewerProvider: ProviderName
}

export interface WeakeningFinding {
  message: string
  file?: string
  criterion?: string
}

function normalizeProvider(raw: string): ProviderName | null {
  const lower = raw.trim().toLowerCase()
  for (const p of VALID_PROVIDERS) {
    if (p.toLowerCase() === lower) return p
  }
  return null
}

function stripFencedCodeBlocks(body: string): string {
  const lines = body.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  let inFence = false
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence
      continue
    }
    if (!inFence) out.push(line)
  }
  return out.join('\n')
}

export function looksLikeMalformedReview(comment: PullRequestComment): boolean {
  const normalized = stripFencedCodeBlocks(comment.body.normalize('NFC'))
  const lines = normalized.split('\n')
  const hasReviewCue = lines.some((line) => {
    if (/^(?:\t| {4})/.test(line)) return false
    const trimmed = line.trimStart()
    if (trimmed.startsWith('>')) return false
    return /^(?:\*\*)?(?:Avis|Bloquants)\s*:/i.test(trimmed)
  })
  if (!hasReviewCue) return false
  return parseReviewComment(comment) === null
}

export function parseReviewComment(comment: PullRequestComment): ParsedReview | null {
  const rawLines = comment.body.normalize('NFC').replace(/\r\n/g, '\n').split('\n')
  const firstNonEmptyIdx = rawLines.findIndex((l) => l.trim().length > 0)
  if (firstNonEmptyIdx === -1) return null

  const firstRaw = rawLines[firstNonEmptyIdx]
  if (/^(?:\t| {4})/.test(firstRaw)) return null

  const headerLines = rawLines.slice(firstNonEmptyIdx, firstNonEmptyIdx + 6).map((l) => l.trim())
  const kindMatch = headerLines[0]?.match(/^Avis\s*:\s*(relecture|attaque|visuel)\s*$/i)
  if (!kindMatch) return null

  const shaMatch = headerLines[1]?.match(/^SHA\s*:\s*([0-9a-f]{40})\s*$/i)
  const providersMatch = headerLines[2]?.match(
    /^Auteur du lot\s*:\s*(.+?)\s+Auteur de l['’]avis\s*:\s*(.+?)\s*$/i
  )
  const countsMatch = headerLines[3]?.match(
    /^Bloquants\s*:\s*(\d+)\s+À corriger\s*:\s*(\d+)\s+Suggestions\s*:\s*(\d+)\s*$/i
  )
  const relaxMatch = headerLines[4]?.match(/^Assouplissements acceptés\s*:\s*(.+?)\s*$/i)

  if (!shaMatch || !providersMatch || !countsMatch || !relaxMatch) {
    return null
  }

  const lotAuthorProvider = normalizeProvider(providersMatch[1])
  const reviewAuthorProvider = normalizeProvider(providersMatch[2])
  if (!lotAuthorProvider || !reviewAuthorProvider) {
    return null
  }

  const rawRelax = relaxMatch[1].trim()
  const acceptedRelaxations =
    rawRelax.toLowerCase() === 'aucun' || rawRelax === '—' || rawRelax === '-'
      ? []
      : rawRelax
          .split(/\s*;\s*/)
          .map((item) => item.trim())
          .filter(Boolean)

  const blockingIds: string[] = []
  for (const line of rawLines.slice(firstNonEmptyIdx + 5)) {
    const m = line.trim().match(/^-\s+(?:\*\*)?([A-Z]+\d+)\b.*\bbloquant\b/i)
    if (m) {
      blockingIds.push(m[1].toUpperCase())
    }
  }

  return {
    commentId: comment.id,
    kind: kindMatch[1].toLowerCase() as ReviewKind,
    sha: shaMatch[1].toLowerCase(),
    lotAuthorProvider,
    reviewAuthorProvider,
    bloquants: Number.parseInt(countsMatch[1], 10),
    aCorriger: Number.parseInt(countsMatch[2], 10),
    suggestions: Number.parseInt(countsMatch[3], 10),
    acceptedRelaxations,
    blockingIds,
    createdAt: comment.createdAt,
  }
}

export function extractDismissals(comments: PullRequestComment[]): DismissalEntry[] {
  const results: DismissalEntry[] = []
  for (const c of comments) {
    const clean = stripFencedCodeBlocks(c.body.normalize('NFC'))
    for (const rawLine of clean.split('\n')) {
      if (/^(?:\t| {4})/.test(rawLine)) continue
      const match = rawLine
        .trim()
        .match(
          /^Écartement\s*:\s*([A-Z]+\d+)\s*\|\s*SHA\s*:\s*([0-9a-f]{40})\s*\|\s*Raison\s*:\s*(.+?)\s*$/i
        )
      if (match && match[3].trim().length > 0) {
        results.push({
          findingId: match[1].toUpperCase(),
          sha: match[2].toLowerCase(),
          reason: match[3].trim(),
        })
      }
    }
  }
  return results
}

export function extractDismissalAgreements(comments: PullRequestComment[]): DismissalAgreement[] {
  const results: DismissalAgreement[] = []
  for (const c of comments) {
    const clean = stripFencedCodeBlocks(c.body.normalize('NFC'))
    for (const rawLine of clean.split('\n')) {
      if (/^(?:\t| {4})/.test(rawLine)) continue
      const match = rawLine
        .trim()
        .match(
          /^Accord écartement\s*:\s*([A-Z]+\d+)\s*\|\s*SHA\s*:\s*([0-9a-f]{40})\s*\|\s*Relecteur\s*:\s*(.+?)\s*$/i
        )
      if (match) {
        const provider = normalizeProvider(match[3])
        if (provider) {
          results.push({
            findingId: match[1].toUpperCase(),
            sha: match[2].toLowerCase(),
            reviewerProvider: provider,
          })
        }
      }
    }
  }
  return results
}

export interface GateResult {
  gate: number
  name: string
  ok: boolean
  message: string
}

export interface GatesEvaluation {
  ok: boolean
  isFollowUpPr: boolean
  isGateChangePr: boolean
  gates: GateResult[]
}

const GATE_FILE_PATTERNS = [
  /^scripts\/gates\.ts$/,
  /^scripts\/check_criteria\.ts$/,
  /^\.github\/workflows\/.+/,
  /^tests\/secrecy\/neutraliz.*$/,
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

function packageJsonScriptsChanged(file: PullRequestFile): boolean {
  if (file.baseContent !== undefined && file.headContent !== undefined) {
    try {
      const basePkg = JSON.parse(file.baseContent) as { scripts?: Record<string, string> }
      const headPkg = JSON.parse(file.headContent) as { scripts?: Record<string, string> }
      return JSON.stringify(basePkg.scripts ?? {}) !== JSON.stringify(headPkg.scripts ?? {})
    } catch {
      return true
    }
  }
  if (!file.patch) return true
  return /"scripts"\s*:|"(?:lint|typecheck|test|check|check:criteria|gates)"\s*:/.test(file.patch)
}

function extractAdonisTestsSection(source: string): string | null {
  const match = source.match(/\btests\s*:\s*\{/)
  if (!match || match.index === undefined) return null
  let depth = 0
  let started = false
  for (let i = match.index; i < source.length; i++) {
    const ch = source[i]
    if (ch === '{') {
      depth++
      started = true
    } else if (ch === '}') {
      depth--
      if (started && depth === 0) {
        return source.slice(match.index, i + 1)
      }
    }
  }
  return source.slice(match.index)
}

function adonisRcTestsChanged(file: PullRequestFile): boolean {
  if (file.baseContent !== undefined && file.headContent !== undefined) {
    return (
      extractAdonisTestsSection(file.baseContent) !== extractAdonisTestsSection(file.headContent)
    )
  }
  if (!file.patch) return true
  return /\btests\s*:|\bsuites\s*:|\btests\//.test(file.patch)
}

export function isGateFile(filename: string, file?: PullRequestFile): boolean {
  if (GATE_FILE_PATTERNS.some((pattern) => pattern.test(filename))) {
    return true
  }
  if (filename === 'package.json') {
    return file ? packageJsonScriptsChanged(file) : true
  }
  if (filename === 'adonisrc.ts') {
    return file ? adonisRcTestsChanged(file) : true
  }
  return false
}

export function isScreenFile(filename: string): boolean {
  return SCREEN_FILE_PATTERNS.some((pattern) => pattern.test(filename))
}

export function isLintOrTsConfigFile(filename: string): boolean {
  return LINT_OR_TS_CONFIG_PATTERNS.some((pattern) => pattern.test(filename))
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

function arraysEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, idx) => v === b[idx])
}

function compareLotsForFollowUp(baseLots: RoadmapLot[], headLots: RoadmapLot[]): boolean {
  if (baseLots.length !== headLots.length) return false

  const baseById = new Map(baseLots.map((lot) => [lot.id, lot]))
  for (const headLot of headLots) {
    const baseLot = baseById.get(headLot.id)
    if (!baseLot) return false
    if (baseLot.content !== headLot.content) return false
    if (baseLot.level !== headLot.level) return false
    if (!arraysEqual(baseLot.dependsOn, headLot.dependsOn)) return false
    if (!arraysEqual(baseLot.criteria, headLot.criteria)) return false
    // A follow-up PR may only mark a lot "en attente", never "fait" or alter a "fait" lot
    if (headLot.status === 'fait' && baseLot.status !== 'fait') return false
    if (baseLot.status === 'fait' && headLot.status !== 'fait') return false
    if (baseLot.status === 'en attente' && headLot.status === 'à faire') return false
  }

  return true
}

function findTransitionedToDoneLots(baseLots: RoadmapLot[], headLots: RoadmapLot[]): RoadmapLot[] {
  const baseById = new Map(baseLots.map((lot) => [lot.id, lot]))
  return headLots.filter((headLot) => {
    const baseLot = baseById.get(headLot.id)
    return headLot.status === 'fait' && baseLot?.status !== 'fait'
  })
}

function findRoadmapIntegrityErrors(baseLots: RoadmapLot[], headLots: RoadmapLot[]): string[] {
  const errors: string[] = []
  const baseById = new Map(baseLots.map((lot) => [lot.id, lot]))
  const headById = new Map(headLots.map((lot) => [lot.id, lot]))

  for (const baseLot of baseLots) {
    const headLot = headById.get(baseLot.id)
    if (!headLot) {
      errors.push(`lot ${baseLot.id} retiré de docs/roadmap.md`)
      continue
    }
    if (baseLot.level !== headLot.level) {
      errors.push(`niveau du lot ${baseLot.id} modifié (${baseLot.level} -> ${headLot.level})`)
    }
    if (!arraysEqual(baseLot.dependsOn, headLot.dependsOn)) {
      errors.push(`dépendances du lot ${baseLot.id} modifiées dans docs/roadmap.md`)
    }
    if (!arraysEqual(baseLot.criteria, headLot.criteria)) {
      errors.push(`critères du lot ${baseLot.id} modifiés dans docs/roadmap.md`)
    }
    if (baseLot.status === 'fait' && headLot.status !== 'fait') {
      errors.push(`lot ${baseLot.id} repassé de "fait" à "${headLot.status}"`)
    }
    if (baseLot.status !== 'fait' && headLot.status === 'fait') {
      for (const depId of baseLot.dependsOn) {
        const depHead = headById.get(depId)
        if (!depHead || depHead.status !== 'fait') {
          errors.push(`dépendance ${depId} non faite pour le lot ${baseLot.id}`)
        }
      }
    }
  }

  for (const headLot of headLots) {
    if (!baseById.has(headLot.id)) {
      errors.push(`nouveau lot ${headLot.id} ajouté sans PR dédiée`)
    }
  }

  return errors
}

function findRemovedCriteriaInRoadmap(baseLots: RoadmapLot[], headLots: RoadmapLot[]): string[] {
  const headCriteria = new Set<string>()
  for (const lot of headLots) {
    for (const id of lot.criteria) {
      headCriteria.add(id)
    }
  }

  const removed: string[] = []
  for (const lot of baseLots) {
    for (const id of lot.criteria) {
      if (!headCriteria.has(id)) {
        removed.push(id)
      }
    }
  }
  return removed
}

function highestLevel(levels: LotLevel[]): LotLevel {
  if (levels.includes('sensible')) return 'sensible'
  if (levels.includes('surveillé')) return 'surveillé'
  return 'ordinaire'
}

function getLatestCheckRunByName(checkRuns: CheckRun[]): Map<string, CheckRun> {
  const map = new Map<string, CheckRun>()
  for (const run of checkRuns) {
    if (run.workflowPath !== undefined && run.workflowPath !== '.github/workflows/ci.yml') {
      continue
    }
    if (run.appSlug !== undefined && run.appSlug !== 'github-actions') {
      continue
    }
    const existing = map.get(run.name)
    if (!existing || run.id > existing.id) {
      map.set(run.name, run)
    }
  }
  return map
}

function evaluateCiJobs(checkRuns: CheckRun[]): { ok: boolean; failures: string[] } {
  const latest = getLatestCheckRunByName(checkRuns)
  const failures: string[] = []

  for (const job of EXPECTED_CI_JOBS) {
    const run = latest.get(job)
    if (!run) {
      failures.push(`${job} manquant`)
      continue
    }
    if (run.status !== 'completed') {
      failures.push(`${job} non terminé (${run.status})`)
      continue
    }
    if (run.conclusion !== 'success') {
      failures.push(`${job} en échec (${run.conclusion ?? 'inconnu'})`)
    }
  }

  return { ok: failures.length === 0, failures }
}

function testSuiteOf(filename: string): string | null {
  const match = filename.match(/^tests\/([^/]+)\/.+\.spec\.(?:ts|js)$/)
  return match ? match[1] : null
}

function detectWeakenings(
  files: PullRequestFile[],
  baseLots: RoadmapLot[],
  headLots: RoadmapLot[],
  l01DoneOnBase: boolean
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

  for (const file of files) {
    const isTestFile = /^tests\/.+\.(?:ts|js)$/.test(file.filename)
    const isCriteriaDoc =
      file.filename === 'docs/secrecy.md' ||
      file.filename === 'docs/deployment.md' ||
      /^docs\/features\/.+\.md$/.test(file.filename)
    const isCodeFile = /\.(?:ts|js|vue|mts|cts)$/.test(file.filename)
    const isGeneratedAdonis = file.filename.startsWith('.adonisjs/')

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

    if (isTestFile && file.status === 'removed') {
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

    if (file.patch === undefined) {
      if (isTestFile || isCriteriaDoc || isCodeFile) {
        findings.push({
          message: `diff indisponible (échec fermé) pour ${file.filename}`,
          file: file.filename,
        })
      }
      continue
    }

    const patchLines = file.patch.replace(/\r\n/g, '\n').split('\n')
    const removedLines = patchLines
      .filter((line) => line.startsWith('-') && !line.startsWith('---'))
      .map((line) => line.slice(1))
    const addedLines = patchLines
      .filter((line) => line.startsWith('+') && !line.startsWith('+++'))
      .map((line) => line.slice(1))

    if (isTestFile) {
      const addedTestTitles = new Set<string>()
      for (const line of addedLines) {
        const match = line.match(/^\s*(?:test|it|describe)\s*(?:\.\w+)?\s*\(\s*(['"`])(.+?)\1/)
        if (match) addedTestTitles.add(match[2])
      }

      for (const line of removedLines) {
        const match = line.match(/^\s*(?:test|it|describe)\s*(?:\.\w+)?\s*\(\s*(['"`])(.+?)\1/)
        if (match && !addedTestTitles.has(match[2])) {
          findings.push({
            message: `test supprimé dans ${file.filename} : "${match[2]}"`,
            file: file.filename,
          })
        }
      }

      for (const line of addedLines) {
        if (
          /\b(?:test|it|describe)\.(?:skip|todo|only|fails)\b/.test(line) ||
          /\.(?:skip|todo|only|pin|fails)\s*\(/.test(line)
        ) {
          findings.push({
            message: `test ignoré, isolé ou marqué fails ajouté dans ${file.filename}`,
            file: file.filename,
          })
        }
      }
    }

    if (isCriteriaDoc) {
      const addedCriterionLines = new Set<string>()
      for (const line of addedLines) {
        if (/^\s*-\s+\*\*([A-Z]+-\d+)\*\*/.test(line)) {
          addedCriterionLines.add(line.trim())
        }
      }

      for (const line of removedLines) {
        const match = line.match(/^\s*-\s+\*\*([A-Z]+-\d+)\*\*/)
        if (match && !addedCriterionLines.has(line.trim())) {
          findings.push({
            message: `critère ${match[1]} retiré ou réécrit dans ${file.filename}`,
            file: file.filename,
            criterion: match[1],
          })
        }
      }
    }

    if (isCodeFile && !isGeneratedAdonis) {
      for (const line of addedLines) {
        if (
          /\/\/\s*eslint-disable\b|\/\*\s*eslint\b/.test(line) ||
          /\/\/\s*@ts-(?:ignore|expect-error|nocheck)\b|\/\*\s*@ts-(?:ignore|expect-error|nocheck)\b/.test(
            line
          )
        ) {
          findings.push({
            message: `règle lint/TypeScript désactivée dans ${file.filename}`,
            file: file.filename,
          })
        }
      }
    }
  }

  return findings
}

export function evaluateGates(data: PullRequestData): GatesEvaluation {
  const baseLots = parseRoadmap(data.baseRoadmapMarkdown)
  const headLots = parseRoadmap(data.headRoadmapMarkdown)
  const baseById = new Map(baseLots.map((lot) => [lot.id, lot]))
  const l01DoneOnBase = baseLots.some((lot) => lot.id === 'L01' && lot.status === 'fait')
  const l02DoneOnBase = baseLots.some((lot) => lot.id === 'L02' && lot.status === 'fait')
  const l02DoneAtHead = headLots.some((lot) => lot.id === 'L02' && lot.status === 'fait')

  const isFork =
    data.headRepoFork ||
    data.headRepoFullName === null ||
    data.headRepoFullName.toLowerCase() !== data.baseRepoFullName.toLowerCase()

  const isFollowUpPr =
    data.files.length === 1 &&
    data.files[0].filename === 'docs/roadmap.md' &&
    compareLotsForFollowUp(baseLots, headLots)

  const touchesGateFiles = data.files.some((f) => isGateFile(f.filename, f))
  const isGateChangePr = l02DoneOnBase && touchesGateFiles

  const ciEval = evaluateCiJobs(data.checkRuns)

  // Gate 1: CI green & branch up to date & no fork
  const gate1Errors: string[] = []
  if (isFork) {
    gate1Errors.push('PR issue d’un fork refusée')
  }
  if (data.baseRef !== data.defaultBranch) {
    gate1Errors.push(`branche cible "${data.baseRef}" au lieu de "${data.defaultBranch}"`)
  }
  if (data.behindBy > 0) {
    gate1Errors.push(`branche en retard de ${data.behindBy} commit(s) sur ${data.defaultBranch}`)
  }
  if (!ciEval.ok) {
    gate1Errors.push(`CI : ${ciEval.failures.join(', ')}`)
  }

  const gate1: GateResult = {
    gate: 1,
    name: 'CI verte',
    ok: gate1Errors.length === 0,
    message:
      gate1Errors.length === 0
        ? `tous les jobs attendus verts sur ${data.headSha.slice(0, 7)}, branche à jour`
        : gate1Errors.join(' ; '),
  }

  if (isFollowUpPr) {
    const skipMsg = 'PR de suivi : seule la porte 1 s’applique'
    const gates: GateResult[] = [
      gate1,
      { gate: 2, name: 'Critères', ok: true, message: skipMsg },
      { gate: 3, name: 'Suite anti-spoil', ok: true, message: skipMsg },
      { gate: 4, name: 'Relecture', ok: true, message: skipMsg },
      { gate: 5, name: 'Rien d’affaibli', ok: true, message: skipMsg },
    ]
    return { ok: gate1.ok, isFollowUpPr: true, isGateChangePr: false, gates }
  }

  // Gate 2: Criteria
  const latestChecks = getLatestCheckRunByName(data.checkRuns)
  const criteriaJob = latestChecks.get('criteria')
  const criteriaJobOk = criteriaJob?.status === 'completed' && criteriaJob.conclusion === 'success'
  const removedRoadmapCriteria = findRemovedCriteriaInRoadmap(baseLots, headLots)
  const roadmapIntegrityErrors = findRoadmapIntegrityErrors(baseLots, headLots)
  const gate2Errors: string[] = []
  if (!criteriaJobOk) {
    gate2Errors.push('job CI criteria non vert sur ce SHA')
  }
  if (removedRoadmapCriteria.length > 0) {
    gate2Errors.push(
      `critères retirés de la feuille de route : ${removedRoadmapCriteria.join(', ')}`
    )
  }
  for (const err of roadmapIntegrityErrors) {
    if (!err.includes('critères du lot') || removedRoadmapCriteria.length === 0) {
      gate2Errors.push(err)
    }
  }
  const gate2: GateResult = {
    gate: 2,
    name: 'Critères',
    ok: gate2Errors.length === 0,
    message:
      gate2Errors.length === 0
        ? 'job criteria vert sur ce SHA et feuille de route intègre'
        : gate2Errors.join(' ; '),
  }

  // Gate 3: Anti-spoil suite
  const testJob = latestChecks.get('test')
  const testJobOk = testJob?.status === 'completed' && testJob.conclusion === 'success'
  let gate3: GateResult
  if (!l02DoneAtHead && !data.hasSecrecyRoutesAtHead) {
    gate3 = {
      gate: 3,
      name: 'Suite anti-spoil',
      ok: true,
      message: 'suite et registre introduits en L02 (L02 encore à faire)',
    }
  } else {
    const gate3Errors: string[] = []
    if (!data.hasSecrecyRoutesAtHead || !data.secrecyRoutesNonEmptyAtHead) {
      gate3Errors.push('tests/secrecy/routes.ts absent ou vide sur ce SHA')
    }
    if (!testJobOk) {
      gate3Errors.push('job CI test (suite anti-spoil) non vert sur ce SHA')
    }
    gate3 = {
      gate: 3,
      name: 'Suite anti-spoil',
      ok: gate3Errors.length === 0,
      message:
        gate3Errors.length === 0
          ? 'registre présent et suite anti-spoil verte sur ce SHA'
          : gate3Errors.join(' ; '),
    }
  }

  // Gate 4: Reviews
  const gate4Errors: string[] = []
  const transitionedLots = findTransitionedToDoneLots(baseLots, headLots)

  if (isGateChangePr) {
    const disallowedMix = data.files.filter(
      (f) =>
        !isGateFile(f.filename, f) &&
        !/^tests\/unit\/scripts\/.+/.test(f.filename) &&
        !/^docs\/.+/.test(f.filename)
    )
    if (disallowedMix.length > 0 || transitionedLots.length > 0) {
      gate4Errors.push(
        'un changement des portes après L02 exige une PR séparée (fichiers hors portes ou lot passé à fait)'
      )
    }
  }

  let effectiveLevel: LotLevel
  if (isGateChangePr) {
    effectiveLevel = 'sensible'
  } else if (transitionedLots.length > 0) {
    const baseLevels = transitionedLots.map((l) => baseById.get(l.id)?.level ?? 'sensible')
    effectiveLevel = highestLevel(baseLevels)
  } else {
    effectiveLevel = 'sensible'
  }

  const requiredControls = new Set<ReviewKind>(['relecture'])
  if (effectiveLevel === 'surveillé' || effectiveLevel === 'sensible') {
    requiredControls.add('attaque')
  }
  if (data.files.some((f) => isScreenFile(f.filename))) {
    requiredControls.add('visuel')
  }

  // Filter strictly to repository owner comments
  const ownerComments = data.comments.filter(
    (c) => c.authorLogin.toLowerCase() === data.repoOwner.toLowerCase()
  )

  for (const comment of ownerComments) {
    if (looksLikeMalformedReview(comment)) {
      gate4Errors.push(
        `commentaire du propriétaire #${comment.id} mal formé (ressemble à un avis mais en-tête invalide)`
      )
    }
  }

  const parsedOwnerReviews = ownerComments
    .map(parseReviewComment)
    .filter((r): r is ParsedReview => r !== null)
    .filter((r) => r.sha === data.headSha.toLowerCase())
    .sort((a, b) => {
      const timeDiff = Date.parse(a.createdAt) - Date.parse(b.createdAt)
      return timeDiff !== 0 ? timeDiff : a.commentId - b.commentId
    })

  // Consistency of "Auteur du lot" across all reviews on headSha
  const lotAuthors = new Set(parsedOwnerReviews.map((r) => r.lotAuthorProvider))
  if (lotAuthors.size > 1) {
    gate4Errors.push(
      `« Auteur du lot » incohérent entre les avis sur ce SHA (${[...lotAuthors].join(', ')})`
    )
  }

  const dismissals = extractDismissals(ownerComments).filter(
    (d) => d.sha === data.headSha.toLowerCase()
  )
  const agreements = extractDismissalAgreements(ownerComments).filter(
    (a) => a.sha === data.headSha.toLowerCase()
  )

  const isBlockingReviewResolved = (review: ParsedReview): boolean => {
    if (review.bloquants === 0) return true
    if (review.blockingIds.length < review.bloquants) return false
    const requiredIds = review.blockingIds.slice(0, review.bloquants)
    return requiredIds.every((id) => {
      const hasDismissal = dismissals.some((d) => d.findingId === id)
      const hasSecondAgreement = agreements.some(
        (a) =>
          a.findingId === id &&
          a.reviewerProvider.toLowerCase() !== review.reviewAuthorProvider.toLowerCase()
      )
      return hasDismissal && hasSecondAgreement
    })
  }

  const latestByKind = new Map<ReviewKind, ParsedReview>()
  const unresolvedBlockers: ParsedReview[] = []

  for (const review of parsedOwnerReviews) {
    latestByKind.set(review.kind, review)
    if (review.bloquants > 0 && !isBlockingReviewResolved(review)) {
      unresolvedBlockers.push(review)
    }
  }

  for (const control of requiredControls) {
    const latest = latestByKind.get(control)
    if (!latest) {
      gate4Errors.push(`avis "${control}" manquant sur le SHA ${data.headSha.slice(0, 7)}`)
      continue
    }

    if (
      control === 'relecture' &&
      latest.lotAuthorProvider.toLowerCase() === latest.reviewAuthorProvider.toLowerCase()
    ) {
      gate4Errors.push(
        `fournisseur identique entre auteur du lot et relecteur (${latest.reviewAuthorProvider})`
      )
    }
  }

  // Never ignore any unresolved blocking review on headSha (including visuel even if no screen file changed)
  for (const blocker of unresolvedBlockers) {
    gate4Errors.push(
      `avis "${blocker.kind}" (#${blocker.commentId}) sur ce SHA comporte ${blocker.bloquants} bloquant(s) non résolu(s)`
    )
  }

  const gate4: GateResult = {
    gate: 4,
    name: 'Relecture',
    ok: gate4Errors.length === 0,
    message:
      gate4Errors.length === 0
        ? `avis valides (${[...requiredControls].join(', ')}) avec 0 bloquant sur ${data.headSha.slice(0, 7)}`
        : gate4Errors.join(' ; '),
  }

  // Gate 5: Nothing weakened
  const weakenings = detectWeakenings(data.files, baseLots, headLots, l01DoneOnBase)
  const declaredRelaxations =
    data.authorLogin.toLowerCase() === data.repoOwner.toLowerCase()
      ? extractDeclaredRelaxations(data.body)
      : []
  const latestRelecture = latestByKind.get('relecture')
  const acceptedRelaxations = latestRelecture?.acceptedRelaxations ?? []
  const acceptedSet = new Set(acceptedRelaxations)

  const gate5Errors: string[] = []
  for (const declared of declaredRelaxations) {
    if (!acceptedSet.has(declared)) {
      gate5Errors.push(`assouplissement non accepté à l’identique dans l’avis : "${declared}"`)
    }
  }

  const remainingRelaxations = declaredRelaxations.filter((d) => acceptedSet.has(d))
  let coveredCount = 0

  for (const finding of weakenings) {
    const matchIdx = remainingRelaxations.findIndex((relax) => {
      if (finding.file) {
        if (relax.includes(finding.file) || relax.includes(basename(finding.file))) {
          return true
        }
      }
      if (finding.criterion) {
        if (new RegExp(`\\b${finding.criterion}\\b`).test(relax)) {
          return true
        }
      }
      return false
    })

    if (matchIdx !== -1) {
      remainingRelaxations.splice(matchIdx, 1)
      coveredCount++
    } else {
      gate5Errors.push(finding.message)
    }
  }

  const gate5: GateResult = {
    gate: 5,
    name: 'Rien d’affaibli',
    ok: gate5Errors.length === 0,
    message:
      gate5Errors.length === 0
        ? coveredCount > 0
          ? `affaiblissement couvert par ${coveredCount} assouplissement(s) accepté(s)`
          : 'aucun test, critère ou règle de lint affaibli'
        : gate5Errors.join(' ; '),
  }

  const gates = [gate1, gate2, gate3, gate4, gate5]
  return {
    ok: gates.every((g) => g.ok),
    isFollowUpPr: false,
    isGateChangePr,
    gates,
  }
}

const GH_MAX_BUFFER = 50 * 1024 * 1024

function ghApiJson<T>(endpoint: string): T {
  const stdout = execFileSync('gh', ['api', endpoint], {
    encoding: 'utf8',
    maxBuffer: GH_MAX_BUFFER,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  return JSON.parse(stdout) as T
}

function ghApiPaginated<T>(endpoint: string): T[] {
  const sep = endpoint.includes('?') ? '&' : '?'
  const stdout = execFileSync('gh', ['api', '--paginate', `${endpoint}${sep}per_page=100`], {
    encoding: 'utf8',
    maxBuffer: GH_MAX_BUFFER,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const trimmed = stdout.trim()
  if (!trimmed) return []
  const normalized = `[${trimmed.replace(/\]\s*\[/g, ',')}]`
  const pages = JSON.parse(normalized) as T[][]
  return pages.flat()
}

function gitShow(ref: string, path: string): string | null {
  try {
    return execFileSync('git', ['show', `${ref}:${path}`], {
      encoding: 'utf8',
      maxBuffer: GH_MAX_BUFFER,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch {
    return null
  }
}

function gitDiffFile(baseSha: string, headSha: string, file: PullRequestFile): string | undefined {
  try {
    const paths = file.previousFilename ? [file.previousFilename, file.filename] : [file.filename]
    const out = execFileSync(
      'git',
      ['diff', '-M', '--unified=3', baseSha, headSha, '--', ...paths],
      {
        encoding: 'utf8',
        maxBuffer: GH_MAX_BUFFER,
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    )
    return out
  } catch {
    return file.patch
  }
}

function verifyRunningOriginMainGates(defaultBranch: string): void {
  execFileSync('git', ['fetch', 'origin', defaultBranch], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  const originRef = `origin/${defaultBranch}`
  const originGates = gitShow(originRef, 'scripts/gates.ts')
  if (originGates === null) {
    console.log(
      `[amorçage L01] ${originRef} ne contient pas encore scripts/gates.ts : exécution avec la version locale de la PR.`
    )
    return
  }

  const originCriteria = gitShow(originRef, 'scripts/check_criteria.ts')
  const localGates = readFileSync(resolve(process.cwd(), 'scripts/gates.ts'), 'utf8')
  const localCriteria = readFileSync(resolve(process.cwd(), 'scripts/check_criteria.ts'), 'utf8')

  if (originGates !== localGates || (originCriteria !== null && originCriteria !== localCriteria)) {
    throw new Error(
      `le code des portes exécuté ne correspond pas à ${originRef}. Lancez pnpm gates depuis un checkout à jour de ${originRef}.`
    )
  }
}

function fetchCiWorkflowJobs(owner: string, repo: string, headSha: string): CheckRun[] {
  const runsResp = ghApiJson<{
    workflow_runs: Array<{
      id: number
      path: string
      status: string
      conclusion: string | null
    }>
  }>(`repos/${owner}/${repo}/actions/runs?head_sha=${headSha}&per_page=100`)

  const ciRuns = (runsResp.workflow_runs ?? [])
    .filter((r) => r.path === '.github/workflows/ci.yml')
    .sort((a, b) => b.id - a.id)

  if (ciRuns.length === 0) return []

  const latestCiRun = ciRuns[0]
  const jobsResp = ghApiJson<{
    jobs: Array<{
      id: number
      name: string
      status: string
      conclusion: string | null
    }>
  }>(`repos/${owner}/${repo}/actions/runs/${latestCiRun.id}/jobs?per_page=100`)

  return (jobsResp.jobs ?? []).map((j) => ({
    id: j.id,
    name: j.name,
    status: j.status,
    conclusion: j.conclusion,
    workflowPath: '.github/workflows/ci.yml',
    appSlug: 'github-actions',
  }))
}

function fetchPullRequestData(prNumber: number): PullRequestData {
  const repoInfo = ghApiJson<{
    full_name: string
    default_branch: string
    owner: { login: string }
    name: string
  }>('repos/{owner}/{repo}')

  const owner = repoInfo.owner.login
  const repo = repoInfo.name

  const pr = ghApiJson<{
    number: number
    body: string | null
    user: { login: string }
    base: { ref: string; sha: string; repo: { full_name: string } }
    head: { sha: string; repo: { full_name: string; fork: boolean } | null }
  }>(`repos/${owner}/${repo}/pulls/${prNumber}`)

  const defaultBranchInfo = ghApiJson<{ commit: { sha: string } }>(
    `repos/${owner}/${repo}/branches/${encodeURIComponent(repoInfo.default_branch)}`
  )

  const compare = ghApiJson<{ behind_by: number }>(
    `repos/${owner}/${repo}/compare/${defaultBranchInfo.commit.sha}...${pr.head.sha}`
  )

  const checkRuns = fetchCiWorkflowJobs(owner, repo, pr.head.sha)

  const rawFiles = ghApiPaginated<{
    filename: string
    status: string
    patch?: string
    previous_filename?: string
  }>(`repos/${owner}/${repo}/pulls/${prNumber}/files`)

  const rawIssueComments = ghApiPaginated<{
    id: number
    user: { login: string } | null
    body: string | null
    created_at: string
  }>(`repos/${owner}/${repo}/issues/${prNumber}/comments`)

  const rawReviews = ghApiPaginated<{
    id: number
    user: { login: string } | null
    body: string | null
    submitted_at: string | null
  }>(`repos/${owner}/${repo}/pulls/${prNumber}/reviews`)

  const comments: PullRequestComment[] = [
    ...rawIssueComments.map((c) => ({
      id: c.id,
      authorLogin: c.user?.login ?? '',
      body: c.body ?? '',
      createdAt: c.created_at,
    })),
    ...rawReviews
      .filter((r) => (r.body ?? '').trim().length > 0)
      .map((r) => ({
        id: r.id,
        authorLogin: r.user?.login ?? '',
        body: r.body ?? '',
        createdAt: r.submitted_at ?? '',
      })),
  ]

  // Fetch base and head SHAs into local git so large files/patches and roadmap are read reliably
  execFileSync('git', ['fetch', 'origin', pr.base.sha, pr.head.sha], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  const baseRoadmapMarkdown = gitShow(pr.base.sha, 'docs/roadmap.md')
  const headRoadmapMarkdown = gitShow(pr.head.sha, 'docs/roadmap.md')

  if (baseRoadmapMarkdown === null || headRoadmapMarkdown === null) {
    throw new Error('Unable to read docs/roadmap.md from local git for base or head SHA')
  }

  const secrecyRoutesContent = gitShow(pr.head.sha, 'tests/secrecy/routes.ts')

  const files: PullRequestFile[] = rawFiles.map((f) => {
    const file: PullRequestFile = {
      filename: f.filename,
      status: f.status,
      patch: f.patch,
      previousFilename: f.previous_filename,
    }
    if (file.patch === undefined) {
      file.patch = gitDiffFile(pr.base.sha, pr.head.sha, file)
    }
    if (f.filename === 'package.json' || f.filename === 'adonisrc.ts') {
      file.baseContent = gitShow(pr.base.sha, f.filename) ?? undefined
      file.headContent = gitShow(pr.head.sha, f.filename) ?? undefined
    }
    return file
  })

  // R6: Re-verify head, base, and default branch SHAs before concluding
  const prAfter = ghApiJson<{
    base: { sha: string }
    head: { sha: string }
  }>(`repos/${owner}/${repo}/pulls/${prNumber}`)
  const defaultBranchAfter = ghApiJson<{ commit: { sha: string } }>(
    `repos/${owner}/${repo}/branches/${encodeURIComponent(repoInfo.default_branch)}`
  )

  if (
    prAfter.head.sha !== pr.head.sha ||
    prAfter.base.sha !== pr.base.sha ||
    defaultBranchAfter.commit.sha !== defaultBranchInfo.commit.sha
  ) {
    throw new Error('PR head/base or default branch changed during evaluation; retry.')
  }

  return {
    number: pr.number,
    repoOwner: owner,
    repoFullName: repoInfo.full_name,
    defaultBranch: repoInfo.default_branch,
    baseRef: pr.base.ref,
    baseSha: pr.base.sha,
    baseRepoFullName: pr.base.repo.full_name,
    headSha: pr.head.sha,
    headRepoFullName: pr.head.repo?.full_name ?? null,
    headRepoFork: pr.head.repo?.fork ?? true,
    authorLogin: pr.user.login,
    body: pr.body ?? '',
    behindBy: compare.behind_by,
    checkRuns,
    files,
    comments,
    baseRoadmapMarkdown,
    headRoadmapMarkdown,
    hasSecrecyRoutesAtHead: secrecyRoutesContent !== null,
    secrecyRoutesNonEmptyAtHead: (secrecyRoutesContent ?? '').trim().length > 0,
  }
}

function parsePrArg(argv: string[]): number {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--pr' && argv[i + 1]) {
      const num = Number(argv[i + 1])
      if (Number.isInteger(num) && num > 0) return num
    }
    const eqMatch = arg.match(/^--pr=(\d+)$/)
    if (eqMatch) {
      const num = Number(eqMatch[1])
      if (Number.isInteger(num) && num > 0) return num
    }
  }
  throw new Error('Usage: pnpm gates --pr <number>')
}

function main() {
  try {
    const prNumber = parsePrArg(process.argv.slice(2))
    const repoInfo = ghApiJson<{ default_branch: string }>('repos/{owner}/{repo}')
    verifyRunningOriginMainGates(repoInfo.default_branch)

    const data = fetchPullRequestData(prNumber)
    const evaluation = evaluateGates(data)

    for (const gate of evaluation.gates) {
      const status = gate.ok ? 'OK' : 'ECHEC'
      console.log(`Porte ${gate.gate} (${gate.name}) : ${status} — ${gate.message}`)
    }

    if (!evaluation.ok) {
      process.exit(1)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`Portes en échec (erreur d'outil) : ${message}`)
    process.exit(1)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main()
}
