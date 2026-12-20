import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test } from '@japa/runner'
import { sessionCookies, demoSession } from '../../helpers/auth.js'

const projectRoot = fileURLToPath(new URL('../../../', import.meta.url))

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
    const response = await client.get('/').cookies(sessionCookies(await demoSession(client)))

    response.assertStatus(200)
    const html = response.text()
    const titleMatches = html.match(/<title\b[^>]*>.*?<\/title>/g) ?? []
    assert.lengthOf(titleMatches, 1)
    assert.include(titleMatches[0], '>Accueil - Gifts<')
  })

  test('session, CSRF, and security headers apply by default to routes other than /health/live', async ({
    assert,
  }) => {
    const script = `
      import { createServer } from 'node:http'
      import { Ignitor } from '@adonisjs/core'

      const ignitor = new Ignitor(new URL('./', import.meta.url))
      const app = ignitor.createApp('test')
      await app.init()
      await app.boot()
      await app.start(() => {})

      const router = await app.container.make('router')
      const server = await app.container.make('server')

      let handlerExecuted = false
      router.get('/__test_default_security_get', ({ response }) => response.ok({ ok: true }))
      router.post('/__test_default_security_post', ({ response }) => {
        handlerExecuted = true
        return response.ok({ ok: true })
      })

      await server.boot()
      const httpServer = createServer(server.handle.bind(server))
      await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve))
      const { port } = httpServer.address()
      const baseUrl = \`http://127.0.0.1:\${port}\`

      const healthRes = await fetch(\`\${baseUrl}/health/live\`)
      const getRes = await fetch(\`\${baseUrl}/__test_default_security_get\`)
      const postRes = await fetch(\`\${baseUrl}/__test_default_security_post\`, {
        method: 'POST',
        redirect: 'manual',
      })

      console.log(JSON.stringify({
        healthStatus: healthRes.status,
        healthSetCookie: healthRes.headers.get('set-cookie'),
        getStatus: getRes.status,
        getXFrame: getRes.headers.get('x-frame-options'),
        getXContentType: getRes.headers.get('x-content-type-options'),
        getSetCookie: getRes.headers.get('set-cookie'),
        postStatus: postRes.status,
        postHandlerExecuted: handlerExecuted,
      }))

      await new Promise((resolve) => httpServer.close(() => resolve()))
      await app.terminate()
    `

    const proc = spawnSync(
      process.execPath,
      ['--import=@poppinss/ts-exec', '--input-type=module', '-e', script],
      {
        cwd: projectRoot,
        env: { ...process.env, NODE_ENV: 'test' },
        encoding: 'utf8',
      }
    )

    assert.equal(proc.status, 0, proc.stderr)
    const lines = proc.stdout
      .trim()
      .split('\n')
      .filter((line) => line.startsWith('{'))
    assert.isAbove(lines.length, 0, `Unexpected stdout: ${proc.stdout}`)
    const probe = JSON.parse(lines.at(-1)!) as {
      healthStatus: number
      healthSetCookie: string | null
      getStatus: number
      getXFrame: string | null
      getXContentType: string | null
      getSetCookie: string | null
      postStatus: number
      postHandlerExecuted: boolean
    }

    assert.equal(probe.healthStatus, 200)
    assert.isNull(probe.healthSetCookie)
    assert.equal(probe.getStatus, 200)
    assert.equal(probe.getXFrame, 'DENY')
    assert.equal(probe.getXContentType, 'nosniff')
    assert.isNotNull(probe.getSetCookie)
    assert.isFalse(probe.postHandlerExecuted, 'POST without CSRF token must not execute handler')
    assert.include([302, 403], probe.postStatus)
  })
})
