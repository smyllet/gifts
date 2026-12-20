import { spawnSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from '@japa/runner'

test('R2 dev setup refuses production before writing an environment file', async ({ assert }) => {
  const directory = await mkdtemp(join(tmpdir(), 'gifts-dev-setup-'))
  try {
    await mkdir(join(directory, 'scripts'))
    await copyFile('scripts/dev_environment.ts', join(directory, 'scripts/dev_environment.ts'))
    await copyFile('.env.example', join(directory, '.env.example'))
    const result = spawnSync(process.execPath, ['scripts/dev_environment.ts'], {
      cwd: directory,
      env: { ...process.env, NODE_ENV: 'production' },
      encoding: 'utf8',
    })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /dev:setup.*production/)
    const entries = await readdir(directory)
    assert.deepEqual(entries.sort(), ['.env.example', 'scripts'])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('A64 git ignores interrupted environment setup directories', ({ assert }) => {
  const result = spawnSync('git', ['check-ignore', '.env-setup-example/env'], { encoding: 'utf8' })
  assert.equal(result.status, 0)
})
