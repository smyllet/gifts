import type { LotLevel, RoadmapLot } from '../check_criteria.ts'
import type { ProtectedChange } from './agreements.ts'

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
    // Splitting must not put a held criterion back to work
    if (
      originLot.status === 'en attente' &&
      targetLot.id !== originLot.id &&
      targetLot.status !== 'en attente'
    ) {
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

/** Errors that no agreement can lift. */
function findRoadmapRefusals(baseLots: RoadmapLot[], headLots: RoadmapLot[]): string[] {
  const errors: string[] = []
  const baseById = new Map(baseLots.map((lot) => [lot.id, lot]))
  const headById = new Map(headLots.map((lot) => [lot.id, lot]))
  const headCriteria = new Set(headLots.flatMap((lot) => lot.criteria))

  const transitionedLots = findTransitionedToDoneLots(baseLots, headLots)
  if (transitionedLots.length > 1) {
    errors.push(
      `une PR ne peut passer qu’un seul lot à « fait » à la fois (${transitionedLots.map((l) => l.id).join(', ')})`
    )
  }

  for (const baseLot of baseLots) {
    if (baseLot.status !== 'fait') continue
    const headLot = headById.get(baseLot.id)
    if (!headLot) {
      errors.push(`lot fait ${baseLot.id} retiré de docs/roadmap.md`)
      continue
    }
    for (const id of baseLot.criteria) {
      if (headCriteria.has(id) && !headLot.criteria.includes(id)) {
        errors.push(`critère ${id} sorti du lot fait ${baseLot.id}`)
      }
    }
    if (baseLot.content !== headLot.content) {
      errors.push(`contenu du lot fait ${baseLot.id} modifié`)
    }
    if (headLot.status !== 'fait') {
      errors.push(`lot ${baseLot.id} repassé de "fait" à "${headLot.status}"`)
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

function withoutClosingHashes(title: string): string {
  return title
    .trim()
    .replace(/(?<=\s)#+$/, '')
    .trim()
}

/** Reads a title as GitHub does: up to three spaces before it, and optional closing hashes. */
function readTitle(line: string): { level: number; text: string } | undefined {
  const match = line.match(/^ {0,3}(#{1,6})(?=\s|$)(.*)$/)
  return match ? { level: match[1].length, text: withoutClosingHashes(match[2]) } : undefined
}

function underlinedTitles(markdown: string): string[] {
  const lines = markdown.split(/\r?\n/)
  return lines.filter(
    (line, index) =>
      line.trim() && !readTitle(line.trim()) && /^\s*(?:=+|-+)\s*$/.test(lines[index + 1] ?? '')
  )
}

function roadmapSections(markdown: string) {
  const sections = new Map<string, string[]>()
  const milestones = new Map<string, string>()
  let title = ''
  let milestone = ''
  const outsideFollowUp: string[] = []
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim()
    const heading = readTitle(raw)
    const isSection = heading?.level === 2
    if (isSection) {
      title = heading.text
      milestone = title.startsWith('Jalon ') ? title : ''
    }
    const lot = line.match(/^\|\s*(L\d{2,3}[a-z]?)\s*\|/)
    const isLotRow = lot && /\|\s*(?:à faire|en attente|fait)\s*\|$/.test(line)
    if (isLotRow) milestones.set(lot[1], milestone)
    if (title === 'Questions en attente' || title === 'Constats reportés') {
      const lines = sections.get(title) ?? []
      lines.push(isSection || line === '_Aucune._' || line === '_Aucun._' ? '' : raw)
      sections.set(title, lines)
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

/** Smallest set of lots whose move explains the new order (complement of a longest common order). */
function movedLots(before: string[], after: string[]): string[] {
  const positions = before.map((id) => after.indexOf(id))
  const kept: number[][] = []
  for (const [index, position] of positions.entries()) {
    const previous = kept
      .filter((chain) => positions[chain.at(-1)!] < position)
      .reduce((best, chain) => (chain.length > best.length ? chain : best), [])
    kept.push([...previous, index])
  }
  const longest = kept.reduce((best, chain) => (chain.length > best.length ? chain : best), [])
  return before.filter((_, index) => !longest.includes(index))
}

/** A lot that disappears is either abandoned with its criteria or merged into another one. */
function compareMissingLot(
  lot: RoadmapLot,
  baseById: Map<string, RoadmapLot>,
  headLots: RoadmapLot[]
): { changes: ProtectedChange[]; refusals: string[] } {
  const headById = new Map(headLots.map((entry) => [entry.id, entry]))
  const targets = headLots.filter((entry) => lot.criteria.some((id) => entry.criteria.includes(id)))
  if (!targets.length) {
    const list = lot.criteria.length ? ` avec ses critères ${lot.criteria.join(', ')}` : ''
    return {
      changes: [
        {
          message: `lot ${lot.id} abandonné${list}`,
          ids: [lot.id, ...lot.criteria],
          action: 'abandonner',
        },
      ],
      refusals: [],
    }
  }

  const [target] = targets
  const origin = baseById.get(target.id)
  if (
    targets.length > 1 ||
    lot.status !== 'à faire' ||
    origin?.status !== 'à faire' ||
    target.status !== 'à faire'
  ) {
    return {
      changes: [],
      refusals: [
        `lot ${lot.id} retiré de docs/roadmap.md : une fusion réunit deux lots « à faire » existants dans l’un des deux (critères repris par ${targets.map((entry) => entry.id).join(', ')})`,
      ],
    }
  }

  const ids = [lot.id, target.id]
  const moved = lot.criteria.filter((id) => target.criteria.includes(id))
  const changes: ProtectedChange[] = [
    {
      message: `lot ${lot.id} fusionné dans ${target.id}, qui reprend ${moved.join(', ')}`,
      ids,
      action: 'fusionner',
    },
  ]
  if (LEVEL_RANK[target.level] < LEVEL_RANK[lot.level]) {
    changes.push({
      message: `niveau abaissé par la fusion de ${lot.id} (${lot.level}) dans ${target.id} (${target.level})`,
      ids,
    })
  }
  const kept = transitiveDependencies(headById, target.id)
  const lost = lot.dependsOn.filter((id) => id !== target.id && !kept.has(id))
  if (lost.length) {
    changes.push({
      message: `dépendances de ${lot.id} perdues par sa fusion dans ${target.id} : ${lost.join(', ')}`,
      ids,
    })
  }
  return { changes, refusals: [] }
}

/**
 * New lots of a faithful split, with the lot each one comes from: they share its criteria only,
 * its milestone and its place. Any other new lot is an ordinary change.
 */
function findSplitOrigins(
  baseLots: RoadmapLot[],
  headLots: RoadmapLot[],
  before: Map<string, string>,
  after: Map<string, string>
): Map<string, string> {
  const baseIds = new Set(baseLots.map((lot) => lot.id))
  const origins = new Map<string, string>()
  for (const origin of baseLots) {
    const isPart = (lot: RoadmapLot) =>
      !baseIds.has(lot.id) &&
      lot.criteria.every((id) => origin.criteria.includes(id)) &&
      after.get(lot.id) === before.get(origin.id)
    const parts = headLots.filter(isPart)
    const family = headLots.filter((lot) => lot.id === origin.id || isPart(lot))
    const start = headLots.indexOf(family[0])
    const isTogether = family.every((lot, index) => headLots[start + index] === lot)
    const isComplete =
      parts.length < family.length ||
      origin.criteria.every((id) => parts.some((lot) => lot.criteria.includes(id)))
    if (family.length < 2 || !isTogether || !isComplete) continue
    for (const lot of parts) origins.set(lot.id, origin.id)
  }
  return origins
}

function compareLots(
  baseLots: RoadmapLot[],
  headLots: RoadmapLot[],
  before: Map<string, string>,
  after: Map<string, string>,
  splitOrigins: Map<string, string>
): { changes: ProtectedChange[]; refusals: string[] } {
  const changes: ProtectedChange[] = []
  const refusals = findRoadmapRefusals(baseLots, headLots)
  const baseById = new Map(baseLots.map((lot) => [lot.id, lot]))
  const headById = new Map(headLots.map((lot) => [lot.id, lot]))
  const headCriteria = new Set(headLots.flatMap((lot) => lot.criteria))
  const originOf = new Map(baseLots.flatMap((lot) => lot.criteria.map((id) => [id, lot] as const)))
  const splitIds = new Set(splitOrigins.values())
  /** A split lot shares its dependencies between its parts; other lots only follow the parts. */
  const isSplitDependency = (lot: RoadmapLot, next: RoadmapLot) => {
    const kept = lot.dependsOn.filter((id) => next.dependsOn.includes(id))
    const added = next.dependsOn.filter((id) => !lot.dependsOn.includes(id))
    return (
      arraysEqual(
        kept,
        next.dependsOn.filter((id) => !added.includes(id))
      ) &&
      lot.dependsOn.every((id) => kept.includes(id) || splitIds.has(id) || splitIds.has(lot.id)) &&
      added.every((id) => {
        const origin = splitOrigins.get(id) ?? (splitIds.has(id) ? id : '')
        return origin === lot.id || lot.dependsOn.includes(origin)
      })
    )
  }

  for (const lot of baseLots) {
    const next = headById.get(lot.id)
    const abandoned = lot.criteria.filter((id) => !headCriteria.has(id))
    if (!next && lot.status !== 'fait' && !splitIds.has(lot.id)) {
      const missing = compareMissingLot(lot, baseById, headLots)
      changes.push(...missing.changes)
      refusals.push(...missing.refusals)
    }
    // A lot abandoned as a whole already lists its criteria
    if (next || abandoned.length < lot.criteria.length) {
      for (const id of abandoned) {
        changes.push({
          message: `critère ${id} du lot ${lot.id} abandonné`,
          ids: [id],
          action: 'abandonner',
        })
      }
    }
    if (!next) continue

    const ids = [lot.id]
    if (lot.level !== next.level) {
      changes.push({
        message: `niveau du lot ${lot.id} modifié (${lot.level} -> ${next.level})`,
        ids,
      })
    }
    if (!arraysEqual(lot.dependsOn, next.dependsOn) && !isSplitDependency(lot, next)) {
      changes.push({
        message: `dépendances du lot ${lot.id} modifiées (${lot.dependsOn.join(', ') || '—'} -> ${next.dependsOn.join(', ') || '—'})`,
        ids,
      })
    }
    if (lot.status !== 'fait' && lot.content !== next.content && !splitIds.has(lot.id)) {
      changes.push({
        message: `contenu du lot ${lot.id} modifié (${lot.content} -> ${next.content})`,
        ids,
      })
    }
    if (before.get(lot.id) !== after.get(lot.id)) {
      changes.push({
        message: `jalon du lot ${lot.id} modifié (${before.get(lot.id) || '—'} -> ${after.get(lot.id) || '—'})`,
        ids,
      })
    }
    if (
      !arraysEqual(
        lot.criteria.filter((id) => next.criteria.includes(id)),
        next.criteria.filter((id) => lot.criteria.includes(id))
      )
    ) {
      changes.push({ message: `ordre des critères du lot ${lot.id} modifié`, ids })
    }
  }

  for (const [index, lot] of headLots.entries()) {
    const splitOrigin = baseById.get(splitOrigins.get(lot.id) ?? '')
    if (splitOrigin) {
      if (!isSplitDependency(splitOrigin, lot)) {
        changes.push({
          message: `dépendances du nouveau lot ${lot.id} étrangères à la scission de ${splitOrigin.id} (${splitOrigin.dependsOn.join(', ') || '—'} -> ${lot.dependsOn.join(', ') || '—'})`,
          ids: [lot.id],
        })
      }
      continue
    }
    if (!baseById.has(lot.id)) {
      const position = index ? `après ${headLots[index - 1].id}` : 'en tête'
      changes.push({
        message: `nouveau lot ${lot.id} (${lot.content}, ${lot.level}, ${lot.status}) ajouté ${position}, ${after.get(lot.id) || 'hors jalon'}`,
        ids: [lot.id],
      })
    }
    for (const id of lot.criteria) {
      const origin = originOf.get(id)
      if (!origin) {
        changes.push({ message: `nouveau critère ${id} dans ${lot.id}`, ids: [id, lot.id] })
      } else if (origin.id !== lot.id && origin.status !== 'fait' && headById.has(origin.id)) {
        // The criteria of a missing lot are handled by its merge
        const details = [
          ...(origin.status === 'en attente' && lot.status !== 'en attente'
            ? ['sorti d’un lot « en attente »']
            : []),
          ...(LEVEL_RANK[lot.level] < LEVEL_RANK[origin.level]
            ? [`niveau abaissé de ${origin.level} à ${lot.level}`]
            : []),
        ]
        changes.push({
          message: `critère ${id} passé de ${origin.id} à ${lot.id}${details.length ? ` (${details.join(', ')})` : ''}`,
          ids: [id, origin.id, lot.id],
        })
      }
    }
  }

  // The parts of a split lot stand together, in its place
  const newOrder = [...new Set(headLots.map((lot) => splitOrigins.get(lot.id) ?? lot.id))].filter(
    (id) => baseById.has(id)
  )
  const oldOrder = baseLots.map((lot) => lot.id).filter((id) => newOrder.includes(id))
  if (!arraysEqual(oldOrder, newOrder)) {
    const moved = movedLots(oldOrder, newOrder)
    changes.push({
      message: `ordre des lots modifié (${moved.join(', ')})`,
      ids: moved,
      covers: (named) =>
        arraysEqual(
          oldOrder.filter((id) => !named.has(id)),
          newOrder.filter((id) => !named.has(id))
        ),
    })
  }
  return { changes, refusals }
}

interface SectionEntry {
  id?: string
  /** Trimmed, non-empty lines; the first one carries the identifier. */
  lines: string[]
  /** The entry this one stands under, then the titles or bullets of that entry in between. */
  parent?: SectionEntry
  path: string[]
}

/** A lot is not an entry: an agreement about the lot must not cover a question. */
const ENTRY_ID = String.raw`(?!L\d{2,3}[a-z]?(?:\b|_))(?<id>[A-Z]+\d+)`
/** Any run of Markdown markers may stand before the identifier: heading, bullet, checkbox, quote. */
const MARKERS_RE = /^(?:(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|\[[ x]\]\s|>)\s*)*/i
const BOLD_ID_RE = new RegExp(String.raw`^(?<bold>\*\*|__)${ENTRY_ID}(?:\k<bold>|(?=\s*[—–:→]))`)
/** Only a heading may carry an identifier without bold. */
const PLAIN_ID_RE = new RegExp(String.raw`^${ENTRY_ID}(?:\s*[—–:]|(?=\s*→)|\s+-(?=\s)|$)`)

/** The only place that reads the identifier of a line; `text` is the line without it. */
function readEntryLine(line: string): { id?: string; markers: string; text: string } {
  const markers = line.match(MARKERS_RE)![0]
  const isTitle = markers.includes('#')
  const rest = line.slice(markers.length)
  const content = isTitle ? withoutClosingHashes(rest) : rest
  const match = content.match(BOLD_ID_RE) ?? (isTitle ? content.match(PLAIN_ID_RE) : null)
  return { id: match?.groups?.id, markers, text: content.slice(match?.[0].length ?? 0) }
}

function withoutEntryId(line: string): string {
  const { markers, text } = readEntryLine(line)
  return `${markers} ${text}`.replace(/\s+/g, ' ')
}

/**
 * Groups the lines of a section into entries. As in Markdown, a line belongs to the bullet it is
 * indented under, or else to the heading above it. A line with its own identifier always starts
 * its own entry.
 */
function sectionEntries(rawLines: string[]): SectionEntry[] {
  const entries: SectionEntry[] = []
  /**
   * Open titles (levels 1 to 6), bullets (7) and paragraphs (8); `indent` is what a line needs to
   * belong to them.
   */
  let open: { entry: SectionEntry; path: string[]; level: number; indent: number }[] = []
  let afterBlank = true
  for (const raw of rawLines) {
    const line = raw.trim()
    if (!line) {
      afterBlank = true
      continue
    }
    const { id } = readEntryLine(line)
    const marker = line.match(/^(?:[-*+]|\d+[.)])\s+/)?.[0]
    const indent = raw.replace(/\t/g, '    ').search(/\S/)
    // A title may stand inside a bullet, never inside a paragraph
    const holders = open.filter((parent) => parent.indent <= indent)
    const base = holders.findLast((parent) => parent.level === 7)?.indent ?? 0
    const level = readTitle(' '.repeat(indent - base) + line)?.level
    if (level)
      open = holders.filter(
        (parent) => parent.indent < base || parent.level === 7 || parent.level < level
      )
    else if (id || marker || afterBlank) open = open.filter((parent) => parent.indent <= indent)
    afterBlank = false

    const parent = open.at(-1)
    const scope = {
      level: level ?? (marker ? 7 : 8),
      indent: level ? base : indent + (marker?.length ?? 1),
    }
    if (parent && !id) {
      parent.entry.lines.push(line)
      if (level || marker) {
        open.push({ entry: parent.entry, path: [...parent.path, line], ...scope })
      }
      continue
    }
    const entry = { id, lines: [line], parent: parent?.entry, path: parent?.path ?? [] }
    entries.push(entry)
    open.push({ entry, path: [], ...scope })
  }
  return entries
}

function findDuplicateIds(entries: SectionEntry[]): Set<string> {
  const ids = entries.flatMap(({ id }) => id ?? [])
  return new Set(ids.filter((id, index) => ids.indexOf(id) !== index))
}

/** Lines of an entry that are gone, counting repeated lines. */
function missingLines(before: string[], after: string[]): string[] {
  const remaining = [...after]
  return before.filter((line) => {
    const index = remaining.indexOf(line)
    if (index >= 0) remaining.splice(index, 1)
    return index < 0
  })
}

/** Everything that differs between two versions of an entry: any of it can change its meaning. */
function entryDifferences(before: string[], after: string[]): string[] {
  const differences = [
    ...missingLines(before, after).map((line) => `ligne retirée ou modifiée : ${line}`),
    ...missingLines(after, before).map((line) => `ligne ajoutée : ${line}`),
  ]
  return differences.length || arraysEqual(before, after)
    ? differences
    : [`ordre des lignes modifié : ${before[0]}`]
}

function compareSection(
  title: string,
  before: SectionEntry[],
  after: SectionEntry[],
  completed: Set<string>,
  knownIds: Set<string | undefined>,
  duplicateIds: Set<string>
): { changes: ProtectedChange[]; refusals: string[] } {
  const changes: ProtectedChange[] = []
  const refusals: string[] = []
  const remaining = [...after]
  /** What each entry has become; an entry always comes after the one it stands under. */
  const successors = new Map<SectionEntry, SectionEntry>()
  const closed = new Set<SectionEntry>()
  for (const previous of before) {
    const { id, lines } = previous
    const [first, ...rest] = lines
    const isNamed = !!id && !duplicateIds.has(id)
    let next = remaining.find((entry) =>
      isNamed ? entry.id === id : arraysEqual(entry.lines, lines)
    )
    // Numbering an entry keeps its text, and makes it possible to name it later
    const numbered =
      isNamed || next
        ? undefined
        : remaining.find(
            (entry) =>
              !!entry.id &&
              !knownIds.has(entry.id) &&
              withoutEntryId(entry.lines[0]) === withoutEntryId(first) &&
              arraysEqual(entry.lines.slice(1), rest)
          )
    next ??= numbered ?? remaining.find((entry) => entry.lines[0] === first)
    let differences = numbered ? [] : entryDifferences(lines, next?.lines ?? [])
    if (next) {
      remaining.splice(remaining.indexOf(next), 1)
      successors.set(previous, next)
    }

    const target =
      title === 'Constats reportés'
        ? readEntryLine(first).text.match(/^\s*→\s*(L\d{2,3}[a-z]?)\b/)?.[1]
        : undefined
    if (id && target && completed.has(target)) {
      // The lot in charge closes the whole finding, or rewrites its first line
      differences = next ? entryDifferences(rest, next.lines.slice(1)) : []
      if (!next) closed.add(previous)
    }
    // What a closed finding held goes up to the place of that finding
    let { parent, path } = previous
    while (parent && closed.has(parent)) ({ parent, path } = parent)
    const stays =
      !next ||
      (next.parent === (parent && successors.get(parent)) &&
        !!next.parent === !!parent &&
        arraysEqual(path, next.path))
    if (!stays) differences.push(`entrée déplacée : ${first}`)
    for (const difference of differences) {
      const message = `${title} — ${difference}`
      if (isNamed) changes.push({ message, ids: [id] })
      else {
        const reason = id
          ? `identifiant ${id} en double : la renuméroter`
          : 'sans identifiant : la numéroter'
        const example = first.startsWith('#') ? `${first.split(/\s/)[0]} Q1 — …` : '- **Q1** …'
        refusals.push(
          `${message} (entrée « ${first} » ${reason} d’abord « ${example} » dans une PR de suivi, sans changer son texte)`
        )
      }
    }
  }
  for (const entry of remaining.filter(({ id }) => !id)) {
    refusals.push(
      `${title} — nouvelle entrée sans identifiant : ${entry.lines[0]} (lui en donner un : « - **Q1** … »)`
    )
  }
  return { changes, refusals }
}

/**
 * Lists what a PR changes in the roadmap: `changes` need an owner agreement that names them,
 * `refusals` are never accepted.
 */
export function compareRoadmaps(
  baseMarkdown: string,
  headMarkdown: string,
  base: RoadmapLot[],
  head: RoadmapLot[],
  split: boolean
) {
  const before = roadmapSections(baseMarkdown)
  const after = roadmapSections(headMarkdown)
  const headById = new Map(head.map((lot) => [lot.id, lot]))
  const { changes, refusals } = compareLots(
    base,
    head,
    before.milestones,
    after.milestones,
    split ? findSplitOrigins(base, head, before.milestones, after.milestones) : new Map()
  )

  for (const lot of base) {
    const next = headById.get(lot.id)
    if (lot.status === 'en attente' && (next ? next.status !== 'en attente' : split)) {
      changes.push({ message: `lot ${lot.id} sorti de « en attente »`, ids: [lot.id] })
    }
  }

  for (const line of underlinedTitles(headMarkdown)) {
    refusals.push(
      `titre souligné par « === » ou « --- » : ${line.trim()} (écrire « ### … », ou laisser une ligne vide avant un trait)`
    )
  }

  const completed = new Set(findTransitionedToDoneLots(base, head).map((lot) => lot.id))
  const titles = ['Questions en attente', 'Constats reportés']
  const entriesOf = ({ sections }: typeof before) =>
    titles.map((title) => sectionEntries(sections.get(title) ?? []))
  const oldEntries = entriesOf(before)
  const newEntries = entriesOf(after)
  const knownIds = new Set(oldEntries.flat().map((entry) => entry.id))
  const duplicateIds = findDuplicateIds(oldEntries.flat())
  for (const id of findDuplicateIds(newEntries.flat())) {
    refusals.push(
      `identifiant ${id} en double dans les questions et constats : donner à chaque entrée un identifiant jamais utilisé`
    )
  }
  for (const [index, title] of titles.entries()) {
    const section = compareSection(
      title,
      oldEntries[index],
      newEntries[index],
      completed,
      knownIds,
      duplicateIds
    )
    changes.push(...section.changes)
    refusals.push(...section.refusals)
  }

  return {
    changes,
    refusals,
    sameOutside: arraysEqual(before.outsideFollowUp, after.outsideFollowUp),
  }
}
