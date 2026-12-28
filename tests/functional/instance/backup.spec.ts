import { execFileSync } from 'node:child_process'
import fs, {
  chmod,
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { mock } from 'node:test'
import ace from '@adonisjs/core/services/ace'
import app from '@adonisjs/core/services/app'
import db from '@adonisjs/lucid/services/db'
import type { Assert } from '@japa/assert'
import { test } from '@japa/runner'
import { createBackup } from '#services/backup'
import { demoPeople } from '#services/demo_account'
import env from '#start/env'
import { managerSession } from '#tests/helpers/managers'
import { makeList } from '#tests/helpers/lists'
import { clearPeople } from '#tests/helpers/reservations'
import { makeImage, makeWish } from '#tests/helpers/wishes'

const [, lea] = demoPeople
const storage = app.makePath(env.get('STORAGE_PATH')!)
const backups = join(storage, 'backups')
/** Makes a backup, and returns the exit code. */
async function run() {
  const { exitCode } = await ace.exec('db:backup', [])
  return exitCode
}
async function entriesOf(folder: string) {
  const entries = await readdir(folder)
  return entries.sort()
}
async function modeOf(path: string) {
  const { mode } = await stat(path)
  return mode & 0o777
}
const files = (id: string) => [`images/${id}-1200.webp`, `images/${id}-400.webp`]
async function archives() {
  const entries = await entriesOf(backups)
  return entries.filter((name) => name.endsWith('.tar'))
}
const days = (count: number) => new Date(Date.UTC(2020, 0, 1 + count))
const nameOf = (date: Date) => `gifts-${date.toISOString().replace(/[:.]/g, '-')}.tar`

/** Unpacks an archive as the documented restoration does, and gives what it holds. */
async function opened(name: string) {
  const directory = await mkdtemp(join(tmpdir(), 'gifts-backup-'))
  try {
    execFileSync('tar', ['-xf', join(backups, name), '-C', directory])
    const copy = new DatabaseSync(join(directory, 'db.sqlite3'))
    try {
      const images = await entriesOf(join(directory, 'images'))
      return {
        entries: await entriesOf(directory),
        images: images.map((file) => `images/${file}`),
        check: copy.prepare('PRAGMA integrity_check').all().map(Object.values),
        wishes: copy
          .prepare('SELECT title FROM wishes ORDER BY title')
          .all()
          .map((row) => row.title),
        contents: await Promise.all(
          images.map((file) => readFile(join(directory, 'images', file)))
        ),
      }
    } finally {
      copy.close()
    }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

/** Does something as soon as the database is copied, and returns what stops that. */
function afterCopy(action: (copy: string) => Promise<unknown>) {
  const real = db.rawQuery
  const copying = async (sql: string, bindings: [string]) => {
    await real.call(db, sql, bindings)
    if (sql.startsWith('VACUUM')) await action(bindings[0])
  }
  db.rawQuery = copying as unknown as typeof real
  return () => {
    db.rawQuery = real
  }
}

/** What a failing disk does to a table the backup itself does not read. */
async function erasePage(path: string) {
  const copy = new DatabaseSync(path)
  const { rootpage } = copy
    .prepare("SELECT rootpage FROM sqlite_schema WHERE name = 'notifications'")
    .get() as { rootpage: number }
  copy.close()
  await using file = await open(path, 'r+')
  await file.write(Buffer.alloc(4096), 0, 4096, (rootpage - 1) * 4096)
}

/** A failed run says so, and leaves the folder as it was. */
async function assertFails(assert: Assert) {
  const before = await entriesOf(backups)
  assert.equal(await run(), 1)
  assert.deepEqual(await entriesOf(backups), before)
}

test.group('db:backup command', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await rm(backups, { recursive: true, force: true })
      await rm(join(storage, 'images'), { recursive: true, force: true })
    }
    await clear()
    return clear
  })

  test('DEP-1 the archive holds a sound copy of the database, and every image', async ({
    assert,
    client,
  }) => {
    await managerSession(client, lea)
    const image = await makeImage(lea.id)
    await makeWish(await makeList(lea.id), 'Théière', { image_id: image })
    // A file without a row, as an interrupted sending leaves it.
    await writeFile(join(storage, 'images', 'lost-400.webp'), 'lost')
    const exitCode = await run()
    assert.equal(exitCode, 0)
    const [name, ...others] = await archives()
    assert.deepEqual(others, [])
    assert.match(name!, /^gifts-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z\.tar$/)
    assert.deepEqual(await readdir(backups), [name])
    const archive = await opened(name!)
    assert.deepEqual(archive.entries, ['db.sqlite3', 'images'])
    assert.deepEqual(archive.check, [['ok']])
    assert.deepEqual(archive.wishes, ['Théière'])
    assert.deepEqual(archive.images, files(image))
    const originals = await Promise.all(files(image).map((file) => readFile(join(storage, file))))
    assert.deepEqual(archive.contents, originals)
  })

  test('DEP-1 the fifteenth backup deletes the oldest, and nothing it did not make', async ({
    assert,
  }) => {
    await mkdir(backups)
    const old = Array.from({ length: 14 }, (_, day) => nameOf(days(day)))
    for (const name of old) await writeFile(join(backups, name), name)
    const foreign = [
      'avant-travaux.tar',
      'gifts-2019-01-01.tar',
      'gifts-2019-02-31T00-00-00-000Z.tar',
      'gifts-2099-02-31T00-00-00-000Z.tar',
      `${nameOf(days(-1))}.gz`,
      `copie-${nameOf(days(-1))}`,
    ]
    for (const name of foreign) await writeFile(join(backups, name), name)
    // The right name is not enough.
    await mkdir(join(backups, nameOf(days(-2))))
    await symlink(old[5]!, join(backups, nameOf(days(-3))))
    const kept = [...foreign, nameOf(days(-2)), nameOf(days(-3))]
    assert.equal(await run(), 0)
    const left = await readdir(backups)
    assert.lengthOf(left, 14 + kept.length)
    assert.includeMembers(left, [...kept, ...old.slice(1)])
    assert.notInclude(left, old[0])
  })

  test('A backup made while the clock is late is kept', async ({ assert }) => {
    await mkdir(backups)
    for (let day = 0; day < 14; day++) await writeFile(join(backups, nameOf(days(day))), '')
    mock.timers.enable({ apis: ['Date'], now: days(-10) })
    let name: string
    try {
      name = await createBackup()
    } finally {
      mock.timers.reset()
    }
    // Named after the latest one, or the next backup would take it for the oldest.
    assert.equal(name, nameOf(new Date(days(13).getTime() + 1)))
    const left = await archives()
    assert.lengthOf(left, 14)
    assert.include(left, name)
    assert.notInclude(left, nameOf(days(0)))
  })

  test('Two backups that cross while the clock is late both stay, with the twelve latest', async ({
    assert,
  }) => {
    await mkdir(backups)
    for (let day = 0; day < 14; day++) await writeFile(join(backups, nameOf(days(day))), '')
    mock.timers.enable({ apis: ['Date'], now: days(-10) })
    let names: string[]
    try {
      names = await Promise.all([createBackup(), createBackup()])
    } finally {
      mock.timers.reset()
    }
    const latest = Array.from({ length: 12 }, (_, index) => nameOf(days(index + 2)))
    assert.deepEqual(await archives(), [...latest, ...[...names].sort()])
  })

  test('A backup that cannot be made sure of leaves no archive, and deletes none', async ({
    assert,
  }) => {
    await mkdir(backups)
    for (let day = 0; day < 15; day++) await writeFile(join(backups, nameOf(days(day))), '')
    await using folder = await open(backups)
    const handle = Object.getPrototypeOf(folder) as typeof folder
    const { sync } = handle
    // A folder is only synced once the archive has its name.
    const failing = mock.method(handle, 'sync', async function (this: typeof folder) {
      const entry = await this.stat()
      if (entry.isDirectory()) throw new Error('broken disk')
      return sync.call(this)
    })
    try {
      await assertFails(assert)
    } finally {
      failing.mock.restore()
    }
  })

  test('A backup is done once its archive is there, even when nothing old can be deleted', async ({
    assert,
  }) => {
    await mkdir(backups)
    for (let day = 0; day < 14; day++) await writeFile(join(backups, nameOf(days(day))), '')
    const failing = mock.method(fs, 'rm', async () => {
      throw new Error('broken disk')
    })
    syncBuiltinESMExports()
    const warnings: string[] = []
    let name: string
    let exitCode: number | undefined
    try {
      name = await createBackup((message) => warnings.push(message))
      exitCode = await run()
    } finally {
      failing.mock.restore()
      syncBuiltinESMExports()
    }
    assert.equal(exitCode, 0)
    assert.lengthOf(warnings, 2)
    for (const warning of warnings) assert.include(warning, 'broken disk')
    assert.lengthOf(await archives(), 16)
    const { check } = await opened(name)
    assert.deepEqual(check, [['ok']])
    assert.equal(await run(), 0)
    assert.lengthOf(await archives(), 14)
  })

  test('Two backups at the same instant are both whole, and neither replaces the other', async ({
    assert,
    client,
  }) => {
    await managerSession(client, lea)
    const image = await makeImage(lea.id)
    mock.timers.enable({ apis: ['Date'], now: days(0) })
    let names: string[]
    try {
      names = await Promise.all([createBackup(), createBackup()])
    } finally {
      mock.timers.reset()
    }
    assert.deepEqual(await entriesOf(backups), [...names].sort())
    assert.lengthOf(new Set(names), 2)
    for (const name of names) {
      const { images } = await opened(name)
      assert.deepEqual(images, files(image))
    }
  })

  test('Only the user of the container reads an archive, and no address serves it', async ({
    assert,
    client,
  }) => {
    const mask = process.umask(0)
    try {
      await run()
    } finally {
      process.umask(mask)
    }
    const [name] = await archives()
    assert.equal(await modeOf(join(backups, name!)), 0o600)
    assert.equal(await modeOf(backups), 0o700)
    for (const path of [
      `/backups/${name}`,
      `/storage/backups/${name}`,
      `/${env.get('STORAGE_PATH')}/backups/${name}`,
      `/images/..%2Fbackups%2F${name}/400`,
      `/assets/..%2F..%2F..%2Fstorage%2Fbackups%2F${name}`,
    ]) {
      const response = await client.get(path).redirects(0)
      assert.notEqual(response.status(), 200, path)
    }
  })

  test('A picture the maintenance deletes during the copy does not stop it', async ({
    assert,
    client,
  }) => {
    await managerSession(client, lea)
    const kept = await makeImage(lea.id)
    const leaving = await makeImage(lea.id)
    const restore = afterCopy(async () => {
      await db.from('images').where('id', leaving).delete()
      for (const file of files(leaving)) await rm(join(storage, file))
    })
    let name: string
    try {
      name = await createBackup()
    } finally {
      restore()
    }
    const { images } = await opened(name)
    assert.deepEqual(images, [...files(kept), ...files(leaving)].sort())
  })

  test('A failed backup leaves no archive, deletes none, and says so: {cause}')
    .with([{ cause: 'a missing picture' }, { cause: 'an unsound copy' }, { cause: 'a full disk' }])
    .run(async ({ assert, client }, { cause }) => {
      await managerSession(client, lea)
      const image = await makeImage(lea.id)
      await mkdir(backups)
      for (let day = 0; day < 15; day++) await writeFile(join(backups, nameOf(days(day))), '')
      const tools = await mkdtemp(join(tmpdir(), 'gifts-tools-'))
      const path = process.env.PATH
      let restore = () => {}
      try {
        if (cause === 'a missing picture') await rm(join(storage, files(image)[1]!))
        if (cause === 'an unsound copy') restore = afterCopy(erasePage)
        if (cause === 'a full disk') {
          // What the archiver writes before the disk is full, and how it ends.
          await writeFile(
            join(tools, 'tar'),
            '#!/bin/sh\necho start\necho "No space left" >&2\nexit 1\n'
          )
          await chmod(join(tools, 'tar'), 0o755)
          process.env.PATH = `${tools}:${path}`
        }
        await assertFails(assert)
      } finally {
        process.env.PATH = path
        restore()
        await rm(tools, { recursive: true, force: true })
      }
    })

  test('What a killed backup left goes away a day later, never what another one is writing', async ({
    assert,
  }) => {
    await mkdir(backups)
    const [stale, running, foreign] = ['.partial-aB3dEf', '.partial-zY9xWv', '.partial-notes.d']
    for (const name of [stale, running, foreign]) {
      await mkdir(join(backups, name))
      await writeFile(join(backups, name, 'archive.tar'), 'half')
    }
    const yesterday = new Date(Date.now() - 13 * 3_600_000)
    for (const name of [stale, foreign]) await utimes(join(backups, name), yesterday, yesterday)
    assert.equal(await run(), 0)
    const left = await readdir(backups)
    assert.notInclude(left, stale)
    assert.includeMembers(left, [running, foreign])
    assert.lengthOf(await archives(), 1)
  })

  test('A folder that cannot be written fails without touching the data', async ({ assert }) => {
    await writeFile(backups, 'not a folder')
    assert.equal(await run(), 1)
    assert.equal(await readFile(backups, 'utf8'), 'not a folder')
  })
})
