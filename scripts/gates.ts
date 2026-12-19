import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseRoadmap, type LotLevel, type RoadmapLot } from './check_criteria.ts'

export const EXPECTED_CI_JOBS = ['lint', 'test', 'browser', 'criteria', 'docker'] as const

export type ReviewKind = 'relecture' | 'attaque' | 'visuel'

export interface CheckRun {
  id: number
  name: string
  status: string
  conclusion: string | null
}

export interface PullRequestFile {
  filename: string
  status: string
  patch?: string
  previousFilename?: string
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
  lotAuthorProvider: string
  reviewAuthorProvider: string
  bloquants: number
  aCorriger: number
  suggestions: number
  acceptedRelaxations: string[]
  createdAt: string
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
]

const SCREEN_FILE_PATTERNS = [
  /^inertia\/pages\/.+/,
  /^inertia\/layouts\/.+/,
  /^inertia\/components\/.+/,
  /^inertia\/css\/.+/,
]

const LINT_OR_TS_CONFIG_PATTERNS = [
  /^eslint\.config\..+$/,
  /^\.eslintrc(?:\..+)?$/,
  /^tsconfig(?:\..+)?\.json$/,
  /^inertia\/tsconfig\.json$/,
]

export function isGateFile(filename: string): boolean {
  return GATE_FILE_PATTERNS.some((pattern) => pattern.test(filename))
}

export function isScreenFile(filename: string): boolean {
  return SCREEN_FILE_PATTERNS.some((pattern) => pattern.test(filename))
}

export function isLintOrTsConfigFile(filename: string): boolean {
  return LINT_OR_TS_CONFIG_PATTERNS.some((pattern) => pattern.test(filename))
}

export function parseReviewComment(comment: PullRequestComment): ParsedReview | null {
  const lines = comment.body
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
  const firstNonEmptyIdx = lines.findIndex((l) => l.length > 0)
  if (firstNonEmptyIdx === -1) return null

  const headerLines = lines.slice(firstNonEmptyIdx, firstNonEmptyIdx + 6)
  const kindMatch = headerLines[0]?.match(/^Avis\s*:\s*(relecture|attaque|visuel)\s*$/i)
  if (!kindMatch) return null

  const shaMatch = headerLines[1]?.match(/^SHA\s*:\s*([0-9a-f]{40})\s*$/i)
  const providersMatch = headerLines[2]?.match(
    /^Auteur du lot\s*:\s*(.+?)\s{2,}Auteur de l['’]avis\s*:\s*(.+?)\s*$/i
  )
  const countsMatch = headerLines[3]?.match(
    /^Bloquants\s*:\s*(\d+)\s+À corriger\s*:\s*(\d+)\s+Suggestions\s*:\s*(\d+)\s*$/i
  )
  const relaxMatch = headerLines[4]?.match(/^Assouplissements acceptés\s*:\s*(.+?)\s*$/i)

  if (!shaMatch || !providersMatch || !countsMatch || !relaxMatch) {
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

  return {
    commentId: comment.id,
    kind: kindMatch[1].toLowerCase() as ReviewKind,
    sha: shaMatch[1].toLowerCase(),
    lotAuthorProvider: providersMatch[1].trim(),
    reviewAuthorProvider: providersMatch[2].trim(),
    bloquants: Number.parseInt(countsMatch[1], 10),
    aCorriger: Number.parseInt(countsMatch[2], 10),
    suggestions: Number.parseInt(countsMatch[3], 10),
    acceptedRelaxations,
    createdAt: comment.createdAt,
  }
}

export function extractDeclaredRelaxations(prBody: string): string[] {
  const relaxations: string[] = []
  for (const rawLine of prBody.replace(/\r\n/g, '\n').split('\n')) {
    const match = rawLine.trim().match(/^Assouplissement\s*:\s*(.+?)\s*$/i)
    if (match && match[1].trim().length > 0) {
      relaxations.push(match[1].trim())
    }
  }
  return relaxations
}

function compareLotsForFollowUp(baseLots: RoadmapLot[], headLots: RoadmapLot[]): boolean {
  if (baseLots.length !== headLots.length) return false

  const baseById = new Map(baseLots.map((lot) => [lot.id, lot]))
  for (const headLot of headLots) {
    const baseLot = baseById.get(headLot.id)
    if (!baseLot) return false
    if (baseLot.level !== headLot.level) return false
    if (baseLot.criteria.length !== headLot.criteria.length) return false
    for (let i = 0; i < baseLot.criteria.length; i++) {
      if (baseLot.criteria[i] !== headLot.criteria[i]) return false
    }
    // A follow-up PR may never transition a lot to "fait" or alter a "fait" lot's status
    if (headLot.status === 'fait' && baseLot.status !== 'fait') return false
    if (baseLot.status === 'fait' && headLot.status !== 'fait') return false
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

function detectWeakenings(
  files: PullRequestFile[],
  baseLots: RoadmapLot[],
  headLots: RoadmapLot[],
  l01DoneOnBase: boolean
): string[] {
  const findings: string[] = []

  const removedRoadmapCriteria = findRemovedCriteriaInRoadmap(baseLots, headLots)
  for (const id of removedRoadmapCriteria) {
    findings.push(`critère ${id} retiré de docs/roadmap.md`)
  }

  for (const file of files) {
    const isTestFile = /^tests\/.+\.(?:ts|js)$/.test(file.filename)
    const isCriteriaDoc =
      file.filename === 'docs/secrecy.md' ||
      file.filename === 'docs/deployment.md' ||
      /^docs\/features\/.+\.md$/.test(file.filename)
    const isCodeFile = /\.(?:ts|js|vue|mts|cts)$/.test(file.filename)

    if (isTestFile && file.status === 'removed') {
      findings.push(`fichier de test supprimé : ${file.filename}`)
      continue
    }

    if (isLintOrTsConfigFile(file.filename)) {
      if (!(file.status === 'added' && !l01DoneOnBase)) {
        findings.push(`configuration lint/TypeScript modifiée : ${file.filename}`)
      }
    }

    if (file.patch === undefined) {
      if (isTestFile || isCriteriaDoc || isCodeFile) {
        findings.push(`diff indisponible (échec fermé) pour ${file.filename}`)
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
      // Detect deleted tests (unless the same test title is re-added in the same file)
      const addedTestTitles = new Set<string>()
      for (const line of addedLines) {
        const match = line.match(/^\s*(?:test|it|describe)\s*(?:\.\w+)?\s*\(\s*(['"`])(.+?)\1/)
        if (match) addedTestTitles.add(match[2])
      }

      for (const line of removedLines) {
        const match = line.match(/^\s*(?:test|it|describe)\s*(?:\.\w+)?\s*\(\s*(['"`])(.+?)\1/)
        if (match && !addedTestTitles.has(match[2])) {
          findings.push(`test supprimé dans ${file.filename} : "${match[2]}"`)
        }
      }

      // Detect skip / todo / only / pin added in tests
      for (const line of addedLines) {
        if (
          /\b(?:test|it|describe)\.(?:skip|todo|only)\b/.test(line) ||
          /\.(?:skip|todo|only|pin)\s*\(/.test(line)
        ) {
          findings.push(`test ignoré ou isolé ajouté dans ${file.filename}`)
        }
      }
    }

    if (isCriteriaDoc) {
      const addedCriteria = new Set<string>()
      for (const line of addedLines) {
        const match = line.match(/^\s*-\s+\*\*([A-Z]+-\d+)\*\*/)
        if (match) addedCriteria.add(match[1])
      }

      for (const line of removedLines) {
        const match = line.match(/^\s*-\s+\*\*([A-Z]+-\d+)\*\*/)
        if (match && !addedCriteria.has(match[1])) {
          findings.push(`critère ${match[1]} retiré de ${file.filename}`)
        }
      }
    }

    if (isCodeFile) {
      for (const line of addedLines) {
        if (
          /\/\/\s*eslint-disable\b|\/\*\s*eslint-disable\b/.test(line) ||
          /\/\/\s*@ts-(?:ignore|expect-error|nocheck)\b|\/\*\s*@ts-(?:ignore|expect-error|nocheck)\b/.test(
            line
          )
        ) {
          findings.push(`règle lint/TypeScript désactivée dans ${file.filename}`)
        }
      }
    }
  }

  return findings
}

export function evaluateGates(data: PullRequestData): GatesEvaluation {
  const baseLots = parseRoadmap(data.baseRoadmapMarkdown)
  const headLots = parseRoadmap(data.headRoadmapMarkdown)
  const l01DoneOnBase = baseLots.some((lot) => lot.id === 'L01' && lot.status === 'fait')
  const l02DoneAtHead = headLots.some((lot) => lot.id === 'L02' && lot.status === 'fait')

  const isFork =
    data.headRepoFork ||
    data.headRepoFullName === null ||
    data.headRepoFullName.toLowerCase() !== data.baseRepoFullName.toLowerCase()

  const isFollowUpPr =
    data.files.length === 1 &&
    data.files[0].filename === 'docs/roadmap.md' &&
    compareLotsForFollowUp(baseLots, headLots)

  const touchesGateFiles = data.files.some((f) => isGateFile(f.filename))
  const isGateChangePr = l01DoneOnBase && touchesGateFiles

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
  const gate2Errors: string[] = []
  if (!criteriaJobOk) {
    gate2Errors.push('job CI criteria non vert sur ce SHA')
  }
  if (removedRoadmapCriteria.length > 0) {
    gate2Errors.push(
      `critères retirés de la feuille de route : ${removedRoadmapCriteria.join(', ')}`
    )
  }
  const gate2: GateResult = {
    gate: 2,
    name: 'Critères',
    ok: gate2Errors.length === 0,
    message:
      gate2Errors.length === 0
        ? 'job criteria vert sur ce SHA et aucun critère retiré'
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
        !isGateFile(f.filename) &&
        !/^tests\/unit\/scripts\/.+/.test(f.filename) &&
        !/^docs\/.+/.test(f.filename)
    )
    if (disallowedMix.length > 0 || transitionedLots.length > 0) {
      gate4Errors.push(
        'un changement des portes après L01 exige une PR séparée (fichiers hors portes ou lot passé à fait)'
      )
    }
  }

  let effectiveLevel: LotLevel
  if (isGateChangePr) {
    effectiveLevel = 'sensible'
  } else if (transitionedLots.length > 0) {
    effectiveLevel = highestLevel(transitionedLots.map((l) => l.level))
  } else {
    // Fail closed if no lot transitions to done and not a follow-up PR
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
  const parsedOwnerReviews = ownerComments
    .map(parseReviewComment)
    .filter((r): r is ParsedReview => r !== null)
    .filter((r) => r.sha === data.headSha.toLowerCase())
    .sort((a, b) => {
      const timeDiff = Date.parse(a.createdAt) - Date.parse(b.createdAt)
      return timeDiff !== 0 ? timeDiff : a.commentId - b.commentId
    })

  const latestByKind = new Map<ReviewKind, ParsedReview>()
  const blockersByKind = new Map<ReviewKind, ParsedReview[]>()

  for (const review of parsedOwnerReviews) {
    latestByKind.set(review.kind, review)
    if (review.bloquants > 0) {
      const list = blockersByKind.get(review.kind) ?? []
      list.push(review)
      blockersByKind.set(review.kind, list)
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

    const blockingReviews = blockersByKind.get(control) ?? []
    if (latest.bloquants > 0) {
      gate4Errors.push(`avis "${control}" comporte ${latest.bloquants} bloquant(s)`)
    } else if (blockingReviews.length > 0) {
      gate4Errors.push(
        `avis "${control}" antérieur sur ce même SHA comporte ${blockingReviews[0].bloquants} bloquant(s) non résolu(s) par un nouveau commit`
      )
    }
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

  const verifiedRelaxations = declaredRelaxations.filter((d) => acceptedSet.has(d))
  if (weakenings.length > 0 && verifiedRelaxations.length === 0) {
    gate5Errors.push(...weakenings)
  }

  const gate5: GateResult = {
    gate: 5,
    name: 'Rien d’affaibli',
    ok: gate5Errors.length === 0,
    message:
      gate5Errors.length === 0
        ? weakenings.length > 0
          ? `affaiblissement couvert par ${verifiedRelaxations.length} assouplissement(s) accepté(s)`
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

function ghApiJson<T>(endpoint: string): T {
  const stdout = execFileSync('gh', ['api', endpoint], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  return JSON.parse(stdout) as T
}

function ghApiPaginated<T>(endpoint: string): T[] {
  const sep = endpoint.includes('?') ? '&' : '?'
  const stdout = execFileSync('gh', ['api', '--paginate', `${endpoint}${sep}per_page=100`], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  // --paginate concatenates JSON arrays per page; parse safely
  const trimmed = stdout.trim()
  if (!trimmed) return []
  const normalized = `[${trimmed.replace(/\]\s*\[/g, ',')}]`
  const pages = JSON.parse(normalized) as T[][]
  return pages.flat()
}

function fetchFileContentAtRef(
  owner: string,
  repo: string,
  path: string,
  ref: string
): string | null {
  try {
    const res = ghApiJson<{ content?: string; encoding?: string }>(
      `repos/${owner}/${repo}/contents/${path}?ref=${encodeURIComponent(ref)}`
    )
    if (!res.content) return ''
    if (res.encoding === 'base64') {
      return Buffer.from(res.content, 'base64').toString('utf8')
    }
    return res.content
  } catch {
    return null
  }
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

  const checkRunsResponse = ghApiJson<{ check_runs: CheckRun[] }>(
    `repos/${owner}/${repo}/commits/${pr.head.sha}/check-runs?per_page=100`
  )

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

  const baseRoadmapMarkdown = fetchFileContentAtRef(owner, repo, 'docs/roadmap.md', pr.base.sha)
  const headRoadmapMarkdown = fetchFileContentAtRef(owner, repo, 'docs/roadmap.md', pr.head.sha)

  if (baseRoadmapMarkdown === null || headRoadmapMarkdown === null) {
    throw new Error('Unable to fetch docs/roadmap.md from GitHub API for base or head SHA')
  }

  const secrecyRoutesContent = fetchFileContentAtRef(
    owner,
    repo,
    'tests/secrecy/routes.ts',
    pr.head.sha
  )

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
    checkRuns: checkRunsResponse.check_runs ?? [],
    files: rawFiles.map((f) => ({
      filename: f.filename,
      status: f.status,
      patch: f.patch,
      previousFilename: f.previous_filename,
    })),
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
