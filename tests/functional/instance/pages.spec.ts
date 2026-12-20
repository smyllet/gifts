import env from '#start/env'
import { test } from '@japa/runner'
import { sessionCookies, demoSession } from '../../helpers/auth.js'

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

    const home = await client
      .get('/')
      .cookies(sessionCookies(await demoSession(client)))
      .header('X-Inertia', 'true')
      .header('X-Inertia-Version', '1')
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
    const cookies = sessionCookies(await demoSession(client))
    for (const path of ['/', '/login', '/unknown-page', '/test/internal-error']) {
      const request = client.get(path).accept('html')
      const response = await (path === '/' ? request.cookies(cookies) : request)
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

test('A62 error page always carries its complete props for HTML and Inertia', async ({
  client,
}) => {
  for (const inertia of [false, true]) {
    const response = await client.get('/unknown-page').headers({
      ...(inertia ? { 'X-Inertia': 'true' } : {}),
      'X-Inertia-Partial-Component': 'error',
      'X-Inertia-Partial-Data': 'other',
      'X-Inertia-Partial-Except': 'title',
    })
    response.assertStatus(404)
    response.assertTextIncludes('Page introuvable')
    response.assertTextIncludes('Retour à l’accueil')
  }
})

test('A53 keeps unexpected messages private and localizes request errors', async ({
  client,
  assert,
}) => {
  for (const [status, expected, message] of [
    [200, 500, 'Un problème est survenu'],
    [401, 401, 'La requête a été refusée'],
    [429, 429, 'Trop de tentatives. Réessaie dans un instant.'],
  ] as const) {
    const response = await client.get('/test/status-error').qs({ status }).accept('json')
    response.assertStatus(expected)
    response.assertBody({ message })
  }
  for (const [body, status, title] of [
    ['{', 400, 'Requête invalide'],
    [' '.repeat(2 * 1024 * 1024), 413, 'La requête est trop volumineuse'],
  ] as const) {
    const response = await fetch(`http://${process.env.HOST}:${process.env.PORT}/test/body`, {
      method: 'POST',
      headers: { 'X-Inertia': 'true', 'Content-Type': 'application/json' },
      body,
      redirect: 'manual',
    })
    assert.equal(response.status, status)
    const page = await response.json()
    assert.equal(page.component, 'error')
    assert.equal(page.props.title, title)
  }
})

test('A52 keeps form errors and session changes after exceptions', async ({ assert }) => {
  const url = `http://${process.env.HOST}:${process.env.PORT}`
  for (const validToken of [true, false]) {
    const form = await fetch(`${url}/test/form`)
    const { token, version } = await form.json()
    const cookies = new Map<string, string>()
    const absorbCookies = (response: Response) => {
      for (const cookie of response.headers.getSetCookie()) {
        const [pair] = cookie.split(';')
        cookies.set(pair.split('=')[0], pair)
      }
    }
    absorbCookies(form)
    const cookieHeader = () => [...cookies.values()].join('; ')
    const submitted = await fetch(`${url}/test/form`, {
      method: 'POST',
      headers: {
        'Cookie': cookieHeader(),
        'X-Inertia': 'true',
        'Referer': `${url}/test/session`,
      },
      body: new URLSearchParams({ _csrf: validToken ? token : 'expired' }),
      redirect: 'manual',
    })
    assert.include([302, 303], submitted.status)
    absorbCookies(submitted)
    const result = await fetch(`${url}/test/session`, {
      headers: { 'Cookie': cookieHeader(), 'X-Inertia': 'true', 'X-Inertia-Version': version },
    })
    assert.equal(result.status, 200)
    const { props, flash } = await result.json()
    assert.equal(props.brand, validToken ? 'Consumed' : 'Present')
    assert.deepEqual(props.errors, validToken ? { name: 'Nom requis' } : {})
    assert.equal(flash?.error, validToken ? undefined : 'Le formulaire a expiré. Réessaie.')
  }
})

test('A65 leaves multipart bodies unread by default', async ({ assert }) => {
  const url = `http://${process.env.HOST}:${process.env.PORT}`
  const form = await fetch(`${url}/test/form`)
  const { token } = await form.json()
  const data = new FormData()
  data.set('name', 'Demo')
  const result = await fetch(`${url}/test/body`, {
    method: 'POST',
    headers: {
      'Cookie': form.headers
        .getSetCookie()
        .map((cookie) => cookie.split(';')[0])
        .join('; '),
      'X-CSRF-Token': token,
    },
    body: data,
    redirect: 'manual',
  })
  assert.equal(result.status, 200)
  assert.deepEqual(await result.json(), { body: {} })

  const upload = new FormData()
  upload.set('image', new Blob(['fixture'], { type: 'text/plain' }), 'fixture.txt')
  const accepted = await fetch(`${url}/test/upload`, {
    method: 'POST',
    headers: {
      'Cookie': form.headers
        .getSetCookie()
        .map((cookie) => cookie.split(';')[0])
        .join('; '),
      'X-CSRF-Token': token,
    },
    body: upload,
    redirect: 'manual',
  })
  assert.equal(accepted.status, 200)
  assert.deepEqual(await accepted.json(), { name: 'fixture.txt' })
})

test('R5 uses the customized instance name and monogram on home and error pages', async ({
  client,
}) => {
  const oldName = env.get('APP_NAME')
  env.set('APP_NAME', 'étoile')
  try {
    const cookies = sessionCookies(await demoSession(client))
    for (const path of ['/', '/login', '/unknown-page']) {
      const request = client.get(path).header('X-Inertia', 'true').header('X-Inertia-Version', '1')
      const response = await (path === '/' ? request.cookies(cookies) : request)
      response.assertBodyContains({ props: { brand: 'étoile', brandInitial: 'É' } })
    }
  } finally {
    env.set('APP_NAME', oldName)
  }
})
