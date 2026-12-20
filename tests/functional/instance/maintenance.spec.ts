import { mock } from 'node:test'
import limiter from '@adonisjs/limiter/services/main'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'
import ace from '@adonisjs/core/services/ace'

test.group('maintenance:run command', () => {
  test('removes expired rate limits and keeps live counters', async ({ assert }) => {
    const now = Date.now()
    await db.table('rate_limits').insert([
      { key: 'expired', points: 3, expire: now - 60_000 },
      { key: 'live', points: 3, expire: now + 60_000 },
    ])
    await ace.exec('maintenance:run', [])
    assert.deepEqual(await db.from('rate_limits').select('key'), [{ key: 'live' }])
  })

  test('the running server drops long-expired rate limits without the command', async ({
    assert,
  }) => {
    await db.from('rate_limits').delete()
    await db.table('rate_limits').insert([
      { key: 'expired', points: 3, expire: Date.now() - 2 * 60 * 60 * 1000 },
      { key: 'live', points: 3, expire: Date.now() + 60_000 },
    ])
    // Keep the fake clock synchronous: the test runner uses timers too.
    mock.timers.enable({ apis: ['setTimeout'] })
    try {
      limiter.use('database', { requests: 1, duration: '3 minutes' })
      mock.timers.tick(5 * 60 * 1000)
    } finally {
      mock.timers.reset()
    }
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(await db.from('rate_limits').select('key'), [{ key: 'live' }])
  })

  test('removes expired used challenges and keeps live ones', async ({ assert }) => {
    await db.from('used_challenges').delete()
    await db.table('used_challenges').insert([
      { value: 'expired', expires_at: Date.now() - 60_000 },
      { value: 'live', expires_at: Date.now() + 60_000 },
    ])
    await ace.exec('maintenance:run', [])
    assert.deepEqual(await db.from('used_challenges').select('value'), [{ value: 'live' }])
  })

  test('runs cleanly and is idempotent', async ({ assert }) => {
    const first = await ace.exec('maintenance:run', [])
    assert.equal(first.exitCode, 0)

    const second = await ace.exec('maintenance:run', [])
    assert.equal(second.exitCode, 0)
  })
})
