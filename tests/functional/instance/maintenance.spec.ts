import { test } from '@japa/runner'
import ace from '@adonisjs/core/services/ace'

test.group('maintenance:run command', () => {
  test('runs cleanly and is idempotent', async ({ assert }) => {
    const first = await ace.exec('maintenance:run', [])
    assert.equal(first.exitCode, 0)

    const second = await ace.exec('maintenance:run', [])
    assert.equal(second.exitCode, 0)
  })
})
