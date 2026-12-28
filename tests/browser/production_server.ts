import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { request, type RequestListener } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import { appendFile, cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { PassThrough } from 'node:stream'
import { buffer } from 'node:stream/consumers'
import { setTimeout } from 'node:timers/promises'
import { promisify } from 'node:util'
import { generateVAPIDKeys } from 'web-push'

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

/** Drawn for each run: no key is ever kept in the repository. */
function vapidEnvironment() {
  const { publicKey, privateKey } = generateVAPIDKeys()
  return {
    VAPID_PUBLIC_KEY: publicKey,
    VAPID_PRIVATE_KEY: privateKey,
    VAPID_SUBJECT: 'mailto:gifts@example.test',
  }
}

export async function startProductionServer({ trustedProxies }: { trustedProxies?: string } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'gifts-browser-production-'))
  let proxy: ReturnType<typeof createHttpsServer> | undefined
  let site: ReturnType<typeof createHttpsServer> | undefined
  let server: ReturnType<typeof spawn> | undefined
  let held: { path: string; prepared: (body: string) => void; released: Promise<void> } | undefined
  let severed: { path: string; cut: () => void } | undefined
  let rewritten: { path: string; change: (body: string) => string } | undefined
  let answers: string[] | undefined
  let visited: RequestListener = (_request, response) => response.writeHead(404).end()
  /** Copies every answer sent from now on, with its address and its headers. */
  function recordAnswers() {
    return (answers = [] as string[])
  }
  /** Keeps the next answer of `path` on the network, whole, until the test releases it. */
  function holdAnswer(path: string) {
    const prepared = Promise.withResolvers<string>()
    const released = Promise.withResolvers<void>()
    held = { path, prepared: prepared.resolve, released: released.promise }
    return { prepared: prepared.promise, release: released.resolve }
  }
  /** Sends the start of the next answer of `path`, never all of it, then breaks the connection. */
  function cutAnswer(path: string) {
    const cut = Promise.withResolvers<void>()
    severed = { path, cut: cut.resolve }
    return cut.promise
  }
  /** Changes the next answer of `path`, as another version of the application would. */
  function rewriteAnswer(path: string, change: (body: string) => string) {
    rewritten = { path, change }
  }
  /** What `https://boutique.test` answers to the application from now on. */
  function answerLinks(answer: RequestListener) {
    visited = answer
  }
  async function cleanup() {
    if (server?.pid && server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit')
      server.kill()
      await exited
    }
    for (const listener of [proxy, site])
      if (listener?.listening) await new Promise<void>((done) => listener.close(() => done()))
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
        'export default async function render(page: any) {',
        `export default async function render(page: any) {
  if (page.component === 'error' && page.url === '/test/emergency') {
    throw new Error('INTERNAL_TEST_DETAIL')
  }`
      )
    )
    const port = await allocatePort()
    const baseUrl = `http://localhost:${port}`
    await run(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=localhost',
        '-addext',
        'subjectAltName=DNS:localhost,DNS:boutique.test',
        '-keyout',
        'localhost.key',
        '-out',
        'localhost.crt',
      ],
      { cwd: directory }
    )
    const [key, cert] = await Promise.all(
      ['localhost.key', 'localhost.crt'].map((file) => readFile(join(directory, file)))
    )
    proxy = createHttpsServer({ key, cert }, (incoming, outgoing) => {
      const upstream = request(
        baseUrl + incoming.url,
        {
          method: incoming.method,
          headers: {
            ...incoming.headers,
            'X-Forwarded-For': [incoming.headers['x-forwarded-for'], incoming.socket.remoteAddress]
              .filter(Boolean)
              .join(', '),
          },
        },
        async (response) => {
          if (answers) {
            const record = answers
            void buffer(response.pipe(new PassThrough())).then((body) =>
              record.push(
                [
                  incoming.method,
                  incoming.url,
                  response.statusCode,
                  JSON.stringify(response.headers),
                  body,
                ].join(' ')
              )
            )
          }
          if (held?.path === incoming.url) {
            const { prepared, released } = held!
            held = undefined
            const body = await buffer(response)
            prepared(body.toString())
            await released
            outgoing.writeHead(response.statusCode!, response.headers).end(body)
            return
          }
          if (severed?.path === incoming.url) {
            const { cut } = severed!
            severed = undefined
            const body = await buffer(response)
            outgoing.writeHead(response.statusCode!, response.headers)
            outgoing.write(body.subarray(0, Math.min(100, body.length - 1)), () => {
              outgoing.destroy()
              cut()
            })
            return
          }
          if (rewritten?.path === incoming.url) {
            const { change } = rewritten!
            rewritten = undefined
            const body = await buffer(response)
            const headers = { ...response.headers }
            delete headers['content-length']
            outgoing.writeHead(response.statusCode!, headers).end(change(body.toString()))
            return
          }
          outgoing.writeHead(response.statusCode!, response.headers)
          response.pipe(outgoing)
        }
      )
      upstream.on('error', () => outgoing.writeHead(502).end())
      incoming.pipe(upstream)
    }).listen(0)
    await once(proxy, 'listening')
    const address = proxy.address()
    if (typeof address !== 'object' || !address) throw new Error('Missing HTTPS proxy address')
    site = createHttpsServer({ key, cert }, (incoming, outgoing) => visited(incoming, outgoing))
    site.listen(0, '127.0.0.1')
    await once(site, 'listening')
    const siteAddress = site.address()
    if (typeof siteAddress !== 'object' || !siteAddress) throw new Error('Missing shop address')
    const httpsUrl = `https://localhost:${address.port}`
    const env = {
      ...process.env,
      NODE_ENV: 'production',
      LOG_LEVEL: 'info',
      HOST: '127.0.0.1',
      PORT: String(port),
      APP_URL: httpsUrl,
      APP_KEY: 'browser_fixture_only_key_32_characters_minimum',
      APP_NAME: 'Gifts',
      TRUSTED_PROXIES: trustedProxies ?? '',
      SESSION_DRIVER: 'database',
      STORAGE_PATH: join(directory, 'storage'),
      ...vapidEnvironment(),
      // Read by the fixture routes only.
      FIXTURE_SITE_PORT: String(siteAddress.port),
      FIXTURE_SITE_CA: join(directory, 'localhost.crt'),
    }
    await run(process.execPath, ['ace', 'build'], { cwd: directory, env, timeout: 90000 })
    const command = (...args: string[]) =>
      run(process.execPath, ['ace', ...args], {
        cwd: join(directory, 'build'),
        env,
        timeout: 10000,
      })
    await command('migration:run', '--force', '--no-schema-generate')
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
      if (response?.ok)
        return {
          baseUrl,
          httpsUrl,
          databasePath: join(directory, 'storage', 'db.sqlite3'),
          cleanup,
          logs: () => output,
          command,
          holdAnswer,
          cutAnswer,
          rewriteAnswer,
          recordAnswers,
          answerLinks,
        }
      await setTimeout(100)
    }
    throw new Error(`Production server did not start: ${output}`)
  } catch (error) {
    await cleanup()
    throw error
  }
}
