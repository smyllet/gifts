import { createHash } from 'node:crypto'
import env from '#start/env'
import { test } from '@japa/runner'
import sharp from 'sharp'
import { demoSession, sessionCookies } from '../../helpers/auth.js'

const awkwardName = 'Étoile « d’été » "1" <b>&amp;</b> </script>'

/** An answer without a session must not open one, nor leave anything in the browser. */
function assertStateless(response: { header(name: string): string | undefined }, assert: any) {
  assert.isUndefined(response.header('set-cookie'))
  assert.notInclude(response.header('vary') ?? '', 'Cookie')
}

test.group('Installable app', (group) => {
  group.each.setup(() => {
    const name = env.get('APP_NAME')
    return () => env.set('APP_NAME', name)
  })

  test('PWA-1 the manifest names the instance, and each of its icons exists in its format', async ({
    assert,
    client,
  }) => {
    env.set('APP_NAME', awkwardName)
    const response = await client.get('/manifest.webmanifest')
    response.assertStatus(200)
    assert.match(response.header('content-type')!, /^application\/manifest\+json/)
    assertStateless(response, assert)
    const manifest = JSON.parse(response.text())
    assert.containsSubset(manifest, {
      name: awkwardName,
      short_name: awkwardName,
      display: 'standalone',
      start_url: '/',
      scope: '/',
    })
    const cited = manifest.icons.map(({ sizes, purpose }: Record<string, string>) =>
      [sizes, purpose].join(' ')
    )
    assert.deepEqual(cited, ['192x192 any', '512x512 any', '512x512 maskable'])

    const home = await client.get('/login')
    const apple = home.text().match(/<link rel="apple-touch-icon" href="([^"]+)"/)?.[1]
    assert.isString(apple)
    assert.include(home.text(), '<link rel="manifest" href="/manifest.webmanifest"')
    const icons = [...manifest.icons, { src: apple, sizes: '180x180', type: 'image/png' }]
    for (const { src, sizes, type, purpose } of icons) {
      const icon = await client.get(src)
      icon.assertStatus(200)
      icon.assertHeader('content-type', type)
      assertStateless(icon, assert)
      const image = sharp(icon.body())
      const { format, width, height } = await image.metadata()
      assert.deepEqual([`image/${format}`, `${width}x${height}`], [type, sizes])

      const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      const pixel = (x: number, y: number) => [
        ...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4),
      ]
      // The phone rounds these two itself: what it cuts must be plain, and never see-through.
      if (purpose === 'any') {
        assert.equal(pixel(0, 0)[3], 0)
        continue
      }
      const background = [0x1d, 0x4e, 0xd8, 0xff]
      const safe = info.width * 0.4
      let drawn = 0
      for (let y = 0; y < info.height; y++)
        for (let x = 0; x < info.width; x++) {
          if (pixel(x, y).join() === background.join()) continue
          drawn = Math.max(drawn, Math.hypot(x - info.width / 2, y - info.height / 2))
        }
      assert.isAbove(drawn, info.width * 0.2)
      assert.isBelow(drawn, safe)
    }
  })

  test('PWA-2 /sw.js is always asked again, and holds the version of the application', async ({
    assert,
    client,
  }) => {
    const form = await client.get('/test/form')
    const { version } = form.body()
    assert.isNotEmpty(version)
    const response = await client.get('/sw.js')
    response.assertStatus(200)
    response.assertHeader('cache-control', 'no-cache')
    assert.match(response.header('content-type')!, /^text\/javascript/)
    assertStateless(response, assert)
    const cacheName = response.text().match(/const cacheName = "([^"]+)"/)?.[1]
    assert.match(cacheName!, new RegExp(`^gifts-${version}-[0-9a-f]+$`))

    // The same build keeps its cache; another offline page takes another one.
    const same = await client.get('/sw.js')
    assert.equal(same.text(), response.text())
    env.set('APP_NAME', awkwardName)
    const other = await client.get('/sw.js')
    assert.notEqual(other.text(), response.text())
  })

  test('PWA-3 the offline page loads no other file', async ({ assert, client }) => {
    env.set('APP_NAME', awkwardName)
    const response = await client.get('/offline')
    response.assertStatus(200)
    assert.match(response.header('content-type')!, /^text\/html/)
    assertStateless(response, assert)
    const html = response.text()
    assert.include(html, '<h1>Pas de connexion</h1>')
    assert.include(html, 'Réessayer</button>')
    assert.notInclude(html, '<b>')
    assert.notMatch(
      html,
      /\s(src|href|srcset|data|poster|action)=|url\(|@import|import\s*\(|fetch/i
    )

    // Nothing else may load, whatever the page becomes: only its own style and script run.
    const policy = Object.fromEntries(
      response
        .header('content-security-policy')!
        .split(';')
        .map((directive) => directive.trim().split(/\s+(.*)/))
    )
    const digest = (tag: string) => {
      const [, content] = html.match(new RegExp(`<${tag}>([^]*?)</${tag}>`))!
      return `'sha256-${createHash('sha256').update(content!).digest('base64')}'`
    }
    assert.deepEqual(policy, {
      'default-src': "'none'",
      'script-src': digest('script'),
      'style-src': digest('style'),
      'base-uri': "'none'",
      'form-action': "'none'",
      'frame-ancestors': "'none'",
    })
  })

  test('The help to install follows the phone, and shows once after signing in: {phone}')
    .with([
      { phone: 'iPhone', agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)' },
      { phone: 'Android', agent: 'Mozilla/5.0 (Linux; Android 16; K) Chrome/148.0.0.0 Mobile' },
      { phone: null, agent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/148.0.0.0' },
    ])
    .run(async ({ assert, client }, { phone, agent }) => {
      const session = sessionCookies(await demoSession(client))
      const visit = async (path: string, more = {}) => {
        const response = await client
          .get(path)
          .cookies({ ...session, ...more })
          .header('User-Agent', agent)
          .header('X-Inertia', 'true')
          .header('X-Inertia-Version', '1')
        response.assertStatus(200)
        return { response, help: response.body().props.installHelp }
      }
      const first = await visit('/')
      const { help: me } = await visit('/me')
      assert.deepEqual(first.help, me)
      const seen = first.response.cookie('gifts-install-help')
      if (!phone) {
        assert.isNull(me)
        assert.isUndefined(seen)
        return
      }
      assert.include(me.steps.join(' '), phone === 'iPhone' ? 'Safari' : '⋮')
      assert.equal(Boolean(me.note?.includes('reconnecte-toi une fois')), phone === 'iPhone')
      assert.isTrue(seen!.httpOnly)

      const later = { 'gifts-install-help': seen!.value }
      const home = await visit('/', later)
      assert.isNull(home.help)
      const again = await visit('/me', later)
      assert.deepEqual(again.help, me)
    })
})
