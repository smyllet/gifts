import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// Runs before any dependency is installed: only Node.js built-ins here.

const REGISTRY = 'https://ghcr.io'
const REPOSITORY = 'smyllet/gifts'
const TAGS_PATH = `/v2/${REPOSITORY}/tags/list`
const MAX_PAGES = 100
const TAG_RE = /^\w[\w.-]{0,127}$/
const VERSION_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

interface Credentials {
  user: string
  token: string
}

export interface ReleasePlan {
  version: string
  /** False when a newer version is published or tagged: `latest` never moves back. */
  latest: boolean
}

export function versionFromTag(tag: string, packageVersion: string): string {
  const version = tag.slice(1)
  if (!tag.startsWith('v') || !VERSION_RE.test(version)) {
    throw new Error(`tag ${JSON.stringify(tag)} refusé : la forme attendue est vX.Y.Z`)
  }
  if (version !== packageVersion) {
    throw new Error(
      `tag ${tag} refusé : package.json indique la version ${JSON.stringify(packageVersion)}`
    )
  }
  return version
}

function isNewer(version: string, other: string): boolean {
  const [left, right] = [version, other].map((value) => value.split('.').map(BigInt))
  const index = left.findIndex((part, position) => part !== right[position])
  return index >= 0 && left[index] > right[index]
}

const unexpected = (what: string) =>
  new Error(`réponse inattendue du registre pour ${REPOSITORY} : ${what}`)

function request(path: string, authorization: string, fetcher: typeof fetch): Promise<Response> {
  return fetcher(`${REGISTRY}${path}`, {
    headers: {
      authorization,
      accept: [
        'application/json',
        'application/vnd.oci.image.index.v1+json',
        'application/vnd.oci.image.manifest.v1+json',
        'application/vnd.docker.distribution.manifest.list.v2+json',
        'application/vnd.docker.distribution.manifest.v2+json',
      ].join(', '),
    },
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  })
}

/** The registry says that it does not know this name or manifest. A bare 404 proves nothing. */
async function isUnknown(response: Response, codes: string[]): Promise<boolean> {
  if (response.status !== 404) return false
  const body = (await response.json().catch(() => null)) as { errors?: unknown } | null
  const errors = body?.errors
  return Array.isArray(errors) && errors.length === 1 && codes.includes(errors[0]?.code)
}

async function fetchToken({ user, token }: Credentials, fetcher: typeof fetch): Promise<string> {
  const basic = Buffer.from(`${user}:${token}`).toString('base64')
  const response = await request(
    `/token?service=ghcr.io&scope=repository:${REPOSITORY}:pull,push`,
    `Basic ${basic}`,
    fetcher
  )
  if (response.status !== 200) throw unexpected(`jeton, HTTP ${response.status}`)
  const body = (await response.json()) as { token?: unknown } | null
  if (typeof body?.token !== 'string' || !body.token) throw unexpected('jeton absent')
  return body.token
}

/** Path of the next page, which can only be another page of this list. */
function nextPage(link: string | null): string | undefined {
  if (link === null) return undefined
  const target = link.match(/^<([^<>]+)>;\s*rel="?next"?$/)?.[1]
  const url = target && URL.canParse(target, REGISTRY) ? new URL(target, REGISTRY) : undefined
  if (url?.origin !== REGISTRY || url.pathname !== TAGS_PATH) throw unexpected('page suivante')
  return `${url.pathname}${url.search}`
}

async function fetchPublishedTags(
  authorization: string,
  fetcher: typeof fetch
): Promise<{ tags: string[]; absent: boolean }> {
  const tags: string[] = []
  let path: string | undefined = `${TAGS_PATH}?n=100`
  for (let page = 0; path; page++) {
    if (page === MAX_PAGES) throw unexpected(`plus de ${MAX_PAGES} pages`)
    const response = await request(path, authorization, fetcher)
    if (page === 0 && (await isUnknown(response, ['NAME_UNKNOWN']))) return { tags, absent: true }
    if (response.status !== 200) throw unexpected(`liste des versions, HTTP ${response.status}`)

    const body = (await response.json()) as { name?: unknown; tags?: unknown } | null
    if (body?.name !== REPOSITORY || !Array.isArray(body.tags)) {
      throw unexpected('liste des versions illisible')
    }
    for (const tag of body.tags) {
      if (typeof tag !== 'string' || !TAG_RE.test(tag)) throw unexpected('version illisible')
      tags.push(tag)
    }
    path = nextPage(response.headers.get('link'))
  }
  return { tags, absent: false }
}

/** Tags of the remote as they are now: the clone may be older than the last tag. */
export function readGitTags(directory = '.'): string[] {
  try {
    const refs = execFileSync('git', ['ls-remote', '--tags', '--refs', 'origin'], {
      cwd: directory,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 30_000,
    })
    return Array.from(refs.matchAll(/\trefs\/tags\/(.+)$/gm), ([, tag]) => tag)
  } catch {
    throw new Error('lecture impossible des tags du dépôt')
  }
}

export async function planRelease(
  version: string,
  credentials: Credentials,
  fetcher: typeof fetch = fetch,
  gitTags: () => string[] = readGitTags
): Promise<ReleasePlan> {
  const alreadyPublished = new Error(
    `version ${version} déjà publiée : elle n'est jamais remplacée`
  )
  const authorization = `Bearer ${await fetchToken(credentials, fetcher)}`
  const { tags, absent } = await fetchPublishedTags(authorization, fetcher)
  if (tags.includes(version)) throw alreadyPublished

  // The list alone could be late or incomplete: ask for the version itself
  const manifest = await request(`/v2/${REPOSITORY}/manifests/${version}`, authorization, fetcher)
  if (manifest.status === 200) throw alreadyPublished
  const codes = absent ? ['NAME_UNKNOWN', 'MANIFEST_UNKNOWN'] : ['MANIFEST_UNKNOWN']
  if (!(await isUnknown(manifest, codes))) {
    throw unexpected(`version ${version}, HTTP ${manifest.status}`)
  }

  // The list of the registry can be late, and miss the version that `latest` points to.
  // Any published version had a Git tag.
  const inGit = gitTags()
  if (!inGit.includes(`v${version}`)) throw new Error(`tags du dépôt : v${version} est absent`)
  const tagged = inGit.filter((tag) => tag.startsWith('v')).map((tag) => tag.slice(1))
  const others = [...tags, ...tagged].filter((tag) => VERSION_RE.test(tag) && tag !== version)
  return { version, latest: others.every((other) => isNewer(version, other)) }
}

/** One line whatever the message holds: a line starting with `::` is a command for GitHub Actions. */
function onOneLine(message: string): string {
  return message.replace(
    /[\p{Cc}\u2028\u2029]/gu,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`
  )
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
    const message = error instanceof Error ? error.message : String(error)
    console.error(`Publication refusée : ${onOneLine(message)}`)
    process.exitCode = 1
  }
}
