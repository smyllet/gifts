import { test } from '@japa/runner'

test.group('Instance pages', () => {
  test('INS-6 renders an unknown page and keeps internal errors generic', async ({
    client,
    assert,
  }) => {
    const missing = await client.get('/unknown-page').accept('html')
    missing.assertStatus(404)
    missing.assertTextIncludes('Page introuvable')
    missing.assertTextIncludes('href="/"')

    const missingJson = await client.get('/unknown-page').accept('json')
    missingJson.assertStatus(404)
    missingJson.assertBody({ message: 'Page introuvable' })

    const missingInertia = await client.get('/unknown-page').header('X-Inertia', 'true')
    missingInertia.assertStatus(404)
    missingInertia.assertHeader('x-inertia', 'true')
    missingInertia.assertBodyContains({ component: 'error', props: { title: 'Page introuvable' } })

    for (const path of ['/test/internal-error', '/test/ssr-error']) {
      const html = await client.get(path).accept('html')
      html.assertStatus(500)
      html.assertTextIncludes('Un problème est survenu')
      assert.notInclude(html.text(), 'INTERNAL_TEST_DETAIL')
      assert.notInclude(html.text(), 'test/ssr-error')
    }

    const home = await client.get('/').header('X-Inertia', 'true').header('X-Inertia-Version', '1')
    home.assertBodyContains({ component: 'home', encryptHistory: true })

    const json = await client.get('/test/internal-error').accept('json')
    json.assertStatus(500)
    json.assertBody({ message: 'Un problème est survenu' })

    const inertia = await client.get('/test/internal-error').header('X-Inertia', 'true')
    inertia.assertStatus(500)
    inertia.assertHeader('x-inertia', 'true')
    inertia.assertBodyContains({ component: 'error', props: { title: 'Un problème est survenu' } })
    assert.notInclude(inertia.text(), 'INTERNAL_TEST_DETAIL')
  })

  test('INS-7 excludes pages, including errors without a route, from indexing', async ({
    client,
    assert,
  }) => {
    for (const path of ['/', '/unknown-page', '/test/internal-error']) {
      const response = await client.get(path).accept('html')
      response.assertHeader('x-robots-tag', 'noindex, nofollow')
      response.assertHeader('cache-control', 'private, no-store')
      response.assertHeader('referrer-policy', 'same-origin')
      response.assertHeader('x-frame-options', 'DENY')
      response.assertHeader('x-content-type-options', 'nosniff')
      response.assertHeader('strict-transport-security', 'max-age=15552000')
      const policy = response.header('content-security-policy')
      const nonce = String(policy).match(/'nonce-([A-Za-z0-9_-]+)'/)?.[1]
      assert.isString(nonce)
      response.assertTextIncludes(`nonce="${nonce}"`)
    }
    const robots = await client.get('/robots.txt')
    robots.assertStatus(200)
    robots.assertTextIncludes('User-agent: *\nDisallow: /')
  })
})
