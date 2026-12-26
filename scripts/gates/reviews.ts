import {
  VALID_PROVIDERS,
  type DismissalAgreement,
  type DismissalEntry,
  type ParsedReview,
  type ProviderName,
  type PullRequestComment,
  type ReviewKind,
} from './types.ts'

function normalizeProvider(raw: string): ProviderName | null {
  const lower = raw.trim().toLowerCase()
  for (const p of VALID_PROVIDERS) {
    if (p.toLowerCase() === lower) return p
  }
  return null
}

function fenceMarker(line: string): string | undefined {
  return line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1]
}

function endsFence(line: string, fence: string): boolean {
  const marker = fenceMarker(line)
  return (
    !!marker && marker[0] === fence[0] && marker.length >= fence.length && line.trim() === marker
  )
}

export function protocolLines(body: string, excludeHtmlBlocks = false): string[] {
  let fence: string | undefined
  let htmlBlock: 'comment' | 'pre' | undefined
  return body
    .normalize('NFC')
    .split(/\r?\n/)
    .filter((line) => {
      if (fence) {
        if (endsFence(line, fence)) fence = undefined
        return false
      }
      if (!htmlBlock && INDENTED.test(line)) return false
      if (excludeHtmlBlocks) {
        let hidden = !!htmlBlock
        for (const [tag] of line.toLowerCase().matchAll(/<!--|-->|<pre(?=[\s>])|<\/pre\s*>/g)) {
          if (!htmlBlock && tag === '<!--') htmlBlock = 'comment'
          else if (!htmlBlock && tag === '<pre') htmlBlock = 'pre'
          else if (
            (htmlBlock === 'comment' && tag === '-->') ||
            (htmlBlock === 'pre' && tag.startsWith('</pre'))
          )
            htmlBlock = undefined
          hidden = true
        }
        if (hidden) return false
      }
      fence = fenceMarker(line)
      return !fence
    })
    .map((line) => line.trim())
}

const LOCATION = String.raw`\x60?(?:[\w./-]|\[\[?[\w.-]+\]?\])+:\d+(?:[-–]\d+)?\x60?`
const FINDING_LINE_RE = new RegExp(
  String.raw`^-\s+(?:\*\*|__)?([A-Z]+\d+)(?:\*\*|__)?\s+[—–]\s+(bloquant|à corriger|suggestion)\s+[—–]\s+${LOCATION}(?:,\s+${LOCATION})*\s+[—–]\s+\S`,
  'u'
)
const FINDING_ID_RE = /^[-+*]\s+(?:[*_`\[]*\s*)[A-Z]+\d+[*_`\]]*(?=\s|[—–:-]|$)/i
const CLOSED_FINDING_RE = /^-\s+[A-Z]+\d+\s+[—–]\s+(?:fermé|écarté)(?=[.,;:]|$)/u
/** Prose about a lot or a version ("- L02 passé…", "- v1 reste…"), unless it looks like a finding. */
const LOT_OR_VERSION_BULLET_RE = /^[-+*]\s+(?:L\d{2,3}[a-z]?|v\d+)\s+(?![\s—–:-])/
/** Severities count as whole words, accents included: not « corrigerait », nor « débloquant ». */
const FINDING_HINT_RE = /(?<!\p{L})(?:corriger|suggestions?)(?!\p{L})|\S:\d/iu
const BLOCKING_WORD = /(?<!\p{L})bloquante?s?(?!\p{L})/iu
const INDENTED = /^(?: {0,3}\t| {4})/

export function parseReviewComment(comment: PullRequestComment): ParsedReview | null {
  const lines = comment.body
    .normalize('NFC')
    .split(/\r?\n/)
    .filter((line) => line.trim())
  if (lines.slice(0, 5).some((line) => INDENTED.test(line))) return null
  const headerLines = lines.slice(0, 5).map((line) => line.trim())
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
  const unreadableLines: string[] = []
  let fence: string | undefined
  for (const raw of lines.slice(5)) {
    const line = raw.trim()
    const readable = !fence && !INDENTED.test(raw)
    if (fence && endsFence(raw, fence)) fence = undefined
    else if (!fence) fence = fenceMarker(raw)
    const finding = readable ? line.match(FINDING_LINE_RE) : null
    if (finding?.[2].toLowerCase() === 'bloquant') blockingIds.push(finding[1].toUpperCase())
    if (
      !finding &&
      !(readable && CLOSED_FINDING_RE.test(line)) &&
      (BLOCKING_WORD.test(line) ||
        (readable &&
          FINDING_ID_RE.test(line) &&
          (!LOT_OR_VERSION_BULLET_RE.test(line) || FINDING_HINT_RE.test(line))))
    ) {
      unreadableLines.push(line)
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
    unreadableLines,
    createdAt: comment.updatedAt ?? comment.createdAt,
  }
}

export function looksLikeMalformedReview(comment: PullRequestComment, headSha: string): boolean {
  if (parseReviewComment(comment) !== null) return false
  const body = comment.body.normalize('NFC')
  const firstText = body.trimStart().replace(/^[#*_`~>|+\s-]*/, '')
  if (/^(?:Tri des constats|Réponses aux constats)\b/i.test(firstText)) return false
  const declaredShas = [...body.matchAll(/\bSHA\b[^\p{L}\p{N}\n]*([0-9a-f]{7,40})\b/giu)].map(
    (match) => match[1].toLowerCase()
  )
  const lower = headSha.toLowerCase()
  if (
    declaredShas.length &&
    !declaredShas.some((sha) => lower.startsWith(sha)) &&
    !body.toLowerCase().includes(lower)
  )
    return false

  // Look for a review marker through Markdown decoration and separate table cells.
  for (const line of body.split(/\r?\n/)) {
    const plain = line.replace(/<[^>]*>|[^\p{L}\p{N}]+/gu, ' ').trim()
    if (/\bAvis\s+(?:relecture|attaque|visuel)\b/i.test(plain)) return true
    if (/^Bloquants?\s+\d/i.test(plain)) return true
  }
  return false
}

export function extractDismissals(comments: PullRequestComment[]): DismissalEntry[] {
  const results: DismissalEntry[] = []
  for (const c of comments) {
    for (const line of protocolLines(c.body)) {
      const match = line.match(
        /^Écartement\s*:\s*([A-Z]+\d+)\s*\|\s*SHA\s*:\s*([0-9a-f]{40})\s*\|\s*Raison\s*:\s*(.+?)\s*$/i
      )
      if (match && match[3].trim().length > 0) {
        results.push({
          findingId: match[1].toUpperCase(),
          sha: match[2].toLowerCase(),
          reason: match[3].trim(),
          commentId: c.id,
          createdAt: c.updatedAt ?? c.createdAt,
        })
      }
    }
  }
  return results
}

export function extractDismissalAgreements(comments: PullRequestComment[]): DismissalAgreement[] {
  const results: DismissalAgreement[] = []
  for (const c of comments) {
    for (const line of protocolLines(c.body)) {
      const match = line.match(
        /^Accord écartement\s*:\s*([A-Z]+\d+)\s*\|\s*SHA\s*:\s*([0-9a-f]{40})\s*\|\s*Relecteur\s*:\s*(.+?)\s*$/i
      )
      if (match) {
        const provider = normalizeProvider(match[3])
        if (provider) {
          results.push({
            findingId: match[1].toUpperCase(),
            sha: match[2].toLowerCase(),
            reviewerProvider: provider,
            commentId: c.id,
            createdAt: c.updatedAt ?? c.createdAt,
          })
        }
      }
    }
  }
  return results
}

export interface ReviewEvaluationOutput {
  errors: string[]
  latestByKind: Map<ReviewKind, ParsedReview>
}

export function evaluateReviewsForHead(
  ownerComments: PullRequestComment[],
  headSha: string,
  requiredControls: Set<ReviewKind>
): ReviewEvaluationOutput {
  const errors: string[] = []
  const headLower = headSha.toLowerCase()

  for (const comment of ownerComments) {
    if (looksLikeMalformedReview(comment, headLower)) {
      errors.push(
        `commentaire du propriétaire #${comment.id} mal formé (ressemble à un avis mais en-tête invalide)`
      )
    }
  }

  const parsedOwnerReviews = ownerComments
    .map(parseReviewComment)
    .filter((r): r is ParsedReview => r !== null)
    .filter((r) => r.sha === headLower)
    .sort((a, b) => {
      const timeDiff = Date.parse(a.createdAt) - Date.parse(b.createdAt)
      return timeDiff !== 0 ? timeDiff : a.commentId - b.commentId
    })

  // Consistency of "Auteur du lot" across all reviews on headSha (A11)
  const lotAuthors = new Set(parsedOwnerReviews.map((r) => r.lotAuthorProvider))
  if (lotAuthors.size > 1) {
    errors.push(
      `« Auteur du lot » incohérent entre les avis sur ce SHA (${[...lotAuthors].join(', ')})`
    )
  }

  const dismissals = extractDismissals(ownerComments).filter((d) => d.sha === headLower)
  const agreements = extractDismissalAgreements(ownerComments).filter((a) => a.sha === headLower)

  function after(
    a: { createdAt: string; commentId: number },
    b: { createdAt: string; commentId: number }
  ) {
    const elapsed = Date.parse(a.createdAt) - Date.parse(b.createdAt)
    return elapsed > 0 || (elapsed === 0 && a.commentId > b.commentId)
  }

  const latestByKind = new Map<ReviewKind, ParsedReview>()
  const seen = new Set<string>()
  for (const review of parsedOwnerReviews) {
    latestByKind.set(review.kind, review)
    for (const line of review.unreadableLines) {
      errors.push(
        `avis "${review.kind}" (#${review.commentId}) illisible (gravité, clôture ou format du constat invalide ; écrire « - R1 — bloquant | à corriger | suggestion — \`fichier:ligne\` — scénario », ou commencer la puce par un mot) : ${line}`
      )
    }
    if (review.blockingIds.length !== review.bloquants) {
      errors.push(
        `avis "${review.kind}" (#${review.commentId}) incohérent : en-tête annonce ${review.bloquants} bloquant(s), corps en liste ${review.blockingIds.length}`
      )
    }
    for (const id of review.blockingIds) {
      if (seen.has(id)) errors.push(`identifiant de bloquant ${id} en double sur ce SHA`)
      seen.add(id)
      const matchingDismissals = dismissals.filter((dismissal) => dismissal.findingId === id)
      const laterDismissals = matchingDismissals.filter((dismissal) => after(dismissal, review))
      const matchingAgreements = agreements.filter((agreement) => agreement.findingId === id)
      const orderedPairs = laterDismissals.flatMap((dismissal) =>
        matchingAgreements.filter((agreement) => after(agreement, dismissal))
      )
      if (
        orderedPairs.some(
          (agreement) =>
            agreement.reviewerProvider !== review.reviewAuthorProvider &&
            agreement.reviewerProvider !== review.lotAuthorProvider
        )
      )
        continue

      let reason: string
      if (!matchingDismissals.length) reason = 'écartement manquant'
      else if (!laterDismissals.length) reason = 'l’écartement doit suivre l’avis'
      else if (!matchingAgreements.length) reason = 'accord d’écartement manquant'
      else if (!orderedPairs.length) {
        const editedAfterAgreement = laterDismissals.some((dismissal) => {
          const comment = ownerComments.find((entry) => entry.id === dismissal.commentId)
          return (
            !!comment?.updatedAt &&
            matchingAgreements.some(
              (agreement) =>
                after(agreement, { createdAt: comment.createdAt, commentId: comment.id }) &&
                after(dismissal, agreement)
            )
          )
        })
        reason = editedAfterAgreement
          ? 'écartement modifié après l’accord, publier un nouvel accord'
          : 'l’écartement et l’accord doivent être publiés dans deux commentaires distincts et successifs'
      } else reason = 'le fournisseur de l’accord doit différer des deux auteurs'
      errors.push(
        `avis "${review.kind}" (#${review.commentId}) : bloquant ${id} non résolu (${reason})`
      )
    }
  }

  for (const control of requiredControls) {
    const latest = latestByKind.get(control)
    if (!latest) {
      errors.push(`avis "${control}" manquant sur le SHA ${headSha.slice(0, 7)}`)
      continue
    }

    if (control === 'relecture' && latest.lotAuthorProvider === latest.reviewAuthorProvider) {
      errors.push(
        `fournisseur identique entre auteur du lot et relecteur (${latest.reviewAuthorProvider})`
      )
    }
  }

  return { errors, latestByKind }
}
