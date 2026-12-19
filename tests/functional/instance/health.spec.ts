import { test } from '@japa/runner'

test.group('Instance health', () => {
  test('INS-5 /health/live responds 200 without session, version or database state', async ({
    client,
    assert,
  }) => {
    const response = await client.get('/health/live')

    response.assertStatus(200)
    assert.deepEqual(response.body(), { status: 'ok' })
    assert.isUndefined(response.header('set-cookie'))
    const rawBody = response.text().toLowerCase()
    assert.notInclude(rawBody, 'version')
    assert.notInclude(rawBody, 'sqlite')
    assert.notInclude(rawBody, 'database')
  })

  test('home page renders a single Gifts title without duplication', async ({ client, assert }) => {
    const response = await client.get('/')

    response.assertStatus(200)
    const html = response.text()
    const titleMatches = html.match(/<title\b[^>]*>.*?<\/title>/g) ?? []
    assert.lengthOf(titleMatches, 1)
    assert.include(titleMatches[0], '>Gifts<')
  })
})
