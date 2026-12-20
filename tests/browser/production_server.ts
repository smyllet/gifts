import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { appendFile, cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { promisify } from 'node:util'

const run = promisify(execFile)

async function allocatePort() {
  const listener = createServer().listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const address = listener.address()
  const closed = once(listener, 'close')
  listener.close()
  await closed
  if (!address || typeof address === 'string') throw new Error('Could not allocate a TCP port')
  return address.port
}

export async function startProductionServer() {
  const directory = await mkdtemp(join(tmpdir(), 'gifts-browser-production-'))
  let server: ReturnType<typeof spawn> | undefined
  async function cleanup() {
    if (server?.pid && server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit')
      server.kill()
      await exited
    }
    await rm(directory, { recursive: true, force: true })
  }

  try {
    const files = [
      '.adonisjs',
      'ace.js',
      'adonisrc.ts',
      'app',
      'commands',
      'config',
      'database',
      'inertia',
      'package.json',
      'public',
      'resources',
      'start',
      'tsconfig.json',
      'vite.config.ts',
    ]
    await Promise.all(files.map((file) => cp(file, join(directory, file), { recursive: true })))
    await mkdir(join(directory, 'bin'))
    for (const file of ['server.ts', 'console.ts'])
      await cp(join('bin', file), join(directory, 'bin', file))
    await symlink(resolve('node_modules'), join(directory, 'node_modules'), 'dir')
    for (const page of ['app_shell.vue', 'failing_page.vue']) {
      await cp(join('tests/browser/fixtures', page), join(directory, 'inertia/pages', page))
    }
    await appendFile(
      join(directory, 'start/routes.ts'),
      await readFile('tests/browser/fixtures/routes.txt')
    )
    const ssr = join(directory, 'inertia/ssr.ts')
    const entry = await readFile(ssr, 'utf8')
    await writeFile(
      ssr,
      entry.replace(
        'export default function render(page: any) {',
        `export default function render(page: any) {
  if (page.component === 'error' && page.url === '/test/emergency') {
    throw new Error('INTERNAL_TEST_DETAIL')
  }`
      )
    )
    const port = await allocatePort()
    const baseUrl = `http://127.0.0.1:${port}`
    const env = {
      ...process.env,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      APP_URL: 'https://gifts.example.test',
      APP_KEY: 'browser_fixture_only_key_32_characters_minimum',
      APP_NAME: 'Gifts',
      SESSION_DRIVER: 'cookie',
      STORAGE_PATH: join(directory, 'storage'),
    }
    await run(process.execPath, ['ace', 'build'], { cwd: directory, env, timeout: 90000 })
    server = spawn(process.execPath, ['bin/server.js'], {
      cwd: join(directory, 'build'),
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    server.stdout?.on('data', (data) => {
      output += data
    })
    server.stderr?.on('data', (data) => {
      output += data
    })
    for (let attempt = 0; attempt < 100; attempt++) {
      if (server.exitCode !== null) break
      const response = await fetch(`${baseUrl}/health/live`, {
        signal: AbortSignal.timeout(1000),
      }).catch(() => undefined)
      if (response?.ok) return { baseUrl, cleanup }
      await setTimeout(100)
    }
    throw new Error(`Production server did not start: ${output}`)
  } catch (error) {
    await cleanup()
    throw error
  }
}
