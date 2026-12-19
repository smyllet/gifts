export const EXPECTED_CI_JOBS = ['lint', 'test', 'browser', 'criteria', 'docker'] as const
export const VALID_PROVIDERS = ['Anthropic', 'Google', 'OpenAI'] as const
export type ProviderName = (typeof VALID_PROVIDERS)[number]

export type ReviewKind = 'relecture' | 'attaque' | 'visuel'

export const CONTROL_SCRIPT_NAMES = new Set([
  'lint',
  'typecheck',
  'test',
  'check',
  'check:criteria',
  'gates',
])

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
  updatedAt?: string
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
  unreadableLines: string[]
  createdAt: string
}

export interface DismissalEntry {
  findingId: string
  sha: string
  reason: string
  commentId: number
  createdAt: string
}

export interface DismissalAgreement {
  findingId: string
  sha: string
  reviewerProvider: ProviderName
  commentId: number
  createdAt: string
}

export interface WeakeningFinding {
  message: string
  file?: string
  criterion?: string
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
  isSplitPr: boolean
  isGateChangePr: boolean
  gates: GateResult[]
}
