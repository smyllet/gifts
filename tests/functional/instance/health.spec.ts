import { test } from '@japa/runner'

test.group('Instance health', () => {
  test('INS-5 /health/live responds 200 without session, version or database state', async ({
    client,
    assert,
  }) => {
    const response = await client.get('/health/live')

    response.assertStatus(200)
    assert.deepEqual(response.body(), { status: 'ok' })
    const rawBody = response.text().toLowerCase()
    assert.notInclude(rawBody, 'version')
    assert.notInclude(rawBody, 'sqlite')
    assert.notInclude(rawBody, 'database')
  })
})
