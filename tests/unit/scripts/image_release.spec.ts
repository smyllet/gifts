import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from '@japa/runner'
import { parse } from 'yaml'
import { planRelease, versionFromTag } from '../../../scripts/gates/image_release.ts'

const SCRIPT = fileURLToPath(new URL('../../../scripts/gates/image_release.ts', import.meta.url))
const CREDENTIALS = { user: 'someone', token: 'fictional-token' }

function workflow(name: string) {
  return parse(readFileSync(new URL(`../../../.github/workflows/${name}`, import.meta.url), 'utf8'))
}

interface FakeRegistry {
  pages?: unknown[]
  isPublic?: boolean
  anonymousStatus?: number
  tokenStatus?: number
  tagsStatus?: number
}

/** Answers like ghcr.io: a token endpoint, then a paginated list of tags. */
function fakeRegistry({
  pages = [[]],
  isPublic = false,
  anonymousStatus = isPublic ? 200 : 403,
  tokenStatus = 200,
  tagsStatus = 200,
}: FakeRegistry): typeof fetch {
  return async (input, init) => {
    const url = new URL(String(input))
    const authorization = new Headers(init?.headers).get('authorization')
    if (url.pathname === '/token') {
      const status = authorization ? tokenStatus : anonymousStatus
      return Response.json(status === 200 ? { token: 'registry-token' } : {}, { status })
    }
    if (url.pathname !== '/v2/smyllet/gifts/tags/list' || authorization !== 'Bearer registry-token')
      return Response.json({}, { status: 401 })
    const page = Number(url.searchParams.get('page') ?? 0)
    const next = `</v2/smyllet/gifts/tags/list?page=${page + 1}>; rel="next"`
    return Response.json(
      { name: 'smyllet/gifts', tags: pages[page] },
      { status: tagsStatus, headers: page + 1 < pages.length ? { link: next } : {} }
    )
  }
}

test.group('Image release', () => {
  test('accepts only a vX.Y.Z tag equal to the package version', ({ assert }) => {
    assert.equal(versionFromTag('v1.20.3', '1.20.3'), '1.20.3')
    assert.throws(() => versionFromTag('v1.2.4', '1.2.3'), /1\.2\.3/)
    const malformed = [
      '1.2.3',
      'v1.2',
      'v1.2.3.4',
      'v01.2.3',
      'v1.2.3-rc.1',
      'v1.2.3+build',
      'V1.2.3',
      'v1.2.3\n',
      'v1.2.3;id',
      'v$(id)',
      '',
    ]
    for (const tag of malformed) {
      // The package version matches, so only the format can refuse
      assert.throws(() => versionFromTag(tag, tag.replace(/^v/i, '')), /vX\.Y\.Z/)
    }
  })

  test('publishes a new version, and moves latest only forward', async ({ assert }) => {
    const plan = (version: string, ...pages: string[][]) =>
      planRelease(version, CREDENTIALS, fakeRegistry({ pages }))

    assert.deepEqual(await plan('0.1.0', ['setup']), { version: '0.1.0', latest: true })
    assert.deepEqual(await plan('1.10.0', ['1.9.0', 'latest']), { version: '1.10.0', latest: true })
    assert.deepEqual(await plan('1.9.1', ['1.9.0', '1.10.0', 'latest']), {
      version: '1.9.1',
      latest: false,
    })
    // The newer version is on the second page
    assert.deepEqual(await plan('1.9.1', ['1.9.0'], ['2.0.0']), { version: '1.9.1', latest: false })
  })

  test('never replaces a published version', async ({ assert }) => {
    const plan = (pages: string[][]) => planRelease('1.2.3', CREDENTIALS, fakeRegistry({ pages }))
    await assert.rejects(() => plan([['1.2.3']]), /déjà publiée/)
    await assert.rejects(() => plan([['1.2.2'], ['1.2.3', 'latest']]), /déjà publiée/)
  })

  test('refuses to publish when the package is public, absent or unreadable', async ({
    assert,
  }) => {
    const plan = (registry: FakeRegistry) =>
      planRelease('1.2.3', CREDENTIALS, fakeRegistry(registry))
    await assert.rejects(() => plan({ isPublic: true }), /public/)
    await assert.rejects(() => plan({ anonymousStatus: 500 }), /500/)
    await assert.rejects(() => plan({ tokenStatus: 403 }), /403/)
    await assert.rejects(() => plan({ tagsStatus: 404 }), /404/)
    await assert.rejects(() => plan({ tagsStatus: 500 }), /500/)
    await assert.rejects(() => plan({ pages: [null] }), /illisible/)
  })

  test('check-tag refuses a wrong tag and a commit absent from main', ({ assert, cleanup }) => {
    const directory = mkdtempSync(join(tmpdir(), 'gifts-release-'))
    cleanup(() => rmSync(directory, { recursive: true, force: true }))
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.test', ...args], {
        cwd: directory,
        stdio: 'pipe',
      })
    const checkTag = (tag: string) =>
      spawnSync(process.execPath, [SCRIPT, 'check-tag'], {
        cwd: directory,
        encoding: 'utf8',
        env: { PATH: process.env.PATH, GITHUB_REF_NAME: tag },
      })

    git('init', '-q')
    writeFileSync(join(directory, 'package.json'), '{"version":"1.2.3"}')
    git('add', '.')
    git('commit', '-q', '--no-gpg-sign', '-m', 'on main')

    const withoutMain = checkTag('v1.2.3')
    assert.equal(withoutMain.status, 1)

    git('update-ref', 'refs/remotes/origin/main', 'HEAD')
    const accepted = checkTag('v1.2.3')
    assert.equal(accepted.status, 0, accepted.stderr)
    for (const tag of ['v1.2.4', 'v1.2', '']) assert.equal(checkTag(tag).status, 1, tag)

    git('commit', '-q', '--no-gpg-sign', '--allow-empty', '-m', 'outside main')
    const outside = checkTag('v1.2.3')
    assert.equal(outside.status, 1)
    assert.include(outside.stderr, 'main')
  })

  test('the publish workflow runs on tags only and lets one job write packages', ({ assert }) => {
    const publish = workflow('publish.yml')
    assert.deepEqual(publish.on, { push: { tags: ['v*'] } })
    assert.deepEqual(publish.permissions, {})
    assert.deepEqual(
      Object.fromEntries(
        Object.entries<{ permissions: unknown }>(publish.jobs).map(([id, job]) => [
          id,
          job.permissions,
        ])
      ),
      {
        check: { contents: 'read' },
        ci: { contents: 'read' },
        publish: { contents: 'read', packages: 'write' },
      }
    )
    assert.equal(publish.jobs.ci.uses, './.github/workflows/ci.yml')
    assert.equal(publish.jobs.ci.needs, 'check')
    assert.deepEqual(publish.jobs.publish.needs, ['check', 'ci'])
    assert.deepEqual(publish.jobs.publish.concurrency, {
      'group': 'publish-image',
      'queue': 'max',
      'cancel-in-progress': false,
    })
  })

  test('the publish workflow pins its actions and keeps expressions out of scripts', ({
    assert,
  }) => {
    const { jobs } = workflow('publish.yml')
    const steps = [...jobs.check.steps, ...jobs.publish.steps]
    for (const step of steps) {
      if (step.uses) assert.match(step.uses, /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/)
      assert.notInclude(step.run ?? '', '${{')
    }
    const publishing: string[] = jobs.publish.steps.map((step: { run?: string }) => step.run ?? '')
    const position = (text: string) => publishing.findIndex((run) => run.includes(text))
    assert.isAbove(position('docker build'), -1)
    assert.isAbove(position('pnpm test docker'), position('docker build'))
    assert.isAbove(position('image_release.ts plan'), position('pnpm test docker'))
    assert.isAbove(position('docker push'), position('image_release.ts plan'))
  })
})
