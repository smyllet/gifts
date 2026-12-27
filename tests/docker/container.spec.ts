import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { test } from '@japa/runner'

const projectRoot = fileURLToPath(new URL('../../', import.meta.url))

function docker(args: string[]): string {
  return execFileSync('docker', args, {
    cwd: projectRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        server.close()
        reject(new Error('Failed to allocate a free TCP port'))
        return
      }
      const { port } = address
      server.close(() => resolve(port))
    })
    server.on('error', reject)
  })
}

async function waitForHealth(baseUrl: string, containerName: string, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs
  let lastError = 'no attempt made'

  while (Date.now() < deadline) {
    const state = docker(['inspect', '-f', '{{.State.Running}}', containerName])
    if (state !== 'true') {
      const logs = docker(['logs', containerName])
      throw new Error(`Container ${containerName} exited unexpectedly:\n${logs}`)
    }

    try {
      const response = await fetch(`${baseUrl}/health/live`)
      if (response.status === 200) {
        return response
      }
      lastError = `HTTP ${response.status}`
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }

    await new Promise((resolve) => setTimeout(resolve, 250))
  }

  const logs = docker(['logs', containerName])
  throw new Error(
    `Timed out waiting for ${baseUrl}/health/live (${lastError}). Container logs:\n${logs}`
  )
}

test.group('Docker image', () => {
  test('DEP-4 Docker image starts on empty volume, persists data across restart, and runs as non-root', async ({
    assert,
  }) => {
    const runId = randomUUID().slice(0, 8)
    const imageTag = process.env.DOCKER_IMAGE || `gifts-dep4-test:${runId}`
    const shouldRemoveImage = !process.env.DOCKER_IMAGE
    const volumeName = `gifts-dep4-vol-${runId}`
    const container1 = `gifts-dep4-c1-${runId}`
    const container2 = `gifts-dep4-c2-${runId}`
    const appKey = 'dep4_test_only_app_key_32_characters_long'

    const startContainer = (name: string, port: number) => {
      docker([
        'run',
        '-d',
        '--name',
        name,
        '-p',
        `127.0.0.1:${port}:3333`,
        '-v',
        `${volumeName}:/app/storage`,
        '-e',
        'NODE_ENV=production',
        '-e',
        'HOST=0.0.0.0',
        '-e',
        'PORT=3333',
        '-e',
        `APP_KEY=${appKey}`,
        '-e',
        'APP_URL=https://gifts.example.test',
        imageTag,
      ])
    }

    try {
      if (!process.env.DOCKER_IMAGE) {
        docker(['build', '--platform', 'linux/amd64', '-t', imageTag, '.'])
      }

      docker(['volume', 'create', volumeName])

      const port1 = await getFreePort()
      startContainer(container1, port1)
      const baseUrl1 = `http://127.0.0.1:${port1}`

      const health1 = await waitForHealth(baseUrl1, container1)
      assert.equal(health1.status, 200)

      // Non-root user check
      const uid = docker(['exec', container1, 'id', '-u'])
      assert.notEqual(uid, '0', 'Container must not run as root')

      // Code directory must not be writable by container user; /app/storage must be writable
      const appWritable = docker([
        'exec',
        container1,
        'sh',
        '-c',
        'test -w /app/bin/server.js && echo yes || echo no',
      ])
      assert.equal(appWritable, 'no', 'Application code must not be writable by container user')

      const storageWritable = docker([
        'exec',
        container1,
        'sh',
        '-c',
        'test -w /app/storage && echo yes || echo no',
      ])
      assert.equal(storageWritable, 'yes', '/app/storage must be writable by container user')

      // SSR page rendered and /assets/ served
      const pageResponse = await fetch(`${baseUrl1}/`)
      assert.equal(pageResponse.status, 200)
      const html = await pageResponse.text()
      assert.include(html, '<h1 class="page-title">Content de te revoir</h1>')
      assert.include(html, '<span>Gifts</span>')

      const assetMatch = html.match(/\/assets\/[^"'\s>]+/)
      assert.isNotNull(assetMatch, 'SSR HTML must reference at least one /assets/ file')
      const assetResponse = await fetch(`${baseUrl1}${assetMatch![0]}`)
      assert.equal(assetResponse.status, 200)

      // The installed app: its icons are in the image, and its cache follows the built files
      const manifest = await fetch(`${baseUrl1}/manifest.webmanifest`)
      const { icons } = (await manifest.json()) as { icons: Array<{ src: string }> }
      for (const src of [
        ...icons.map((icon) => icon.src),
        '/icons/apple-touch-icon.png',
        '/offline',
      ]) {
        const response = await fetch(`${baseUrl1}${src}`)
        assert.equal(response.status, 200, src)
      }
      const worker = await fetch(`${baseUrl1}/sw.js`)
      assert.match(await worker.text(), /const cacheName = "gifts-[0-9a-f]{32}-[0-9a-f]{16}"/)

      assert.equal(
        docker([
          'exec',
          container1,
          'sh',
          '-c',
          'test -e database/seeders/demo_seeder.js && echo present || echo absent',
        ]),
        'absent'
      )

      const developmentRoute = await fetch(`${baseUrl1}/dev-login/fixture`, { redirect: 'manual' })
      assert.equal(developmentRoute.status, 404)
      assert.notInclude(
        docker(['exec', container1, 'node', 'ace', 'list:routes']),
        'dev_login.show'
      )
      const developmentCommand = docker([
        'exec',
        container1,
        'sh',
        '-c',
        'node ace dev:login Églantelle 2>&1; echo "exit=$?"',
      ])
      assert.include(developmentCommand, 'réservé au développement et aux tests')
      assert.include(developmentCommand, 'exit=1')

      const fixturePage = await fetch(`${baseUrl1}/test/app-shell`)
      assert.equal(fixturePage.status, 404)

      // Write a persistence marker into the SQLite database on the volume
      const marker = `marker-${runId}`
      docker([
        'exec',
        container1,
        'node',
        '-e',
        `const Database = require('better-sqlite3'); const db = new Database('/app/storage/db.sqlite3'); db.exec('CREATE TABLE IF NOT EXISTS _dep4_check (val TEXT)'); db.prepare('INSERT INTO _dep4_check (val) VALUES (?)').run(${JSON.stringify(marker)}); db.close();`,
      ])

      // Stop and remove first container, then start a new container on the same volume
      docker(['stop', container1])
      docker(['rm', container1])

      const port2 = await getFreePort()
      startContainer(container2, port2)
      const baseUrl2 = `http://127.0.0.1:${port2}`

      const health2 = await waitForHealth(baseUrl2, container2)
      assert.equal(health2.status, 200)

      const persisted = docker([
        'exec',
        container2,
        'node',
        '-e',
        `const Database = require('better-sqlite3'); const db = new Database('/app/storage/db.sqlite3'); const row = db.prepare('SELECT val FROM _dep4_check WHERE val = ?').get(${JSON.stringify(marker)}); db.close(); console.log(row ? row.val : '');`,
      ])
      assert.equal(persisted, marker, 'Database data must persist across container restart')
    } finally {
      for (const container of [container1, container2]) {
        try {
          docker(['rm', '-f', container])
        } catch {
          // ignore if already removed
        }
      }
      try {
        docker(['volume', 'rm', '-f', volumeName])
      } catch {
        // ignore if not created
      }
      if (shouldRemoveImage) {
        try {
          docker(['rmi', '-f', imageTag])
        } catch {
          // ignore
        }
      }
    }
  })
})
