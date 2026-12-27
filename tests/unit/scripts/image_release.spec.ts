import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from '@japa/runner'
import { parse } from 'yaml'
import { planRelease, readGitTags, versionFromTag } from '../../../scripts/gates/image_release.ts'

const SCRIPT = fileURLToPath(new URL('../../../scripts/gates/image_release.ts', import.meta.url))
const CREDENTIALS = { user: 'someone', token: 'fictional-token' }

interface Step {
  id?: string
  uses?: string
  run?: string
  env?: Record<string, string>
  with?: Record<string, unknown>
}

function workflow(name: string) {
  return parse(readFileSync(new URL(`../../../.github/workflows/${name}`, import.meta.url), 'utf8'))
}

type Answer = { status?: number; body?: unknown; link?: string }

const NAME = 'smyllet/gifts'
const UNKNOWN_NAME = { status: 404, body: { errors: [{ code: 'NAME_UNKNOWN' }] } }
const UNKNOWN_MANIFEST = { status: 404, body: { errors: [{ code: 'MANIFEST_UNKNOWN' }] } }
const next = (query: string) => `</v2/${NAME}/tags/list?${query}>; rel="next"`

interface FakeRegistry {
  tags?: unknown
  token?: Answer
  /** Answers to the successive pages; the last one repeats. */
  pages?: Answer[]
  manifest?: Answer
  /** Tags of the Git repository; by default, only the one being published. */
  gitTags?: string[]
}

/** Answers like ghcr.io: a token, the pages of the tag list, then the manifest of the version. */
function fakeRegistry(registry: FakeRegistry, requests: string[] = []): typeof fetch {
  const {
    token = { body: { token: 'registry-token' } },
    pages = [{ body: { name: NAME, tags: registry.tags } }],
    manifest = UNKNOWN_MANIFEST,
  } = registry
  let page = 0
  return async (input, init) => {
    const url = new URL(String(input))
    requests.push(url.href)
    const authorization = new Headers(init?.headers).get('authorization')
    let answer: Answer
    if (url.pathname === '/token') {
      const basic = Buffer.from('someone:fictional-token').toString('base64')
      answer = authorization === `Basic ${basic}` ? token : { status: 403 }
    } else if (url.origin !== 'https://ghcr.io' || authorization !== 'Bearer registry-token') {
      answer = { status: 401 }
    } else if (url.pathname === `/v2/${NAME}/tags/list`) {
      answer = pages[Math.min(page++, pages.length - 1)]
    } else {
      answer = manifest
    }
    return Response.json(answer.body ?? {}, {
      status: answer.status ?? 200,
      headers: answer.link ? { link: answer.link } : {},
    })
  }
}

const plan = (version: string, registry: FakeRegistry, requests?: string[]) =>
  planRelease(
    version,
    CREDENTIALS,
    fakeRegistry(registry, requests),
    () => registry.gitTags ?? [`v${version}`]
  )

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
    const cases = [
      ['0.1.0', ['setup'], true],
      ['1.10.0', ['1.9.0', 'latest'], true],
      ['1.9.1', ['1.9.0', '1.10.0', 'latest'], false],
      ['1.9.1', ['2.0.0', '1.9.0'], false],
      // Number() would round both to the same value
      ['9007199254740992.1.0', ['9007199254740993.0.0'], false],
      ['9007199254740993.0.0', ['9007199254740992.1.0'], true],
    ] as const
    for (const [version, tags, latest] of cases)
      assert.deepEqual(await plan(version, { tags }), { version, latest })

    // The newer version is on the second page
    const pages = [
      { body: { name: NAME, tags: ['1.9.0'] }, link: next('last=1.9.0&n=100') },
      { body: { name: NAME, tags: ['2.0.0'] } },
    ]
    assert.deepEqual(await plan('1.9.1', { pages }), { version: '1.9.1', latest: false })
  })

  test('keeps latest when Git knows a newer version that the registry does not list', async ({
    assert,
  }) => {
    // The list is out of date: 2.0.0 is published
    const tags = ['1.0.0', 'latest']
    const cases = [
      [['v1.0.0', 'v1.1.0', 'v2.0.0'], false],
      [['v1.1.0', 'v9007199254740993.0.0'], false],
      [['v1.0.0', 'v1.1.0'], true],
      [['v1.1.0', 'v2.0.0-rc.1', '2.0.0', 'v2', 'x2.0.0', 'notes'], true],
    ] as const
    for (const [gitTags, latest] of cases) {
      const release = await plan('1.1.0', { tags, gitTags: [...gitTags] })
      assert.deepEqual(release, { version: '1.1.0', latest }, gitTags.join())
    }
    const absent = { pages: [UNKNOWN_NAME], gitTags: ['v1.1.0', 'v2.0.0'] }
    assert.deepEqual(await plan('1.1.0', absent), { version: '1.1.0', latest: false })

    // The tag being published is always there: without it, the list is wrong
    for (const gitTags of [[], ['v1.0.0']])
      await assert.rejects(() => plan('1.1.0', { tags, gitTags }), /tags du dépôt/)
  })

  test('reads the tags from the remote, and refuses when it cannot', ({ assert, cleanup }) => {
    const directory = mkdtempSync(join(tmpdir(), 'gifts-release-'))
    cleanup(() => rmSync(directory, { recursive: true, force: true }))
    const remote = join(directory, 'remote')
    const local = join(directory, 'local')
    const git = (cwd: string, ...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.test', ...args], {
        cwd,
        stdio: 'pipe',
      })
    git(directory, 'init', '-q', remote)
    git(remote, 'commit', '-q', '--no-gpg-sign', '--allow-empty', '-m', 'first')
    git(directory, 'clone', '-q', remote, local)
    // Added after the clone, like a tag pushed while the CI was running
    git(remote, 'tag', '--no-sign', 'v1.0.0')
    git(remote, 'tag', '--no-sign', '-a', '-m', 'annotated', 'v2.0.0')
    git(local, 'tag', '--no-sign', 'v3.0.0')
    assert.deepEqual(readGitTags(local), ['v1.0.0', 'v2.0.0'])

    rmSync(remote, { recursive: true })
    assert.throws(() => readGitTags(local), /tags du dépôt/)
  })

  test('never replaces a published version', async ({ assert }) => {
    const pages = [
      { body: { name: NAME, tags: ['1.2.2'] }, link: next('last=1.2.2&n=100') },
      { body: { name: NAME, tags: ['1.2.3', 'latest'] } },
    ]
    await assert.rejects(() => plan('1.2.3', { tags: ['1.2.3'] }), /déjà publiée/)
    await assert.rejects(() => plan('1.2.3', { pages }), /déjà publiée/)
    // Missing from the list, but its manifest exists
    await assert.rejects(() => plan('1.2.3', { tags: [], manifest: {} }), /déjà publiée/)
  })

  test('takes a package for absent only when the registry says so', async ({ assert }) => {
    // ghcr.io answers MANIFEST_UNKNOWN for the manifest of an unknown name
    for (const manifest of [UNKNOWN_MANIFEST, UNKNOWN_NAME]) {
      const absent = { pages: [UNKNOWN_NAME], manifest }
      assert.deepEqual(await plan('0.1.0', absent), { version: '0.1.0', latest: true })
    }
    // The list knows the package, the manifest does not: one of them is wrong
    await assert.rejects(() => plan('0.1.0', { tags: [], manifest: UNKNOWN_NAME }), /registre/)

    const doubtful: Answer[] = [
      { status: 404 },
      { status: 404, body: { errors: [] } },
      { status: 404, body: { errors: [{ code: 'DENIED' }] } },
      { status: 404, body: { errors: [{ code: 'NAME_UNKNOWN' }, { code: 'DENIED' }] } },
      { ...UNKNOWN_NAME, status: 403 },
      { ...UNKNOWN_NAME, status: 500 },
      { ...UNKNOWN_NAME, status: 200 },
    ]
    for (const answer of doubtful) {
      await assert.rejects(
        () => plan('0.1.0', { pages: [answer], manifest: UNKNOWN_NAME }),
        /registre/
      )
      await assert.rejects(
        () => plan('0.1.0', { pages: [UNKNOWN_NAME], manifest: answer }),
        /registre|déjà publiée/
      )
      await assert.rejects(
        () => plan('0.1.0', { tags: [], manifest: answer }),
        /registre|déjà publiée/
      )
    }
    // The package disappears between two pages
    const vanishing = [
      { body: { name: NAME, tags: ['2.0.0'] }, link: next('last=2.0.0&n=100') },
      UNKNOWN_NAME,
    ]
    await assert.rejects(
      () => plan('0.1.0', { pages: vanishing, manifest: UNKNOWN_NAME }),
      /registre/
    )
  })

  test('refuses any answer that is not a complete list of this package', async ({ assert }) => {
    const answers: Answer[] = [
      ...[201, 206, 401, 403, 429, 500].map((status) => ({
        status,
        body: { name: NAME, tags: [] },
      })),
      { body: { tags: [] } },
      { body: { name: 'smyllet/other', tags: [] } },
      { body: null },
      ...[undefined, null, 'latest', [null], [1], [''], ['1.2.3\n'], [['1.2.3']]].map((tags) => ({
        body: { name: NAME, tags },
      })),
    ]
    for (const answer of answers)
      await assert.rejects(() => plan('1.2.3', { pages: [answer] }), /registre/)

    for (const token of [{ status: 403 }, { status: 206, body: { token: 'registry-token' } }, {}])
      await assert.rejects(() => plan('1.2.3', { tags: [], token }), /registre/)
  })

  test('follows only the next page of this list, a bounded number of times', async ({ assert }) => {
    const links = [
      '<https://registry.example.test/v2/smyllet/gifts/tags/list?n=1>; rel="next"',
      '<//registry.example.test/v2/smyllet/gifts/tags/list?n=1>; rel="next"',
      '</v2/smyllet/other/tags/list?n=1>; rel="next"',
      '</v2/smyllet/gifts/tags/list/../../../other/tags/list?n=1>; rel="next"',
      '</v2/smyllet/gifts/tags/list?n=1>; rel="last"',
      `${next('n=1')}, ${next('n=2')}`,
      'nonsense',
    ]
    for (const link of links) {
      const requests: string[] = []
      const pages = [{ body: { name: NAME, tags: [] }, link }, { body: { name: NAME, tags: [] } }]
      await assert.rejects(() => plan('1.2.3', { pages }, requests), /registre/)
      assert.lengthOf(requests, 2, link)
    }

    const requests: string[] = []
    const loop = [{ body: { name: NAME, tags: [] }, link: next('n=1') }]
    await assert.rejects(() => plan('1.2.3', { pages: loop }, requests), /pages/)
    assert.isBelow(requests.length, 200)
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

    // A line that starts with `::` is a command for GitHub Actions
    writeFileSync(join(directory, 'package.json'), '{"version":"1.2.3\\n::error::forged"}')
    const forged = checkTag('v1.2.3')
    assert.equal(forged.status, 1)
    assert.notMatch(forged.stdout + forged.stderr, /^\s*::/m)
    writeFileSync(join(directory, 'package.json'), '?\n::error::forged')
    assert.notMatch(checkTag('v1.2.3').stderr, /^\s*::/m)
    git('checkout', '-q', '--', 'package.json')

    git('commit', '-q', '--no-gpg-sign', '--allow-empty', '-m', 'outside main')
    const outside = checkTag('v1.2.3')
    assert.equal(outside.status, 1)
    assert.include(outside.stderr, 'main')
  })

  test('the publish workflow gives each job its rights, and stops at the first failure', ({
    assert,
  }) => {
    const { jobs, ...settings } = workflow('publish.yml')
    assert.deepEqual(settings, {
      name: 'Publish image',
      on: { push: { tags: ['v*'] } },
      permissions: {},
      defaults: { run: { shell: 'bash' } },
    })
    // Complete settings: an added `if` or `continue-on-error` must show here
    const jobSettings = Object.fromEntries(
      Object.entries<Record<string, unknown>>(jobs).map(([id, { steps, ...rest }]) => [id, rest])
    )
    const read = { contents: 'read' }
    assert.deepEqual(jobSettings, {
      check: {
        'name': 'check tag',
        'if': "github.repository == 'smyllet/gifts'",
        'runs-on': 'ubuntu-latest',
        'permissions': read,
      },
      ci: { name: 'ci', needs: 'check', permissions: read, uses: './.github/workflows/ci.yml' },
      build: {
        'name': 'build image',
        'needs': 'check',
        'runs-on': 'ubuntu-latest',
        'permissions': read,
        'outputs': {
          'artifact-id': '${{ steps.upload.outputs.artifact-id }}',
          'sha256': '${{ steps.image.outputs.sha256 }}',
        },
      },
      try: {
        'name': 'try image',
        'needs': 'build',
        'runs-on': 'ubuntu-latest',
        'permissions': read,
      },
      publish: {
        'name': 'publish',
        'needs': ['ci', 'build', 'try'],
        'runs-on': 'ubuntu-latest',
        'permissions': { contents: 'read', packages: 'write' },
        'concurrency': { 'group': 'publish-image', 'queue': 'max', 'cancel-in-progress': false },
      },
    })
    const steps = [jobs.check, jobs.build, jobs.try, jobs.publish].flatMap((job) => job.steps)
    for (const step of steps) {
      assert.notProperty(step, 'if')
      assert.notProperty(step, 'continue-on-error')
      if (step.uses) assert.match(step.uses, /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/)
      assert.notInclude(step.run ?? '', '${{')
    }
  })

  test('the CI can be called, and no job keeps the Git credentials', ({ assert }) => {
    const ci = workflow('ci.yml')
    assert.property(ci.on, 'workflow_call')
    assert.deepEqual(ci.permissions, { contents: 'read' })
    for (const { jobs } of [ci, workflow('publish.yml')]) {
      for (const [id, job] of Object.entries<{ steps?: Step[] }>(jobs)) {
        for (const step of job.steps ?? []) {
          if (step.uses?.startsWith('actions/checkout@'))
            assert.isFalse(step.with?.['persist-credentials'], id)
        }
      }
    }
  })

  test('the job that can write runs nothing from the other jobs', ({ assert }) => {
    const { jobs } = workflow('publish.yml')
    const imageSha256 = '${{ needs.build.outputs.sha256 }}'
    const token = '${{ github.token }}'
    assert.deepEqual(
      jobs.publish.steps.map(({ uses, run, env }: Step) => ({
        does: uses?.split('@')[0] ?? run?.trim().split('\n')[0],
        env,
      })),
      [
        { does: 'actions/download-artifact', env: undefined },
        {
          does: 'echo "$IMAGE_SHA256  $RUNNER_TEMP/image/image.tar" | sha256sum --check --strict',
          env: { IMAGE_SHA256: imageSha256 },
        },
        { does: 'actions/checkout', env: undefined },
        { does: 'actions/setup-node', env: undefined },
        { does: 'node scripts/gates/image_release.ts plan', env: { GITHUB_TOKEN: token } },
        {
          does: 'printf \'%s\' "$GITHUB_TOKEN" | docker login ghcr.io --username "$GITHUB_ACTOR" --password-stdin',
          env: {
            GITHUB_TOKEN: token,
            IMAGE: '${{ steps.plan.outputs.image }}',
            VERSION: '${{ steps.plan.outputs.version }}',
            LATEST: '${{ steps.plan.outputs.latest }}',
          },
        },
      ]
    )
    const loading = jobs.publish.steps[1]
    const trying: Step[] = jobs.try.steps
    // Same file, same check, before anything is installed
    assert.deepEqual(
      trying.find((step) => step.run?.includes('docker load')),
      loading
    )
    assert.isBelow(
      trying.findIndex((step) => step.run === loading.run),
      trying.findIndex((step) => step.run?.includes('pnpm install'))
    )
    assert.deepEqual(trying.at(-1), {
      name: 'Start the image for real',
      env: { DOCKER_IMAGE: 'gifts:release' },
      run: 'pnpm test docker',
    })
    for (const job of [jobs.try, jobs.publish]) {
      const downloads = job.steps.filter((step: Step) => step.uses?.includes('download-artifact'))
      // By id: an artifact put in its place under the same name has another one.
      // v8.0.2: older versions let an entry such as `x/../../file` out of the folder.
      assert.deepEqual(
        downloads.map(({ uses, with: options }: Step) => ({ uses, options })),
        [
          {
            uses: 'actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333',
            options: {
              'artifact-ids': '${{ needs.build.outputs.artifact-id }}',
              'path': '${{ runner.temp }}/image',
            },
          },
        ]
      )
    }
    const upload = jobs.build.steps.at(-1)
    assert.equal(upload.id, 'upload')
    assert.equal(upload.with.name, 'image')
    assert.equal(upload.with.path, '${{ runner.temp }}/image.tar')
    assert.notInclude(JSON.stringify(jobs.build.steps), 'pnpm')
  })

  test('the image sent is the one built, and latest moves only when planned', ({
    assert,
    cleanup,
  }) => {
    const { jobs } = workflow('publish.yml')
    const directory = mkdtempSync(join(tmpdir(), 'gifts-release-'))
    cleanup(() => rmSync(directory, { recursive: true, force: true }))
    const calls = join(directory, 'calls')
    // Records its arguments, and writes the archive that `docker save` would
    writeFileSync(
      join(directory, 'docker'),
      `#!/bin/sh
echo "$*" >> "$CALLS"
[ "$1" = login ] && cat > /dev/null
[ "$1" = save ] && echo archive > "$3"
[ "$1" != "$FAIL_ON" ]
`,
      { mode: 0o755 }
    )
    // Nothing else in PATH: the real docker must stay out of reach, or this test would publish
    for (const tool of ['cat', 'cut', 'sha256sum'])
      symlinkSync(join('/usr/bin', tool), join(directory, tool))
    const run = (step: Step, env: Record<string, string>) => {
      writeFileSync(calls, '')
      // The options that GitHub gives to bash; without --norc, ~/.bashrc could change PATH
      const options = ['--noprofile', '--norc', '-eo', 'pipefail', '-c']
      const { status } = spawnSync('/usr/bin/bash', [...options, step.run!], {
        env: {
          PATH: directory,
          CALLS: calls,
          RUNNER_TEMP: directory,
          GITHUB_OUTPUT: join(directory, 'output'),
          ...env,
        },
      })
      return { status, calls: readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean) }
    }

    const built = run(
      jobs.build.steps.find((step: Step) => step.id === 'image'),
      {}
    )
    const archive = join(directory, 'image.tar')
    assert.equal(built.status, 0)
    assert.deepEqual(built.calls, [
      'build --platform linux/amd64 --provenance=false --tag gifts:release .',
      `save --output ${archive} gifts:release`,
    ])
    const sha256 = readFileSync(join(directory, 'output'), 'utf8').trim().replace('sha256=', '')
    assert.match(sha256, /^[0-9a-f]{64}$/)

    const [, load] = jobs.publish.steps
    mkdirSync(join(directory, 'image'))
    const received = join(directory, 'image', 'image.tar')
    writeFileSync(received, readFileSync(archive))
    assert.deepEqual(run(load, { IMAGE_SHA256: sha256 }), {
      status: 0,
      calls: [`load --input ${received}`],
    })
    assert.deepEqual(run(load, { IMAGE_SHA256: '' }), { status: 1, calls: [] })
    writeFileSync(received, 'another image')
    assert.deepEqual(run(load, { IMAGE_SHA256: sha256 }), { status: 1, calls: [] })

    const send = (LATEST: string, FAIL_ON = '') =>
      run(jobs.publish.steps.at(-1), {
        GITHUB_ACTOR: 'someone',
        GITHUB_TOKEN: 'fictional-token',
        IMAGE: 'ghcr.io/smyllet/gifts',
        VERSION: '1.2.3',
        LATEST,
        FAIL_ON,
      })
    const login = 'login ghcr.io --username someone --password-stdin'
    const sent = (tag: string) => [
      `tag gifts:release ghcr.io/smyllet/gifts:${tag}`,
      `push ghcr.io/smyllet/gifts:${tag}`,
    ]
    assert.deepEqual(send('true'), {
      status: 0,
      calls: [login, ...sent('1.2.3'), ...sent('latest')],
    })
    assert.deepEqual(send('false'), { status: 0, calls: [login, ...sent('1.2.3')] })
    assert.deepEqual(send(''), { status: 0, calls: [login, ...sent('1.2.3')] })
    assert.deepEqual(send('true', 'push'), { status: 1, calls: [login, ...sent('1.2.3')] })
  })
})
