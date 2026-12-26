import { protocolLines } from './reviews.ts'

export const AGREEMENT_ACTIONS = ['abandonner', 'réécrire', 'déplacer', 'fusionner'] as const
export type AgreementAction = (typeof AGREEMENT_ACTIONS)[number]

/** A roadmap or spec change that only the repository owner can approve. */
export interface ProtectedChange {
  message: string
  /** Identifiers that a single agreement line must name. */
  ids: string[]
  /** Verb required at the start of the agreement; an ordinary change takes none. */
  action?: AgreementAction
  /** Replaces the "every identifier is named" rule. */
  covers?: (named: Set<string>) => boolean
}

interface OwnerAgreement {
  line: string
  action?: AgreementAction
  ids: Set<string>
}

// The alternatives never match the same text, or a long list would take exponential time.
const ID = String.raw`(?:[A-Z]+-\d+|L\d{2,3}[a-z]|[A-Z]+\d+)`
const AGREEMENT_RE = new RegExp(
  String.raw`^(?:(\p{L}+)\s+)?(${ID}(?:(?:\s*,\s*|\s+et\s+)${ID})*)(?:\s*[—–]\s*|\s+-+\s+)(.+)$`,
  'u'
)

/** Reasons that postpone, deny, or merely stand in for an agreement (without diacritics). */
const HOLLOW_REASONS = [
  /^(?:aucune?|neant|non|pas|rien|ras|raison|motif|placeholder|todo|tbd|na|n a)\b/,
  /^(?:sans (?:objet|raison|motif)|inutile|en attente|en cours)\b/,
  /^a (?:faire|voir|venir)\b/,
  /\ba (?:obtenir|demander|confirmer|valider|completer|renseigner|definir|preciser|decider|discuter|verifier|donner)\b/,
  /\bpas (?:encore|necessaire|requise?|obtenue?|donnee?)\b/,
  /\bnon (?:necessaire|requise?|obtenue?|donnee?|applicable)\b/,
]

function withoutDiacritics(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

function isHollow(reason: string): boolean {
  const words = withoutDiacritics(
    reason.replace(/<[^>]*(?:>|$)/g, ' ').replace(/&(?:#\d+|#x[0-9a-f]+|[a-z]+);/gi, ' ')
  )
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
  return (
    (words.match(/(?<!\S)\p{L}{2,}(?!\S)/gu) ?? []).length < 2 ||
    HOLLOW_REASONS.some((pattern) => pattern.test(words))
  )
}

export function parseOwnerAgreements(prBody: string) {
  const agreements: OwnerAgreement[] = []
  const refused: string[] = []
  for (const line of protocolLines(prBody, true)) {
    const text = line.match(/^Accord du propriétaire\s*:\s*(.*)$/i)?.[1]
    if (text === undefined) continue
    const [, verb, ids, reason] = text.match(AGREEMENT_RE) ?? []
    const action = AGREEMENT_ACTIONS.find(
      (name) => verb && withoutDiacritics(name) === withoutDiacritics(verb)
    )
    if (!ids || (verb && !action)) {
      refused.push(
        `ligne d’accord refusée, écrire « Accord du propriétaire : <identifiants> — <raison> » : ${line}`
      )
    } else if (isHollow(reason)) {
      refused.push(
        `ligne d’accord refusée, donner une raison concrète d’au moins deux mots : ${line}`
      )
    } else {
      agreements.push({ line, action, ids: new Set(ids.split(/\s*,\s*|\s+et\s+/)) })
    }
  }
  return { agreements, refused }
}

/** A change is covered by one line that names all of it; anything left unnamed is an error. */
export function matchAgreements(changes: ProtectedChange[], prBody: string) {
  const { agreements, refused } = parseOwnerAgreements(prBody)
  const covered: string[] = []
  const uncovered: ProtectedChange[] = []
  const used = new Set<OwnerAgreement>()
  for (const change of changes) {
    const agreement = agreements.find(
      ({ action, ids }) =>
        action === change.action &&
        (change.covers ? change.covers(ids) : change.ids.every((id) => ids.has(id)))
    )
    if (agreement) {
      used.add(agreement)
      covered.push(`${change.message} — couvert par ${agreement.line}`)
    } else {
      uncovered.push(change)
    }
  }

  const errors = uncovered.map((change) => change.message)
  for (const action of [undefined, ...AGREEMENT_ACTIONS]) {
    const missing = uncovered.filter((change) => change.action === action)
    if (!missing.length) continue
    const ids = [...new Set(missing.flatMap((change) => change.ids))].join(', ')
    errors.push(
      `ligne requise du propriétaire, dans une PR du propriétaire : « Accord du propriétaire : ${action ? `${action} ` : ''}${ids} — <raison> »`
    )
  }
  const notes = agreements
    .filter((agreement) => !used.has(agreement))
    .map(({ line }) => `accord sans changement correspondant : ${line}`)
  // An unreadable line is only a failure when a change needed it.
  ;(errors.length ? errors : notes).push(...refused)
  return { errors, covered, notes }
}
