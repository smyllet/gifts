import { execFileSync } from 'node:child_process'
import { createHash, randomBytes, randomUUID, randomUUIDv7 } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from '@japa/runner'
import { docker, getFreePort, projectRoot, waitForHealth } from '#tests/helpers/docker'

const appKey = 'dep1_test_only_app_key_32_characters_long'

/** Runs a script on the database of the container, with its own `better-sqlite3` and `sharp`. */
const inside = (container: string, script: string) =>
  docker([
    'exec',
    container,
    'node',
    '-e',
    `const db = new (require('better-sqlite3'))('/app/storage/db.sqlite3', { timeout: 5000 });
    (async () => { ${script} })().then(() => db.close())`,
  ])

const shell = (container: string, script: string) =>
  docker(['exec', container, 'sh', '-euc', script])

/** The commands of the guide that contain `mark`, for this archive. */
async function documented(mark: string, archive = '') {
  const guide = await readFile(join(projectRoot, 'docs/deployment.md'), 'utf8')
  const blocks = [...guide.matchAll(/^ *```sh\n(.*?)^ *```$/gms)].map(([, commands]) => commands!)
  const found = blocks.filter((commands) => commands.includes(mark))
  if (found.length !== 1) throw new Error(`${found.length} blocks of the guide contain ${mark}`)
  return found[0]!.replace(/^ *archive=.*$/m, `archive=${archive}`)
}

/** The image of the CI, or one built for this run. */
function takeImage(runId: string) {
  if (process.env.DOCKER_IMAGE) return process.env.DOCKER_IMAGE
  const image = `gifts-dep1-test:${runId}`
  docker(['build', '--platform', 'linux/amd64', '-t', image, '.'])
  return image
}

function dropImage(image: string) {
  if (!process.env.DOCKER_IMAGE) docker(['rmi', '-f', image])
}

test.group('Backup in the Docker image', () => {
  test('DEP-1 an archive restored with the commands of the guide gives the data and the images back', async ({
    assert,
  }) => {
    const runId = randomUUID().slice(0, 8)
    const image = takeImage(runId)
    const folder = await mkdtemp(join(tmpdir(), 'gifts-dep1-'))
    const port = await getFreePort()
    const project = `gifts-dep1-${runId}`
    const container = `${project}-app-1`
    const url = `http://127.0.0.1:${port}`
    const override = join(folder, 'override.yml')
    await writeFile(
      override,
      `services:\n  app:\n    image: ${image}\n    ports: !override ['127.0.0.1:${port}:3333']\n`
    )
    const run = (commands: string) =>
      execFileSync('sh', ['-c', commands], {
        cwd: folder,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          COMPOSE_DISABLE_ENV_FILE: '1',
          COMPOSE_PROJECT_NAME: project,
          COMPOSE_FILE: `${join(projectRoot, 'compose.example.yml')}:${override}`,
          APP_KEY: appKey,
          APP_URL: 'https://gifts.example.test',
          TRUSTED_PROXIES: '127.0.0.1',
        },
      })

    const [person, list, wish, picture] = [1, 2, 3, 4].map(() => randomUUIDv7())
    const page = `${url}/p/${randomBytes(32).toString('base64url')}`
    const token = page.split('/').at(-1)
    const read = async () => {
      const answer = await fetch(page)
      const images = []
      for (const size of [400, 1200]) {
        const response = await fetch(`${page}/images/${picture}/${size}`)
        const content = createHash('sha256')
          .update(await response.bytes())
          .digest('hex')
        images.push({ status: response.status, content: response.ok && content })
      }
      const html = await answer.text()
      const [named, added] = ['Lanterne', 'Girouette'].map((title) => html.includes(title))
      return { status: answer.status, named, added, images }
    }

    try {
      run('docker compose up -d')
      await waitForHealth(url, container)
      inside(
        container,
        `db.prepare('INSERT INTO people (id, name) VALUES (?, ?)').run('${person}', 'Églantelle');
          db.prepare('INSERT INTO lists (id, person_id, name) VALUES (?, ?, ?)').run('${list}', '${person}', 'Solstice');
          const image = require('sharp')({ create: { width: 1200, height: 800, channels: 3, background: '#a03050' } }).webp();
          require('fs').mkdirSync('/app/storage/images', { recursive: true });
          for (const size of [400, 1200]) await image.clone().resize({ width: size }).toFile('/app/storage/images/${picture}-' + size + '.webp');
          db.prepare('INSERT INTO images (id, width, height) VALUES (?, 1200, 800)').run('${picture}');
          db.prepare('INSERT INTO wishes (id, list_id, title, position, image_id) VALUES (?, ?, ?, 0, ?)').run('${wish}', '${list}', 'Lanterne', '${picture}');
          db.prepare('INSERT INTO share_links (id, list_id, token) VALUES (?, ?, ?)').run('${randomUUIDv7()}', '${list}', '${token}');`
      )
      const before = await read()
      assert.equal(before.status, 200)
      assert.isTrue(before.named)
      assert.deepEqual(
        before.images.map(({ status }) => status),
        [200, 200]
      )

      const archive = /gifts-\S+\.tar/.exec(
        run('docker compose exec -T app node ace db:backup')
      )![0]
      assert.equal(
        shell(container, `stat -c '%U %a' storage/backups storage/backups/${archive}`),
        'node 700\nnode 600'
      )

      // The copy kept on another machine.
      docker(['cp', `${container}:/app/storage/backups/${archive}`, folder])

      // Nothing moves under an application that runs, even one that nobody has opened yet.
      run('docker compose restart app')
      await waitForHealth(url, container)
      const early = await documented('db:restore', archive)
      const running = run(`(${early.replace('docker compose stop app &&', '')}) 2>&1 || true`)
      assert.include(running, 'stop it first')
      assert.deepEqual(await read(), before)

      // An archive cut short changes nothing, not even one that `tar` finds whole.
      const cut = 'gifts-2020-01-31T02-15-00-000Z.tar'
      for (const cutting of [
        `head -c 20000 storage/backups/${archive} > storage/backups/${cut}`,
        `rm storage/backups/${cut}
          mkdir /tmp/cut
          tar -xf storage/backups/${archive} -C /tmp/cut db.sqlite3
          tar -cf storage/backups/${cut} -C /tmp/cut db.sqlite3`,
      ]) {
        shell(container, cutting)
        const refused = run(`(${await documented('db:restore', cut)}) 2>&1 || true`)
        assert.include(refused, 'Nothing restored')
        assert.equal(docker(['inspect', '-f', '{{.State.Running}}', container]), 'false')
        run('docker compose up -d')
        await waitForHealth(url, container)
        assert.deepEqual(await read(), before)
        assert.equal(shell(container, 'ls -d storage/*restor* || true'), '')
      }

      inside(container, `db.prepare('DELETE FROM wishes').run()`)
      shell(container, 'rm storage/images/*')
      const lost = await read()
      assert.isFalse(lost.named)
      assert.deepEqual(
        lost.images.map(({ status }) => status),
        [404, 404]
      )

      const restored = run(await documented('db:restore', archive))
      assert.include(restored, 'Restored')
      await waitForHealth(url, container)
      assert.deepEqual(await read(), before)

      // The backup that the guide makes before restoring an older one is the way back.
      inside(
        container,
        `db.prepare('UPDATE wishes SET title = ?').run('Boussole');
          const image = require('sharp')({ create: { width: 1200, height: 800, channels: 3, background: '#3050a0' } }).webp();
          for (const size of [400, 1200]) await image.clone().resize({ width: size }).toFile('/app/storage/images/${picture}-' + size + '.webp');`
      )
      const current = await read()
      assert.isFalse(current.named)
      assert.notDeepEqual(current.images, before.images)
      // Someone still adds a Wish at the very moment the application is told to stop.
      await writeFile(
        join(folder, 'last-write.js'),
        `require('better-sqlite3')('/app/storage/db.sqlite3', { timeout: 5000 })
          .prepare('INSERT INTO wishes (id, list_id, title, position) VALUES (?, ?, ?, 1)')
          .run('${randomUUIDv7()}', '${list}', 'Girouette')`
      )
      const lastWrite = `docker() {
        if [ "$2" = stop ] && [ -e last-write.js ]; then
          command docker exec ${container} node -e "$(cat last-write.js)" || return
          rm last-write.js
        fi
        command docker "$@"
      }`
      const backUp = await documented(
        'docker compose stop app &&\n     docker compose run --rm -T --entrypoint node app ace db:backup'
      )
      const kept = /gifts-\S+\.tar/.exec(run(`${lastWrite}\n${backUp}`))![0]
      run(`${lastWrite}\n${await documented('db:restore', archive)}`)
      await waitForHealth(url, container)
      assert.deepEqual(await read(), before)
      run(backUp)
      run(await documented('db:restore', kept))
      await waitForHealth(url, container)
      assert.deepEqual(await read(), { ...current, added: true })

      // A new server only has the copy.
      run('docker compose down --volumes')
      run('docker compose up --no-start')
      run(await documented('db:import', archive))
      run(await documented('db:restore', archive))
      await waitForHealth(url, container)
      assert.deepEqual(await read(), before)
      assert.equal(
        shell(container, `stat -c '%U %a' storage/backups storage/backups/${archive}`),
        'node 700\nnode 600'
      )

      // A restoration killed halfway: the container does not start on what it left.
      shell(container, 'echo "{}" > storage/restore-unfinished')
      run('docker compose stop app')
      docker(['start', container])
      const restarts = () => docker(['inspect', '-f', '{{.RestartCount}}', container])
      const deadline = Date.now() + 30_000
      while (restarts() === '0' && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 250))
      }
      assert.notEqual(restarts(), '0')
      assert.include(run('docker compose logs --tail 5 app 2>&1'), 'A restoration was interrupted')
      await assert.rejects(() => fetch(`${url}/health/live`))
    } finally {
      run('docker compose down --volumes --remove-orphans')
      await rm(folder, { recursive: true, force: true })
      dropImage(image)
    }
  })

  test('DEP-1 a full disk fails the backup and leaves every earlier archive', async ({
    assert,
  }) => {
    const runId = randomUUID().slice(0, 8)
    const image = takeImage(runId)
    const container = `gifts-dep1-full-${runId}`
    const port = await getFreePort()
    try {
      docker([
        'run',
        '-d',
        '--name',
        container,
        '-p',
        `127.0.0.1:${port}:3333`,
        '--tmpfs',
        '/app/storage:size=32m,uid=1000,gid=1000',
        '-e',
        `APP_KEY=${appKey}`,
        '-e',
        'APP_URL=https://gifts.example.test',
        image,
      ])
      await waitForHealth(`http://127.0.0.1:${port}`, container)
      // Room for the copy of the database, not for the archive made from it.
      shell(
        container,
        `mkdir -m 700 storage/backups
          for day in $(seq 10 24); do echo old > "storage/backups/gifts-2020-01-\${day}T02-15-00-000Z.tar"; done
          dd if=/dev/zero of=storage/filler bs=64k 2> /dev/null || true
          database=$(stat -c %s storage/db.sqlite3)
          truncate -s $(($(stat -c %s storage/filler) - database * 3 / 2)) storage/filler`
      )
      const archives = () => shell(container, 'ls -A storage/backups')
      const before = archives()
      assert.lengthOf(before.split('\n'), 15)

      const backup = 'node ace db:backup 2>&1; echo "exit=$?"'
      const failed = docker(['exec', container, 'sh', '-c', backup])
      assert.include(failed, 'Unable to write the archive')
      assert.include(failed, 'No space left')
      assert.include(failed, 'exit=1')
      assert.equal(archives(), before)

      shell(container, 'rm storage/filler')
      assert.include(docker(['exec', container, 'sh', '-c', backup]), 'exit=0')
      assert.lengthOf(archives().split('\n'), 14)
    } finally {
      docker(['rm', '-f', container])
      dropImage(image)
    }
  })
})
