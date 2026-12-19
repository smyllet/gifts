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

export function stripFencedCodeBlocks(body: string): string {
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

function stripMarkdownDecorators(line: string): string {
  return line
    .trim()
    .replace(/^#{1,6}\s+/, '')
    .replace(/[*_]+/g, '')
    .trim()
}

/**
 * Exact finding line format (A20):
 * `- <N°> — <gravité> — <fichier:ligne> — <scénario>`
 * Severity must appear strictly in the second field right after the finding ID.
 */
const FINDING_LINE_RE =
  /^-\s+(?:\*\*)?([A-Z]+\d+)(?:\*\*)?\s+[—–]\s+(?:\*\*)?(bloquant|à corriger|suggestion)(?:\*\*)?\s+[—–]\s+\S/i

export function parseReviewComment(comment: PullRequestComment): ParsedReview | null {
  const rawLines = comment.body.normalize('NFC').replace(/\r\n/g, '\n').split('\n')
  const firstNonEmptyIdx = rawLines.findIndex((l) => l.trim().length > 0)
  if (firstNonEmptyIdx === -1) return null

  const firstRaw = rawLines[firstNonEmptyIdx]
  if (/^(?:\t| {4})/.test(firstRaw)) return null

  const headerLines = rawLines.slice(firstNonEmptyIdx, firstNonEmptyIdx + 5).map((l) => l.trim())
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

  const bodyAfterHeader = stripFencedCodeBlocks(rawLines.slice(firstNonEmptyIdx + 5).join('\n'))
  const blockingIds: string[] = []
  for (const line of bodyAfterHeader.split('\n')) {
    const m = line.trim().match(FINDING_LINE_RE)
    if (m && m[2].toLowerCase() === 'bloquant') {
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

/**
 * A10, A15, A23: Detect owner comments that look like an attempted review (including wrapped in
 * fenced code blocks, bold labels, markdown headings, or 4-space indentation) while ignoring
 * reviews that explicitly belong to an older SHA.
 */
export function looksLikeMalformedReview(comment: PullRequestComment, headSha: string): boolean {
  if (parseReviewComment(comment) !== null) return false

  const lines = comment.body.normalize('NFC').replace(/\r\n/g, '\n').split('\n')

  const declaredShas: string[] = []
  let hasReviewCue = false

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (trimmed.startsWith('>')) continue
    const cleaned = stripMarkdownDecorators(trimmed)

    const shaMatch = cleaned.match(/^SHA\s*:\s*([0-9a-f]{40})\b/i)
    if (shaMatch) {
      declaredShas.push(shaMatch[1].toLowerCase())
    }

    if (/^(?:Avis|Bloquants)\s*:/i.test(cleaned)) {
      hasReviewCue = true
    }
  }

  if (!hasReviewCue) return false

  // Comments explicitly tied to an older SHA neither count nor block the current SHA
  if (declaredShas.length > 0 && !declaredShas.includes(headSha.toLowerCase())) {
    return false
  }

  return true
}

export function extractDismissals(comments: PullRequestComment[]): DismissalEntry[] {
  const results: DismissalEntry[] = []
  for (const c of comments) {
    const clean = stripFencedCodeBlocks(c.body.normalize('NFC'))
    for (const rawLine of clean.split('\n')) {
      if (/^(?:\t| {4})/.test(rawLine)) continue
      const trimmed = rawLine.trim()
      if (trimmed.startsWith('>')) continue
      const match = trimmed.match(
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
      const trimmed = rawLine.trim()
      if (trimmed.startsWith('>')) continue
      const match = trimmed.match(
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

  const isBlockingReviewResolved = (review: ParsedReview): boolean => {
    if (review.blockingIds.length !== review.bloquants) return false
    if (new Set(review.blockingIds).size !== review.blockingIds.length) return false
    if (review.bloquants === 0) return true

    return review.blockingIds.every((id) => {
      const hasDismissal = dismissals.some((d) => d.findingId === id)
      // A22: Agreement must come from a provider different from BOTH the finding's reviewer and the lot author
      const hasSecondAgreement = agreements.some(
        (a) =>
          a.findingId === id &&
          a.reviewerProvider !== review.reviewAuthorProvider &&
          a.reviewerProvider !== review.lotAuthorProvider
      )
      return hasDismissal && hasSecondAgreement
    })
  }

  const latestByKind = new Map<ReviewKind, ParsedReview>()
  const unresolvedBlockers: ParsedReview[] = []

  for (const review of parsedOwnerReviews) {
    latestByKind.set(review.kind, review)

    // A20: Header blocker count MUST match body blocking finding lines
    if (review.blockingIds.length !== review.bloquants) {
      errors.push(
        `avis "${review.kind}" (#${review.commentId}) incohérent : en-tête annonce ${review.bloquants} bloquant(s), corps en liste ${review.blockingIds.length}`
      )
      continue
    }

    if (new Set(review.blockingIds).size !== review.blockingIds.length) {
      errors.push(
        `avis "${review.kind}" (#${review.commentId}) comporte des identifiants de bloquants en double`
      )
      continue
    }

    if (review.bloquants > 0 && !isBlockingReviewResolved(review)) {
      unresolvedBlockers.push(review)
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

  for (const blocker of unresolvedBlockers) {
    errors.push(
      `avis "${blocker.kind}" (#${blocker.commentId}) sur ce SHA comporte ${blocker.bloquants} bloquant(s) non résolu(s)`
    )
  }

  return { errors, latestByKind }
}
