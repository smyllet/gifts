import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test } from '@japa/runner'

const projectRoot = fileURLToPath(new URL('../../../', import.meta.url))

function evaluateEnv(overrides: Record<string, string>) {
  return spawnSync(
    process.execPath,
    ['--import=@poppinss/ts-exec', '--input-type=module', '-e', "await import('./start/env.ts')"],
    {
      cwd: projectRoot,
      env: {
        PATH: process.env.PATH ?? '',
        TZ: 'UTC',
        NODE_ENV: 'production',
        PORT: '3333',
        HOST: '127.0.0.1',
        LOG_LEVEL: 'info',
        APP_KEY: 'test_only_app_key_32_characters_minimum_length',
        APP_URL: 'https://gifts.example.test',
        SESSION_DRIVER: 'cookie',
        ...overrides,
      },
      encoding: 'utf8',
    }
  )
}

test.group('Environment validation', () => {
  test('INS-9 production refuses startup when APP_URL uses http and names APP_URL', async ({
    assert,
  }) => {
    const result = evaluateEnv({
      NODE_ENV: 'production',
      APP_URL: 'http://gifts.example.test',
    })

    assert.notEqual(result.status, 0)
    const output = `${result.stdout}\n${result.stderr}`
    assert.include(output, 'APP_URL')
  })

  test('production allows startup when APP_URL uses https', async ({ assert }) => {
    const result = evaluateEnv({
      NODE_ENV: 'production',
      APP_URL: 'https://gifts.example.test',
    })

    assert.equal(result.status, 0, result.stderr)
  })

  test('development allows http://localhost APP_URL', async ({ assert }) => {
    const result = evaluateEnv({
      NODE_ENV: 'development',
      APP_URL: 'http://localhost:3333',
    })

    assert.equal(result.status, 0, result.stderr)
  })

  test('production refuses APP_URL with credentials, path, query, hash, or non-canonical origin without echoing the value', async ({
    assert,
  }) => {
    const secretMarker = 'SECRET_CREDENTIAL_MARKER_XYZ'
    for (const invalidUrl of [
      `https://u:${secretMarker}@gifts.example.test`,
      'https://gifts.example.test/path?x=1',
      'https://gifts.example.test/',
      'https://gifts.example.test?',
      'https://gifts.example.test#',
      'https://gifts.example.test/a/..?',
      'https://gifts.example.test#frag',
      'https:gifts.example.test',
      'https:/gifts.example.test',
      'https:\\gifts.example.test',
      ' https://gifts.example.test ',
      'not a valid url with ' + secretMarker,
      `http://u:${secretMarker}@gifts.example.test`,
    ]) {
      const result = evaluateEnv({
        NODE_ENV: 'production',
        APP_URL: invalidUrl,
      })

      assert.notEqual(result.status, 0, `Expected failure for ${invalidUrl}`)
      const output = `${result.stdout}\n${result.stderr}`
      assert.include(output, 'APP_URL')
      assert.notInclude(output, secretMarker)
      assert.notInclude(output, invalidUrl)
    }
  })
})
