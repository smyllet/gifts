import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// Runs before any dependency is installed: only Node.js built-ins here.

const REGISTRY = 'https://ghcr.io'
const REPOSITORY = 'smyllet/gifts'
const VERSION_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

interface Credentials {
  user: string
  token: string
}

export interface ReleasePlan {
  version: string
  /** False when a newer version is already published: `latest` never moves back. */
  latest: boolean
}

export function versionFromTag(tag: string, packageVersion: string): string {
  const version = tag.slice(1)
  if (!tag.startsWith('v') || !VERSION_RE.test(version)) {
    throw new Error(`tag ${JSON.stringify(tag)} refusé : la forme attendue est vX.Y.Z`)
  }
  if (version !== packageVersion) {
    throw new Error(`tag ${tag} refusé : package.json indique la version ${packageVersion}`)
  }
  return version
}

function isNewer(version: string, other: string): boolean {
  const [left, right] = [version, other].map((value) => value.split('.').map(Number))
  const index = left.findIndex((part, position) => part !== right[position])
  return index >= 0 && left[index] > right[index]
}

function requestToken(scope: string, fetcher: typeof fetch, credentials?: Credentials) {
  const url = `${REGISTRY}/token?service=ghcr.io&scope=repository:${REPOSITORY}:${scope}`
  if (!credentials) return fetcher(url)
  const basic = Buffer.from(`${credentials.user}:${credentials.token}`).toString('base64')
  return fetcher(url, { headers: { authorization: `Basic ${basic}` } })
}

async function assertPrivate(fetcher: typeof fetch): Promise<void> {
  const { status } = await requestToken('pull', fetcher)
  if (status === 200) {
    throw new Error(`le paquet ${REPOSITORY} est public, alors que l'image doit rester privée`)
  }
  if (status !== 401 && status !== 403) {
    throw new Error(`visibilité du paquet ${REPOSITORY} inconnue (HTTP ${status})`)
  }
}

/** An absent package is an error too: created by a workflow, it could be public. */
async function fetchPublishedTags(
  credentials: Credentials,
  fetcher: typeof fetch
): Promise<string[]> {
  const unavailable = (status: number) =>
    new Error(
      `paquet ${REPOSITORY} absent ou inaccessible (HTTP ${status}) : voir « Publication » dans docs/deployment.md`
    )
  const auth = await requestToken('pull,push', fetcher, credentials)
  if (!auth.ok) throw unavailable(auth.status)
  const { token } = (await auth.json()) as { token?: string }

  const tags: string[] = []
  let next: string | undefined = `/v2/${REPOSITORY}/tags/list?n=100`
  while (next) {
    const response: Response = await fetcher(`${REGISTRY}${next}`, {
      headers: { authorization: `Bearer ${token}` },
    })
    if (!response.ok) throw unavailable(response.status)
    const page = (await response.json()) as { tags?: unknown }
    if (!Array.isArray(page.tags)) throw new Error('liste des versions publiées illisible')
    tags.push(...page.tags)

    const link = response.headers.get('link')
    next = link?.match(/^<(\/v2\/[^>]+)>;\s*rel="next"$/)?.[1]
    if (link && !next) throw new Error('suite de la liste des versions publiées illisible')
  }
  return tags
}

export async function planRelease(
  version: string,
  credentials: Credentials,
  fetcher: typeof fetch = fetch
): Promise<ReleasePlan> {
  await assertPrivate(fetcher)
  const tags = await fetchPublishedTags(credentials, fetcher)
  if (tags.includes(version)) {
    throw new Error(`version ${version} déjà publiée : elle n'est jamais remplacée`)
  }
  const published = tags.filter((tag) => VERSION_RE.test(tag))
  return { version, latest: published.every((other) => isNewer(version, other)) }
}

function assertCommitOnMain(): void {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', 'HEAD', 'refs/remotes/origin/main'], {
      stdio: 'ignore',
    })
  } catch {
    throw new Error('tag refusé : son commit est absent de main')
  }
}

async function main(command: string | undefined, env: NodeJS.ProcessEnv): Promise<void> {
  const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
  const version = versionFromTag(env.GITHUB_REF_NAME ?? '', manifest.version)

  if (command === 'check-tag') {
    assertCommitOnMain()
    console.log(`Version ${version} : tag accepté`)
    return
  }
  if (command === 'plan') {
    const { GITHUB_ACTOR: user, GITHUB_TOKEN: token, GITHUB_OUTPUT: output } = env
    if (!user || !token || !output) {
      throw new Error('GITHUB_ACTOR, GITHUB_TOKEN et GITHUB_OUTPUT sont nécessaires')
    }
    const { latest } = await planRelease(version, { user, token })
    const image = `${new URL(REGISTRY).host}/${REPOSITORY}`
    appendFileSync(output, `image=${image}\nversion=${version}\nlatest=${latest}\n`)
    console.log(`Version ${version} à publier, latest ${latest ? 'déplacé' : 'inchangé'}`)
    return
  }
  throw new Error('Usage : node scripts/gates/image_release.ts check-tag|plan')
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await main(process.argv[2], process.env)
  } catch (error) {
    console.error(`Publication refusée : ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
