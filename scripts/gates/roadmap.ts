import type { LotLevel, RoadmapLot } from '../check_criteria.ts'

const LEVEL_RANK: Record<LotLevel, number> = {
  ordinaire: 0,
  surveillé: 1,
  sensible: 2,
}

function arraysEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, idx) => v === b[idx])
}

export function highestLevel(levels: LotLevel[]): LotLevel {
  if (levels.includes('sensible')) return 'sensible'
  if (levels.includes('surveillé')) return 'surveillé'
  return 'ordinaire'
}

export function compareLotsForFollowUp(baseLots: RoadmapLot[], headLots: RoadmapLot[]): boolean {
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
    if (baseLot.status === 'en attente' && headLot.status !== 'en attente') return false
  }

  return true
}

function hasCycle(lotsById: Map<string, RoadmapLot>): boolean {
  const state = new Map<string, 'visiting' | 'visited'>()

  function visit(id: string): boolean {
    const current = state.get(id)
    if (current === 'visiting') return true
    if (current === 'visited') return false
    state.set(id, 'visiting')
    const lot = lotsById.get(id)
    if (lot) {
      for (const dep of lot.dependsOn) {
        if (visit(dep)) return true
      }
    }
    state.set(id, 'visited')
    return false
  }

  for (const id of lotsById.keys()) {
    if (visit(id)) return true
  }
  return false
}

export function findRoadmapStructureErrors(lots: RoadmapLot[]): string[] {
  const errors: string[] = []
  const byId = new Map<string, RoadmapLot>()
  const criteria = new Set<string>()
  for (const lot of lots) {
    if (byId.has(lot.id)) errors.push(`lot ${lot.id} en double`)
    if (!lot.content) errors.push(`contenu absent pour le lot ${lot.id}`)
    byId.set(lot.id, lot)
    for (const id of lot.criteria) {
      if (criteria.has(id)) errors.push(`critère ${id} en double dans la feuille de route`)
      criteria.add(id)
    }
  }
  for (const lot of lots) {
    for (const dep of lot.dependsOn) {
      if (!byId.has(dep)) errors.push(`dépendance ${dep} introuvable pour le lot ${lot.id}`)
    }
  }
  if (hasCycle(byId)) errors.push('cycle de dépendances dans la feuille de route')
  return errors
}

function transitiveDependencies(lotsById: Map<string, RoadmapLot>, startId: string): Set<string> {
  const deps = new Set<string>()
  const stack = [...(lotsById.get(startId)?.dependsOn ?? [])]
  while (stack.length > 0) {
    const dep = stack.pop()!
    if (deps.has(dep)) continue
    deps.add(dep)
    for (const parentDep of lotsById.get(dep)?.dependsOn ?? []) {
      stack.push(parentDep)
    }
  }
  return deps
}

/**
 * R17: A split PR touches only `docs/roadmap.md`, adds at least one lot (splitting a large lot),
 * transitions no lot to "fait", leaves completed lots intact, preserves every criterion in
 * exactly one lot, never downgrades any lot's level relative to its origin, and preserves
 * transitive dependencies.
 */
export function isValidSplitRoadmap(baseLots: RoadmapLot[], headLots: RoadmapLot[]): boolean {
  if (headLots.length <= baseLots.length || findRoadmapStructureErrors(headLots).length)
    return false

  const baseById = new Map<string, RoadmapLot>()
  for (const lot of baseLots) baseById.set(lot.id, lot)

  if (headLots.some((lot) => !lot.criteria.length)) return false
  const headById = new Map(headLots.map((lot) => [lot.id, lot]))

  // No lot transitions to "fait"; every already-"fait" lot stays completely unchanged
  for (const headLot of headLots) {
    const baseLot = baseById.get(headLot.id)
    if (headLot.status === 'fait' && baseLot?.status !== 'fait') {
      return false
    }
  }
  for (const baseLot of baseLots) {
    if (baseLot.status === 'fait') {
      const headLot = headById.get(baseLot.id)
      if (
        !headLot ||
        headLot.status !== 'fait' ||
        headLot.level !== baseLot.level ||
        headLot.content !== baseLot.content ||
        !arraysEqual(headLot.dependsOn, baseLot.dependsOn) ||
        !arraysEqual(headLot.criteria, baseLot.criteria)
      ) {
        return false
      }
    }
  }

  // Bijection on criteria: every base criterion appears in exactly one head lot, no extras
  const baseCriterionLot = new Map<string, RoadmapLot>()
  for (const lot of baseLots) {
    for (const id of lot.criteria) {
      baseCriterionLot.set(id, lot)
    }
  }

  const headCriterionLot = new Map<string, RoadmapLot>()
  for (const lot of headLots) {
    for (const id of lot.criteria) {
      headCriterionLot.set(id, lot)
    }
  }

  if (baseCriterionLot.size !== headCriterionLot.size) return false
  for (const [criterionId, originLot] of baseCriterionLot) {
    const targetLot = headCriterionLot.get(criterionId)
    if (!targetLot) return false
    if (LEVEL_RANK[targetLot.level] < LEVEL_RANK[originLot.level]) {
      return false
    }
  }

  // Existing lot IDs kept in head must not downgrade level
  for (const baseLot of baseLots) {
    const headLot = headById.get(baseLot.id)
    if (headLot && LEVEL_RANK[headLot.level] < LEVEL_RANK[baseLot.level]) {
      return false
    }
  }

  // Every base dependency B -> A must remain transitively preserved across split lots
  const headLotsForBaseLot = (baseLot: RoadmapLot): Set<string> => {
    const ids = new Set<string>()
    for (const c of baseLot.criteria) {
      const target = headCriterionLot.get(c)
      if (target) ids.add(target.id)
    }
    return ids
  }

  const depsCache = new Map<string, Set<string>>()
  const getTransitive = (id: string) => {
    let set = depsCache.get(id)
    if (!set) {
      set = transitiveDependencies(headById, id)
      depsCache.set(id, set)
    }
    return set
  }

  for (const baseLot of baseLots) {
    const targetIds = headLotsForBaseLot(baseLot)
    for (const depId of baseLot.dependsOn) {
      const depBase = baseById.get(depId)
      if (!depBase) continue
      const depTargetIds = headLotsForBaseLot(depBase)
      for (const targetId of targetIds) {
        const trans = getTransitive(targetId)
        for (const depTargetId of depTargetIds) {
          if (targetId !== depTargetId && !trans.has(depTargetId)) {
            return false
          }
        }
      }
    }
  }

  return true
}

export function findTransitionedToDoneLots(
  baseLots: RoadmapLot[],
  headLots: RoadmapLot[]
): RoadmapLot[] {
  const baseById = new Map(baseLots.map((lot) => [lot.id, lot]))
  return headLots.filter((headLot) => {
    const baseLot = baseById.get(headLot.id)
    return headLot.status === 'fait' && baseLot?.status !== 'fait'
  })
}

export function findRoadmapIntegrityErrors(
  baseLots: RoadmapLot[],
  headLots: RoadmapLot[],
  ownerApproved: boolean
): string[] {
  const errors: string[] = []
  const baseById = new Map(baseLots.map((lot) => [lot.id, lot]))
  const headById = new Map(headLots.map((lot) => [lot.id, lot]))

  const transitionedLots = findTransitionedToDoneLots(baseLots, headLots)
  if (transitionedLots.length > 1) {
    errors.push(
      `une PR ne peut passer qu’un seul lot à « fait » à la fois (${transitionedLots.map((l) => l.id).join(', ')})`
    )
  }

  for (const baseLot of baseLots) {
    const headLot = headById.get(baseLot.id)
    if (!headLot) {
      errors.push(`lot ${baseLot.id} retiré de docs/roadmap.md`)
      continue
    }
    if (!ownerApproved && baseLot.level !== headLot.level) {
      errors.push(`niveau du lot ${baseLot.id} modifié (${baseLot.level} -> ${headLot.level})`)
    }
    if (!ownerApproved && !arraysEqual(baseLot.dependsOn, headLot.dependsOn)) {
      errors.push(`dépendances du lot ${baseLot.id} modifiées dans docs/roadmap.md`)
    }
    if (
      (!ownerApproved && !arraysEqual(baseLot.criteria, headLot.criteria)) ||
      (baseLot.status === 'fait' && baseLot.criteria.some((id) => !headLot.criteria.includes(id)))
    ) {
      errors.push(`critères du lot ${baseLot.id} modifiés dans docs/roadmap.md`)
    }
    if (baseLot.status === 'fait' && baseLot.content !== headLot.content) {
      errors.push(`contenu du lot fait ${baseLot.id} modifié`)
    }
    if (baseLot.status === 'fait' && headLot.status !== 'fait') {
      errors.push(`lot ${baseLot.id} repassé de "fait" à "${headLot.status}"`)
    }
  }

  for (const headLot of headLots) {
    if (!ownerApproved && !baseById.has(headLot.id)) {
      errors.push(`nouveau lot ${headLot.id} ajouté sans PR de scission dédiée`)
    }
  }
  for (const lot of transitionedLots) {
    // Dependencies must already be done in main, including any newly approved dependencies.
    for (const depId of new Set([...(baseById.get(lot.id)?.dependsOn ?? []), ...lot.dependsOn])) {
      if (baseById.get(depId)?.status !== 'fait') {
        errors.push(`dépendance ${depId} non encore faite dans main pour le lot ${lot.id}`)
      }
    }
  }

  return errors
}

export function findRemovedCriteriaInRoadmap(
  baseLots: RoadmapLot[],
  headLots: RoadmapLot[]
): string[] {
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

function roadmapSections(markdown: string) {
  const sections = new Map<string, string[]>()
  const milestones = new Map<string, string>()
  let title = ''
  let milestone = ''
  const outsideFollowUp: string[] = []
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim()
    const heading = line.match(/^## (.+)$/)
    if (heading) {
      title = heading[1]
      milestone = title.startsWith('Jalon ') ? title : ''
    }
    const lot = line.match(/^\|\s*(L\d{2,3}[a-z]?)\s*\|/)
    const isLotRow = lot && /\|\s*(?:à faire|en attente|fait)\s*\|$/.test(line)
    if (isLotRow) milestones.set(lot[1], milestone)
    if (title === 'Questions en attente' || title === 'Constats reportés') {
      const entries = sections.get(title) ?? []
      if (line && !heading && line !== '_Aucune._' && line !== '_Aucun._') entries.push(line)
      sections.set(title, entries)
    } else if (
      title !== 'Bilan des lots' &&
      line &&
      !isLotRow &&
      !/^\|\s*L\d{2,3}[a-z]?\s*\|\s*#\d+\s*\|/.test(line)
    ) {
      outsideFollowUp.push(line)
    }
  }
  return { sections, milestones, outsideFollowUp }
}

export function compareRoadmapChanges(
  baseMarkdown: string,
  headMarkdown: string,
  base: RoadmapLot[],
  head: RoadmapLot[],
  split: boolean
) {
  const before = roadmapSections(baseMarkdown)
  const after = roadmapSections(headMarkdown)
  const completed = new Set(findTransitionedToDoneLots(base, head).map((lot) => lot.id))
  const headById = new Map(head.map((lot) => [lot.id, lot]))
  const errors: string[] = []
  for (const lot of base) {
    if (lot.status === 'en attente' && headById.get(lot.id)?.status !== 'en attente') {
      errors.push(`lot ${lot.id} sorti de « en attente »`)
    }
    if (
      !split &&
      (lot.content !== headById.get(lot.id)?.content ||
        before.milestones.get(lot.id) !== after.milestones.get(lot.id))
    ) {
      errors.push(`contenu ou jalon modifié pour ${lot.id}`)
    }
  }

  if (
    !split &&
    !arraysEqual(
      base.map((lot) => lot.id),
      head.map((lot) => lot.id)
    )
  ) {
    errors.push('ordre des lots modifié')
  }
  for (const title of ['Questions en attente', 'Constats reportés']) {
    const remaining = [...(after.sections.get(title) ?? [])]
    for (const line of before.sections.get(title) ?? []) {
      const index = remaining.indexOf(line)
      const target =
        title === 'Constats reportés'
          ? line.match(/^-\s+\*\*[A-Z]+\d+\*\*\s*→\s*(L\d{2,3}[a-z]?)\b/)?.[1]
          : undefined
      if (index >= 0) remaining.splice(index, 1)
      else if (!target || !completed.has(target))
        errors.push(`${title} — ligne retirée ou modifiée : ${line}`)
    }
  }

  const sameOutside = arraysEqual(before.outsideFollowUp, after.outsideFollowUp)
  return { errors, sameOutside }
}
