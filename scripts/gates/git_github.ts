import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { CheckRun, PullRequestComment, PullRequestData, PullRequestFile } from './types.ts'
import { isCodeFile, isCriteriaDocFile, isSpecFile } from './weakenings.ts'

const GH_MAX_BUFFER = 50 * 1024 * 1024

export function ghApiJson<T>(endpoint: string): T {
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

function gitShow(ref: string, path: string, cwd?: string): string | null {
  try {
    return execFileSync('git', ['show', `${ref}:${path}`], {
      cwd,
      encoding: 'utf8',
      maxBuffer: GH_MAX_BUFFER,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch {
    return null
  }
}

function listLocalGateFiles(rootDir: string): string[] {
  const files: string[] = []
  for (const single of ['scripts/gates.ts', 'scripts/check_criteria.ts']) {
    try {
      if (statSync(join(rootDir, single)).isFile()) {
        files.push(single)
      }
    } catch {
      // missing locally
    }
  }

  function walkDir(dir: string) {
    let entries: string[]
    try {
      entries = readdirSync(dir)
    } catch {
      return
    }
    for (const entry of entries.sort()) {
      const full = join(dir, entry)
      const stat = statSync(full)
      if (stat.isDirectory()) {
        walkDir(full)
      } else if (stat.isFile()) {
        files.push(relative(rootDir, full).replace(/\\/g, '/'))
      }
    }
  }

  walkDir(join(rootDir, 'scripts/gates'))
  return files.sort()
}

export interface VerifyOriginMainOptions {
  fetch?: boolean
  log?: (msg: string) => void
}

/**
 * A12 & A26: Verify the running gate scripts (`scripts/gates.ts`, `scripts/gates/**`,
 * `scripts/check_criteria.ts`) match `origin/<defaultBranch>`.
 * Missing `origin/<defaultBranch>` ref is a hard failure — never treated as L01 bootstrap.
 * Bootstrap applies ONLY when `refs/remotes/origin/<defaultBranch>` exists and does not yet
 * contain `scripts/gates.ts`.
 */
export function verifyOriginMainGateFiles(
  rootDir: string,
  defaultBranch: string,
  options: VerifyOriginMainOptions = {}
): { bootstrapped: boolean } {
  const shouldFetch = options.fetch ?? true
  const log = options.log ?? ((msg: string) => console.log(msg))

  if (shouldFetch) {
    execFileSync('git', ['fetch', 'origin', defaultBranch], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  }

  const originRef = `refs/remotes/origin/${defaultBranch}`
  let originSha: string
  try {
    originSha = execFileSync('git', ['rev-parse', '--verify', '--quiet', originRef], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
  } catch {
    throw new Error(
      `référence origin/${defaultBranch} absente localement ; impossible de vérifier le code des portes (récupérez la branche ${defaultBranch} de origin).`
    )
  }

  if (!originSha) {
    throw new Error(
      `référence origin/${defaultBranch} absente localement ; impossible de vérifier le code des portes.`
    )
  }

  // Distinguish "ref exists, scripts/gates.ts absent in tree" (L01 bootstrap) from "ref missing"
  const gatesEntry = execFileSync(
    'git',
    ['ls-tree', '--name-only', originSha, '--', 'scripts/gates.ts'],
    {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  ).trim()

  if (!gatesEntry) {
    log(
      `[amorçage L01] origin/${defaultBranch} ne contient pas encore scripts/gates.ts : exécution avec la version locale de la PR.`
    )
    return { bootstrapped: true }
  }

  const originFilesRaw = execFileSync(
    'git',
    [
      'ls-tree',
      '-r',
      '--name-only',
      originSha,
      '--',
      'scripts/gates.ts',
      'scripts/gates',
      'scripts/check_criteria.ts',
    ],
    {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  ).trim()

  const originFiles = originFilesRaw ? originFilesRaw.split('\n').filter(Boolean).sort() : []
  const localFiles = listLocalGateFiles(rootDir)

  if (
    originFiles.length !== localFiles.length ||
    originFiles.some((f, idx) => f !== localFiles[idx])
  ) {
    throw new Error(
      `le code des portes exécuté ne correspond pas à origin/${defaultBranch} (liste des fichiers divergente). Lancez pnpm gates depuis un checkout à jour de origin/${defaultBranch}.`
    )
  }

  for (const relPath of originFiles) {
    const originContent = gitShow(originSha, relPath, rootDir)
    const localContent = readFileSync(join(rootDir, relPath), 'utf8')
    if (originContent === null || originContent !== localContent) {
      throw new Error(
        `le code des portes exécuté (${relPath}) ne correspond pas à origin/${defaultBranch}. Lancez pnpm gates depuis un checkout à jour de origin/${defaultBranch}.`
      )
    }
  }

  return { bootstrapped: false }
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

function shouldLoadFileContents(filename: string, previousFilename?: string): boolean {
  const check = (name: string) =>
    isCodeFile(name) ||
    isSpecFile(name) ||
    isCriteriaDocFile(name) ||
    name === 'package.json' ||
    name === 'adonisrc.ts' ||
    name === 'docs/roadmap.md' ||
    /^\.github\/workflows\/.+/.test(name)

  return check(filename) || (previousFilename ? check(previousFilename) : false)
}

export function fetchPullRequestData(prNumber: number): PullRequestData {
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
    updated_at: string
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
      updatedAt: c.updated_at,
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

  // Fetch base and head SHAs into local git so full file contents are read reliably (R10)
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
    if (shouldLoadFileContents(f.filename, f.previous_filename)) {
      file.baseContent =
        f.status === 'added'
          ? ''
          : (gitShow(pr.base.sha, f.previous_filename ?? f.filename) ?? undefined)
      file.headContent =
        f.status === 'removed' ? '' : (gitShow(pr.head.sha, f.filename) ?? undefined)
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
