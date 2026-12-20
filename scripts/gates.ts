import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseRoadmap, type LotLevel } from './check_criteria.ts'
import { fetchPullRequestData, ghApiJson, verifyOriginMainGateFiles } from './gates/git_github.ts'
import {
  evaluateReviewsForHead,
  extractDismissalAgreements,
  extractDismissals,
  looksLikeMalformedReview,
  parseReviewComment,
  protocolLines,
} from './gates/reviews.ts'
import {
  compareLotsForFollowUp,
  compareRoadmapChanges,
  findRemovedCriteriaInRoadmap,
  findRoadmapIntegrityErrors,
  findRoadmapStructureErrors,
  findTransitionedToDoneLots,
  highestLevel,
  isValidSplitRoadmap,
} from './gates/roadmap.ts'
import {
  EXPECTED_CI_JOBS,
  VALID_PROVIDERS,
  type CheckRun,
  type DismissalAgreement,
  type DismissalEntry,
  type GateResult,
  type GatesEvaluation,
  type ParsedReview,
  type ProviderName,
  type PullRequestComment,
  type PullRequestData,
  type PullRequestFile,
  type ReviewKind,
  type WeakeningFinding,
} from './gates/types.ts'
import {
  detectWeakenings,
  extractDeclaredRelaxations,
  extractDirectiveComments,
  isGateFile,
  isLintOrTsConfigFile,
  isScreenFile,
  matchRelaxationToFinding,
} from './gates/weakenings.ts'

export {
  EXPECTED_CI_JOBS,
  VALID_PROVIDERS,
  extractDeclaredRelaxations,
  extractDirectiveComments,
  extractDismissalAgreements,
  extractDismissals,
  isGateFile,
  isLintOrTsConfigFile,
  isScreenFile,
  looksLikeMalformedReview,
  parseReviewComment,
  verifyOriginMainGateFiles,
}
export type {
  CheckRun,
  DismissalAgreement,
  DismissalEntry,
  GateResult,
  GatesEvaluation,
  ParsedReview,
  ProviderName,
  PullRequestComment,
  PullRequestData,
  PullRequestFile,
  ReviewKind,
  WeakeningFinding,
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

  const touchesOnlyRoadmap = data.files.length === 1 && data.files[0].filename === 'docs/roadmap.md'

  const isSplitPr = touchesOnlyRoadmap && isValidSplitRoadmap(baseLots, headLots)
  const ownerAuthored = data.authorLogin.toLowerCase() === data.repoOwner.toLowerCase()
  const ownerAgreement = ownerAuthored
    ? protocolLines(data.body, true).find((line) => {
        const reason = line.match(/^Accord du propriétaire\s*:\s*(.+)$/i)?.[1]
        if (!reason || /^\s*<[^>]*>\s*$/.test(reason)) return false
        const words = reason
          .toLowerCase()
          .replace(/&(?:#\d+|#x[0-9a-f]+|[a-z]+);/g, ' ')
          .replace(/[^\p{L}\p{N}]+/gu, ' ')
          .trim()
        return (
          /\p{L}/u.test(words) &&
          !/^(?:aucun[e]?|néant|non|rien|sans objet|sans raison|non requis[e]?|non applicable|n a|na|todo|tbd|à (?:compléter|renseigner|définir)|raison|motif|placeholder|ras)$/.test(
            words
          )
        )
      })
    : undefined
  const roadmapStructureErrors = findRoadmapStructureErrors(headLots)
  const roadmapChanges = compareRoadmapChanges(
    data.baseRoadmapMarkdown,
    data.headRoadmapMarkdown,
    baseLots,
    headLots,
    isSplitPr
  )
  const isFollowUpPr =
    touchesOnlyRoadmap &&
    roadmapChanges.sameOutside &&
    roadmapStructureErrors.length === 0 &&
    roadmapChanges.errors.length === 0 &&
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
    return { ok: gate1.ok, isFollowUpPr: true, isSplitPr: false, isGateChangePr: false, gates }
  }

  // Gate 2: Criteria
  const latestChecks = getLatestCheckRunByName(data.checkRuns)
  const criteriaJob = latestChecks.get('criteria')
  const criteriaJobOk = criteriaJob?.status === 'completed' && criteriaJob.conclusion === 'success'
  const removedRoadmapCriteria = findRemovedCriteriaInRoadmap(baseLots, headLots)
  const roadmapIntegrityErrors = isSplitPr
    ? []
    : findRoadmapIntegrityErrors(baseLots, headLots, !!ownerAgreement)
  const { findings: weakenings, changedTests } = detectWeakenings(
    data.files,
    baseLots,
    headLots,
    l01DoneOnBase,
    l02DoneOnBase
  )
  const completedCriteria = new Set(
    baseLots.filter((lot) => lot.status === 'fait').flatMap((lot) => lot.criteria)
  )
  const gate2Errors = [...roadmapStructureErrors]
  if (!ownerAgreement) {
    gate2Errors.push(
      ...roadmapChanges.errors.map(
        (error) =>
          `${error} (ligne « Accord du propriétaire : … » requise dans la PR du propriétaire)`
      )
    )
  }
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
  for (const finding of weakenings) {
    if (
      finding.file !== 'docs/roadmap.md' &&
      finding.criterion &&
      completedCriteria.has(finding.criterion)
    ) {
      gate2Errors.push(finding.message)
    }
  }
  const gate2: GateResult = {
    gate: 2,
    name: 'Critères',
    ok: gate2Errors.length === 0,
    message: [
      ...(gate2Errors.length
        ? gate2Errors
        : [
            isSplitPr
              ? 'job criteria vert sur ce SHA et scission de feuille de route conforme'
              : 'job criteria vert sur ce SHA et feuille de route intègre',
          ]),
      ...(ownerAgreement ? [ownerAgreement] : []),
    ].join(' ; '),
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
  } else if (isSplitPr) {
    effectiveLevel = 'surveillé'
  } else if (transitionedLots.length > 0) {
    const baseLevels = transitionedLots.flatMap((l) => [
      baseById.get(l.id)?.level ?? 'sensible',
      l.level,
    ])
    effectiveLevel = highestLevel(baseLevels)
  } else {
    effectiveLevel = 'sensible'
  }

  const requiredControls = new Set<ReviewKind>(['relecture'])
  if (effectiveLevel === 'surveillé' || effectiveLevel === 'sensible') {
    requiredControls.add('attaque')
  }
  if (
    data.files.some(
      (f) => isScreenFile(f.filename) || (!!f.previousFilename && isScreenFile(f.previousFilename))
    )
  ) {
    requiredControls.add('visuel')
  }

  const ownerComments = data.comments.filter(
    (c) => c.authorLogin.toLowerCase() === data.repoOwner.toLowerCase()
  )
  const reviewEval = evaluateReviewsForHead(ownerComments, data.headSha, requiredControls)
  gate4Errors.push(...reviewEval.errors)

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
  const declaredRelaxations = ownerAuthored ? extractDeclaredRelaxations(data.body) : []
  const latestRelecture = reviewEval.latestByKind.get('relecture')
  const approvals = [...(latestRelecture?.acceptedRelaxations ?? [])]
  const remainingRelaxations: string[] = []
  const gate5Errors: string[] = []
  for (const declared of declaredRelaxations) {
    const approval = approvals.indexOf(declared)
    if (approval < 0) {
      gate5Errors.push(`assouplissement non accepté à l’identique dans l’avis : "${declared}"`)
    } else {
      approvals.splice(approval, 1)
      remainingRelaxations.push(declared)
    }
  }

  const covered: string[] = []

  for (const finding of weakenings) {
    const matchIdx = remainingRelaxations.findIndex((relax) =>
      matchRelaxationToFinding(relax, finding)
    )
    if (matchIdx !== -1) {
      const [relaxation] = remainingRelaxations.splice(matchIdx, 1)
      covered.push(`${finding.message} — Assouplissement : ${relaxation}`)
    } else {
      gate5Errors.push(finding.message)
    }
  }

  const gate5: GateResult = {
    gate: 5,
    name: 'Rien d’affaibli',
    ok: gate5Errors.length === 0,
    message:
      [
        ...gate5Errors,
        ...covered,
        ...(changedTests.length ? ['Tests existants modifiés à relire', ...changedTests] : []),
      ].join(' ; ') || 'aucun test, critère ou règle de lint affaibli',
  }

  const gates = [gate1, gate2, gate3, gate4, gate5]
  return {
    ok: gates.every((g) => g.ok),
    isFollowUpPr: false,
    isSplitPr,
    isGateChangePr,
    gates,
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
    verifyOriginMainGateFiles(resolve(process.cwd()), repoInfo.default_branch)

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
