import { execFile, execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import {
  chmod,
  link,
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { text } from 'node:stream/consumers'
import { setTimeout } from 'node:timers/promises'
import app from '@adonisjs/core/services/app'
import { test } from '@japa/runner'

const name = 'gifts-2026-01-31T02-15-00-000Z.tar'
const absent = 'gifts-2020-01-31T02-15-00-000Z.tar'
const items = ['db.sqlite3', 'db.sqlite3-shm', 'db.sqlite3-wal', 'images']
const lamp = '0198c0de-0000-7000-8000-000000000001'
const files = [`${lamp}-400.webp`, `${lamp}-1200.webp`]

/** The folders of the running test. */
const here = { folder: '', storage: '' }

/** Runs a command on this storage as the container does: alone in its process. */
const command = (args: string[], input: string | Promise<Buffer> = '', preload?: string) =>
  launch(['ace', ...args], input, preload)

async function launch(args: string[], input: string | Promise<Buffer> = '', preload?: string) {
  const child = spawn(process.execPath, args, {
    cwd: app.makePath(),
    // Only what should have been refused at once lasts that long.
    timeout: 20_000,
    killSignal: 'SIGKILL',
    env: {
      ...process.env,
      STORAGE_PATH: here.storage,
      ...(preload && { NODE_OPTIONS: `--import=${preload}` }),
    },
  })
  child.stdin.on('error', () => {})
  child.stdin.end(typeof input === 'string' ? input && (await readFile(input)) : await input)
  const [[code, signal], out, error] = await Promise.all([
    once(child, 'close') as Promise<[number | null, string | null]>,
    text(child.stdout),
    text(child.stderr),
  ])
  return { code, signal, said: out + error }
}

async function makeData(directory: string, note: string, content = note) {
  await mkdir(join(directory, 'images'), { recursive: true })
  const database = new DatabaseSync(join(directory, 'db.sqlite3'))
  database.exec(`CREATE TABLE images (id TEXT); INSERT INTO images VALUES ('${lamp}');
    CREATE TABLE notes (content TEXT); INSERT INTO notes VALUES ('${note}')`)
  database.close()
  for (const file of files) await writeFile(join(directory, 'images', file), `${file} ${content}`)
}

/** What a dying disk may leave, with journals: the restoration is the way out of it. */
async function damage() {
  for (const item of items.slice(0, 3)) await writeFile(join(here.storage, item), `damaged ${item}`)
}

const pack = (path: string, content: string[]) =>
  execFileSync('tar', ['-cf', path, '-C', join(here.folder, 'archived'), ...content])

interface Member {
  name: string
  content?: Buffer | string
  mode?: number
  type?: string
  prefix?: string
  /** Written as they are, instead of the size in octal. */
  size?: Buffer
  padding?: string
}

/** One entry of an archive, written by hand: no `tar` accepts to make all of these. */
function packEntry(member: Member) {
  const { name: path, content = '', mode = 0o644, type = '0', prefix = '' } = member
  const body = Buffer.from(content)
  const header = Buffer.alloc(512)
  const octal = (value: number, width: number) => value.toString(8).padStart(width, '0')
  header.write(path, 0, 100)
  header.write(octal(mode, 7), 100)
  header.write(octal(body.length, 11), 124)
  member.size?.copy(header, 124)
  header.write(octal(0, 11), 136)
  header.write(' '.repeat(8), 148)
  header.write(type, 156)
  header.write('ustar\x0000', 257)
  header.write(prefix, 345)
  const sum = header.reduce((total, byte) => total + byte, 0)
  header.write(`${octal(sum, 6)}\0 `, 148)
  return Buffer.concat([header, body, Buffer.alloc(-body.length & 511, member.padding)])
}

/** A size as GNU tar writes it from 8 GiB on. */
function binarySize(value: number) {
  const field = Buffer.alloc(12)
  field.writeBigInt64BE(BigInt(value), 4)
  field[0] = 0x80
  return field
}

/** The entries of a whole archive, all with these rights if any are given. */
async function wholeMembers(mode?: number): Promise<Member[]> {
  const read = (path: string) => readFile(join(here.folder, 'archived', path))
  return [
    { name: 'db.sqlite3', content: await read('db.sqlite3'), mode },
    { name: 'images/', type: '5', mode: mode ?? 0o755 },
    { name: `images/${files[0]}`, content: await read(`images/${files[0]}`), mode },
    { name: `images/${files[1]}`, content: await read(`images/${files[1]}`), mode },
  ]
}

const ending = Buffer.alloc(1024)
const assemble = (members: Member[]) => Buffer.concat([...members.map(packEntry), ending])

/** An archive with one entry that `db:backup` never writes. */
async function misnamed(flaw: string) {
  const members = await wholeMembers()
  const [database, folder, image] = members as [Member, Member, Member]
  const { content } = database
  const another = { name: `images/${lamp.replace(/1$/, '2')}-400.webp`, content: 'other' }
  const added: Record<string, Member> = {
    'the database twice': database,
    'the folder twice': folder,
    'an image twice': image,
    'an absolute path': { name: '/db.sqlite3', content },
    'a path from the current folder': { name: './db.sqlite3', content },
    'a path through a parent': { name: 'images/../db.sqlite3', content },
    'a path from a parent': { name: '../db.sqlite3', content },
    'a doubled slash': { name: `images//${files[0]}`, content: 'other' },
    'a line break': { name: `db.sqlite3\nimages/${files[0]}`, content },
    'an escaped line break': { name: 'db.sqlite3\\n', content },
    'an unknown image': { name: 'images/other.webp', content: 'other' },
    'a long name': { name: '././@LongLink', content: 'db.sqlite3\0', type: 'L' },
    'an extended header': { name: 'db.sqlite3', content: '19 path=db.sqlite3\n', type: 'x' },
    'a name in two parts': { ...another, prefix: 'images' },
  }
  if (flaw === 'an entry after the end') {
    return Buffer.concat([assemble(members), assemble([another])])
  }
  if (flaw === 'only an absolute path') {
    return assemble([{ ...database, name: '/db.sqlite3' }, ...members.slice(1)])
  }
  return assemble([...members, added[flaw]!])
}

/** Every file that the application reads, and what it holds. */
async function data() {
  const found: Record<string, string> = {}
  for (const item of await readdir(here.storage, { recursive: true, withFileTypes: true })) {
    const path = join(item.parentPath, item.name)
    const relative = path.slice(here.storage.length + 1)
    if (!item.isFile() || !items.includes(relative.split('/')[0]!)) continue
    found[relative] = await readFile(path, 'base64')
  }
  return found
}

/** Packs an archive whose images and database can all be read, but that holds something else. */
async function packStranger(path: string, stranger: string) {
  const archived = join(here.folder, 'archived')
  const image = join(archived, 'images', files[0]!)
  const replaced = {
    'a link in place of the database': join(archived, 'db.sqlite3'),
    'a link in place of the images': join(archived, 'images'),
    'a link in place of an image': image,
  }[stranger]
  if (replaced) {
    const target = join(here.folder, 'elsewhere')
    await rename(replaced, target)
    await symlink(target, replaced)
  }
  const other = join(archived, 'images', 'other')
  if (stranger === 'a link that no row knows') await symlink(image, other)
  if (stranger === 'a second name of a file') await link(image, other)
  if (stranger === 'a pipe') execFileSync('mkfifo', [other])
  const journal = 'db.sqlite3-wal'
  if (stranger === 'a journal of the database') await writeFile(join(archived, journal), '')
  pack(path, ['db.sqlite3', 'images', ...(stranger.includes('journal') ? [journal] : [])])
}

const isArchived = async () => {
  const { [`images/${files[0]}`]: image, 'db.sqlite3-wal': journal } = await data()
  const database = new DatabaseSync(join(here.storage, 'db.sqlite3'), { readOnly: true })
  const { content } = database.prepare('SELECT content FROM notes').get()!
  database.close()
  return content === 'archived' && image === btoa(`${files[0]} archived`) && journal === undefined
}

async function leftovers() {
  const entries = await readdir(here.storage)
  return entries.filter((entry) => /^(before-|restoring|restore-)/.test(entry))
}

/** Starts the container without the application itself, and tells what it launches. */
async function start() {
  const tools = join(here.folder, 'tools')
  await mkdir(tools, { recursive: true })
  await writeFile(join(tools, 'node'), '#!/bin/sh\necho "$@"\n')
  await chmod(join(tools, 'node'), 0o755)
  const child = execFile('sh', [app.makePath('docker/entrypoint.sh')], {
    env: { ...process.env, STORAGE_PATH: here.storage, PATH: `${tools}:${process.env.PATH}` },
  })
  const [[code], said] = await Promise.all([once(child, 'close'), text(child.stdout!)])
  return { code, said }
}

/** Stops the data from moving: at its `at`th step, by a failure or a power cut. */
async function preloadStop(at: number, how: string) {
  const path = join(here.folder, 'stop.mjs')
  await writeFile(
    path,
    `import fs from 'node:fs/promises'
    import { syncBuiltinESMExports } from 'node:module'
    const { rename } = fs
    let step = 0
    fs.rename = async (from, to) => {
      if (String(from).startsWith(${JSON.stringify(here.storage)})) step++
      if (${how === 'fails for good' ? `step >= ${at}` : `step === ${at}`}) {
        ${how === 'is killed' ? `process.kill(process.pid, 'SIGKILL')` : `throw new Error('broken disk')`}
      }
      return rename(from, to)
    }
    syncBuiltinESMExports()`
  )
  return path
}

/** Writes down, in their order, the operations that decide what a power cut leaves. */
async function preloadJournal() {
  const path = join(here.folder, 'journal.mjs')
  await writeFile(
    path,
    `import { appendFileSync } from 'node:fs'
    import fs from 'node:fs/promises'
    import { syncBuiltinESMExports } from 'node:module'
    const { link, open, rename, unlink } = fs
    const shown = (path) => String(path).replace(${JSON.stringify(here.storage)}, 'storage')
      .replace(/before-restore-\\w+/, 'aside').replace(/\\.partial-\\w+/, 'work')
    const note = (...words) =>
      appendFileSync(${JSON.stringify(join(here.folder, 'journal'))}, words.join(' ') + '\\n')
    fs.open = async (path, ...rest) => {
      const file = await open(path, ...rest)
      const sync = file.sync.bind(file)
      file.sync = async () => {
        await sync()
        note('sync', shown(path))
      }
      return file
    }
    fs.rename = async (from, to) => {
      await rename(from, to)
      note('move', shown(from), shown(to))
    }
    fs.link = async (from, to) => {
      await link(from, to)
      note('link', shown(from), shown(to))
    }
    fs.unlink = async (path) => {
      await unlink(path)
      note('unlink', shown(path))
    }
    syncBuiltinESMExports()`
  )
  return path
}

async function operations() {
  const lines = await readFile(join(here.folder, 'journal'), 'utf8')
  return lines.trim().split('\n')
}

/**
 * Breaks the disk right after the restoration is declared over: once, or for the marker too, or
 * again at the end of the return to the previous data.
 */
async function preloadLastSync(isMarkerRefused = false, times = 1) {
  const path = join(here.folder, 'last-sync.mjs')
  await writeFile(
    path,
    `import fs from 'node:fs/promises'
    import { syncBuiltinESMExports } from 'node:module'
    const { open, unlink } = fs
    let isOver = false
    let isBroken = false
    let left = ${times}
    fs.unlink = async (path) => {
      await unlink(path)
      isOver ||= String(path).endsWith('restore-unfinished')
    }
    fs.open = async (path, ...rest) => {
      if (isBroken && String(path).endsWith('restore-unfinished')) throw new Error('disk refused')
      const file = await open(path, ...rest)
      if (isOver && path === ${JSON.stringify(here.storage)}) {
        isOver = false
        isBroken = ${isMarkerRefused}
        if (!--left) fs.unlink = unlink
        syncBuiltinESMExports()
        file.sync = async () => {
          throw new Error('broken disk')
        }
      }
      return file
    }
    syncBuiltinESMExports()`
  )
  return path
}

/** Loses the disk at the `at`th move: from then on, nothing there can be read or changed. */
async function preloadLostDisk(at: number) {
  const path = join(here.folder, 'lost-disk.mjs')
  await writeFile(
    path,
    `import sync from 'node:fs'
    import fs from 'node:fs/promises'
    import { syncBuiltinESMExports } from 'node:module'
    const { existsSync } = sync
    let step = 0
    const isLost = (path) =>
      step >= ${at} && String(path).startsWith(${JSON.stringify(here.storage)})
    for (const name of ['access', 'lstat', 'open', 'readFile', 'rename', 'rm', 'rmdir', 'stat', 'unlink']) {
      const run = fs[name]
      fs[name] = async (path, ...rest) => {
        if (name === 'rename') step++
        if (isLost(path)) throw Object.assign(new Error('broken disk'), { code: 'EIO' })
        return run(path, ...rest)
      }
    }
    sync.existsSync = (path) => !isLost(path) && existsSync(path)
    syncBuiltinESMExports()`
  )
  return path
}

test.group('db:restore and db:import commands', (group) => {
  group.each.setup(async () => {
    here.folder = await mkdtemp(join(tmpdir(), 'gifts-restore-'))
    here.storage = join(here.folder, 'storage')
    await makeData(join(here.folder, 'archived'), 'archived')
    await makeData(here.storage, 'current')
    await mkdir(join(here.storage, 'backups'), { mode: 0o700 })
    return () => rm(here.folder, { recursive: true, force: true })
  })

  test('A restoration replaces the data, and keeps the previous one aside: {state}')
    .with([{ state: 'sound' }, { state: 'damaged' }, { state: 'absent' }])
    .run(async ({ assert }, { state }) => {
      pack(join(here.storage, 'backups', name), ['db.sqlite3', 'images'])
      if (state === 'damaged') await damage()
      if (state === 'absent') {
        for (const item of items)
          await rm(join(here.storage, item), { recursive: true, force: true })
      }
      const before = await data()
      const { code, said } = await command(['db:restore', name])
      assert.equal(code, 0, said)
      assert.isTrue(await isArchived())
      const [aside, ...others] = await leftovers()
      assert.deepEqual(others, [])
      assert.include(said, `Restored. Previous data: storage/${aside}`)
      const kept = await readdir(join(here.storage, aside!))
      assert.sameMembers(kept, [...new Set(Object.keys(before).map((path) => path.split('/')[0]!))])
      const { code: started } = await start()
      assert.equal(started, 0)
    })

  test('An archive that is not whole changes nothing: {flaw}')
    .with([
      { flaw: 'cut right after the database' },
      { flaw: 'cut between two images' },
      { flaw: 'cut inside a file' },
      { flaw: 'a damaged database' },
      { flaw: 'another database' },
      { flaw: 'absent' },
      { flaw: 'a name that leaves the folder' },
    ])
    .run(async ({ assert }, { flaw }) => {
      const archive = join(here.storage, 'backups', name)
      const archived = join(here.folder, 'archived', 'db.sqlite3')
      if (flaw === 'a damaged database') {
        // In the notes: the list of the images can still be read.
        const content = await readFile(archived)
        await writeFile(archived, content.fill(7, 8192 + 100, 12_288))
      }
      if (flaw === 'another database') await writeFile(archived, '')
      const content = {
        'cut right after the database': ['db.sqlite3'],
        'cut between two images': ['db.sqlite3', `images/${files[0]}`],
      }[flaw]
      pack(archive, content ?? ['db.sqlite3', 'images'])
      if (flaw === 'cut inside a file') {
        const whole = await readFile(archive)
        await writeFile(archive, whole.subarray(0, 6000))
      }
      if (flaw === 'absent') await rm(archive)
      const asked = flaw === 'a name that leaves the folder' ? `../backups/${name}` : name
      const before = await data()
      const { code, said } = await command(['db:restore', asked])
      assert.equal(code, 1)
      assert.include(said, 'Nothing restored')
      assert.deepEqual(await data(), before)
      assert.deepEqual(await leftovers(), [])
      const { code: started } = await start()
      assert.equal(started, 0)
    })

  test(
    'An archive that holds something else than its files and folders changes nothing: {stranger}'
  )
    .with([
      { stranger: 'a link in place of the database' },
      { stranger: 'a link in place of the images' },
      { stranger: 'a link in place of an image' },
      { stranger: 'a link that no row knows' },
      { stranger: 'a second name of a file' },
      { stranger: 'a pipe' },
      { stranger: 'a journal of the database' },
    ])
    .run(async ({ assert }, { stranger }) => {
      await packStranger(join(here.storage, 'backups', name), stranger)
      const before = await data()
      const { code, said } = await command(['db:restore', name])
      assert.equal(code, 1)
      assert.include(said, 'Nothing restored: The archive holds something else than its files')
      assert.deepEqual(await data(), before)
      assert.deepEqual(await leftovers(), [])
    })

  test(
    'An archive that holds something else than its files and folders is not imported: {stranger}'
  )
    .with([
      { stranger: 'a link in place of the database' },
      { stranger: 'a link in place of the images' },
      { stranger: 'a link in place of an image' },
      { stranger: 'a link that no row knows' },
      { stranger: 'a second name of a file' },
      { stranger: 'a pipe' },
      { stranger: 'a journal of the database' },
    ])
    .run(async ({ assert }, { stranger }) => {
      const copy = join(here.folder, name)
      await packStranger(copy, stranger)
      const { code, said } = await command(['db:import', name], copy)
      assert.equal(code, 1)
      assert.include(said, 'Nothing imported: The archive holds something else than its files')
      assert.deepEqual(await readdir(join(here.storage, 'backups')), [])
    })

  test('An archive with an entry that no backup writes is refused before it is unpacked: {flaw}')
    .with([
      { flaw: 'the database twice' },
      { flaw: 'the folder twice' },
      { flaw: 'an image twice' },
      { flaw: 'an absolute path' },
      { flaw: 'only an absolute path' },
      { flaw: 'a path from the current folder' },
      { flaw: 'a path through a parent' },
      { flaw: 'a path from a parent' },
      { flaw: 'a doubled slash' },
      { flaw: 'a line break' },
      { flaw: 'an escaped line break' },
      { flaw: 'an unknown image' },
      { flaw: 'a long name' },
      { flaw: 'an extended header' },
      { flaw: 'a name in two parts' },
      { flaw: 'an entry after the end' },
    ])
    .run(async ({ assert }, { flaw }) => {
      const copy = join(here.folder, name)
      await writeFile(copy, await misnamed(flaw))
      const before = await data()
      const imported = await command(['db:import', name], copy)
      assert.equal(imported.code, 1)
      const reason = 'The archive holds something else than its files'
      assert.include(imported.said, `Nothing imported: ${reason}`)
      assert.deepEqual(await readdir(join(here.storage, 'backups')), [])
      await rename(copy, join(here.storage, 'backups', name))
      const restored = await command(['db:restore', name])
      assert.equal(restored.code, 1)
      assert.include(restored.said, `Nothing restored: ${reason}`)
      assert.deepEqual(await data(), before)
      assert.deepEqual(await leftovers(), [])
    })

  test('An archive with a damaged layout is refused before it is unpacked: {flaw}')
    .with([
      { flaw: 'no end' },
      { flaw: 'half of the end' },
      { flaw: 'an end followed by something' },
      { flaw: 'an end cut inside a block' },
      { flaw: 'something after a file' },
      { flaw: 'a negative size' },
      { flaw: 'a size larger than the archive' },
      { flaw: 'a size larger than any file' },
    ])
    .run(async ({ assert }, { flaw }) => {
      const members = await wholeMembers()
      const last = members.at(-1)!
      if (flaw === 'something after a file') last.padding = 'x'
      if (flaw === 'a negative size') last.size = Buffer.alloc(12, 0xff)
      if (flaw === 'a size larger than the archive') last.size = binarySize(2 ** 33)
      if (flaw === 'a size larger than any file') {
        last.size = binarySize(Buffer.from(last.content!).length)
        last.size[1] = 1
      }
      const whole = assemble(members)
      const cut = { 'no end': 1024, 'half of the end': 512, 'an end cut inside a block': 100 }[flaw]
      if (flaw === 'an end followed by something') whole[whole.length - 1] = 1
      const copy = join(here.folder, name)
      await writeFile(copy, whole.subarray(0, whole.length - (cut ?? 0)))
      const before = await data()
      const imported = await command(['db:import', name], copy)
      assert.equal(imported.code, 1)
      assert.match(imported.said, /Nothing imported: The archive is (damaged|not whole)/)
      assert.deepEqual(await readdir(join(here.storage, 'backups')), [])
      await rename(copy, join(here.storage, 'backups', name))
      const restored = await command(['db:restore', name])
      assert.equal(restored.code, 1)
      assert.match(restored.said, /Nothing restored: The archive is (damaged|not whole)/)
      assert.deepEqual(await data(), before)
      assert.deepEqual(await leftovers(), [])
    })

  test('A size written in binary, as from 8 GiB on, is read', async ({ assert }) => {
    const members = await wholeMembers()
    for (const member of members) {
      if (member.type !== '5') member.size = binarySize(Buffer.from(member.content!).length)
    }
    const copy = join(here.folder, name)
    await writeFile(copy, assemble(members))
    const imported = await command(['db:import', name], copy)
    assert.equal(imported.code, 0, imported.said)
    const { code, said } = await command(['db:restore', name])
    assert.equal(code, 0, said)
    assert.isTrue(await isArchived())
  })

  test('What follows a database of 8 GiB is found', async ({ assert }) => {
    const size = 2 ** 33
    const database = packEntry({ name: 'db.sqlite3', size: binarySize(size) })
    const file = await open(join(here.storage, 'backups', name), 'w')
    try {
      // Nothing is written for the database itself: the file has a hole there.
      await file.write(database, 0, database.length, 0)
      const next = Buffer.concat([packEntry({ name: 'after the database' }), ending])
      await file.write(next, 0, next.length, database.length + size)
    } finally {
      await file.close()
    }
    const { code, said } = await command(['db:restore', name])
    assert.equal(code, 1)
    assert.include(said, 'something else than its files: "after the database"')
  })

  test('Two thousand images come back without a warning', async ({ assert }) => {
    const members = await wholeMembers()
    const database = new DatabaseSync(join(here.folder, 'archived', 'db.sqlite3'))
    const insert = database.prepare('INSERT INTO images VALUES (?)')
    database.exec('BEGIN')
    for (let index = 0; index < 2000; index++) {
      const id = randomUUID()
      insert.run(id)
      for (const size of [400, 1200])
        members.push({ name: `images/${id}-${size}.webp`, content: id })
    }
    database.exec('COMMIT')
    database.close()
    members[0]!.content = await readFile(join(here.folder, 'archived', 'db.sqlite3'))
    const copy = join(here.folder, name)
    await writeFile(copy, assemble(members))
    const imported = await command(['db:import', name], copy)
    assert.equal(imported.code, 0, imported.said)
    assert.notInclude(imported.said, 'Warning')
    const { code, said } = await command(['db:restore', name])
    assert.equal(code, 0, said)
    assert.notInclude(said, 'Warning')
    const images = await readdir(join(here.storage, 'images'))
    assert.lengthOf(images, 4002)
  })

  test('A power cut finds a restoration done, not begun, or refused by the application', async ({
    assert,
  }) => {
    pack(join(here.storage, 'backups', name), ['db.sqlite3', 'images'])
    const { code, said } = await command(['db:restore', name], '', await preloadJournal())
    assert.equal(code, 0, said)
    const steps = await operations()
    const begun = steps.indexOf('sync storage/aside/restore-unfinished')
    // The new data is on the disk before anything else, each folder after what it holds.
    const unpacked = steps.slice(0, begun)
    assert.sameMembers(unpacked, [
      'sync storage/restoring/db.sqlite3',
      ...files.map((file) => `sync storage/restoring/images/${file}`),
      'sync storage/restoring/images',
      'sync storage/restoring',
    ])
    assert.equal(unpacked.at(-1), 'sync storage/restoring')
    assert.isAbove(
      unpacked.indexOf('sync storage/restoring/images'),
      Math.max(...files.map((file) => unpacked.indexOf(`sync storage/restoring/images/${file}`)))
    )
    assert.deepEqual(steps.slice(begun), [
      'sync storage/aside/restore-unfinished',
      'move storage/aside/restore-unfinished storage/restore-unfinished',
      'sync storage',
      'move storage/images storage/aside/images',
      'move storage/db.sqlite3 storage/aside/db.sqlite3',
      'move storage/restoring/images storage/images',
      'move storage/restoring/db.sqlite3 storage/db.sqlite3',
      'sync storage/aside',
      'sync storage',
      'unlink storage/restore-unfinished',
      'sync storage',
    ])
  })

  test('A power cut finds the previous data back, or still refused by the application', async ({
    assert,
  }) => {
    pack(join(here.storage, 'backups', name), ['db.sqlite3', 'images'])
    const before = await data()
    const killed = await command(['db:restore', name], '', await preloadStop(5, 'is killed'))
    assert.equal(killed.signal, 'SIGKILL')
    const { code } = await command(['db:restore', absent], '', await preloadJournal())
    assert.equal(code, 1)
    assert.deepEqual(await data(), before)
    assert.deepEqual(await operations(), [
      'move storage/aside/images storage/images',
      'move storage/aside/db.sqlite3 storage/db.sqlite3',
      'sync storage/aside',
      'sync storage',
      'unlink storage/restore-unfinished',
      'sync storage',
    ])
  })

  test('A restoration whose end cannot be made sure of puts the previous data back', async ({
    assert,
  }) => {
    pack(join(here.storage, 'backups', name), ['db.sqlite3', 'images'])
    const before = await data()
    const { code, said } = await command(['db:restore', name], '', await preloadLastSync())
    assert.equal(code, 1)
    assert.include(said, 'Nothing restored: broken disk')
    assert.deepEqual(await data(), before)
    assert.deepEqual(await leftovers(), [])
  })

  test('A restoration that can neither end nor be marked says not to start the application', async ({
    assert,
  }) => {
    pack(join(here.storage, 'backups', name), ['db.sqlite3', 'images'])
    const previous = await readFile(join(here.storage, 'db.sqlite3'))
    const { code, said } = await command(['db:restore', name], '', await preloadLastSync(true))
    assert.equal(code, 1)
    const [aside, ...others] = await leftovers()
    assert.deepEqual(others, [])
    assert.include(said, `Do not start the application: the previous data is in storage/${aside}`)
    assert.notInclude(said, 'run this command again')
    assert.deepEqual(await readFile(join(here.storage, aside!, 'db.sqlite3')), previous)
  })

  test('Previous data already back in place is not said to be aside', async ({ assert }) => {
    pack(join(here.storage, 'backups', name), ['db.sqlite3', 'images'])
    const before = await data()
    const { code, said } = await command(['db:restore', name], '', await preloadLastSync(false, 2))
    assert.equal(code, 1)
    assert.include(said, 'Nothing restored: broken disk. The previous data is back in place')
    assert.notMatch(said, /before-restore|run this command again|Do not start/)
    assert.deepEqual(await data(), before)
    assert.deepEqual(await leftovers(), [])
  })

  test('Previous data is not said to be back when the disk no longer answers: step {step}')
    .with([{ step: 3 }, { step: 4 }, { step: 5 }])
    .run(async ({ assert }, { step }) => {
      pack(join(here.storage, 'backups', name), ['db.sqlite3', 'images'])
      const before = await data()
      const { code, said } = await command(['db:restore', name], '', await preloadLostDisk(step))
      assert.equal(code, 1)
      assert.notInclude(said, 'back in place')
      const left = await leftovers()
      const aside = left.find((entry) => entry.startsWith('before-restore-'))
      assert.include(said, `still in storage/${aside}: run this command again to put it back`)
      const { code: refused } = await start()
      assert.equal(refused, 1)
      await command(['db:restore', absent])
      assert.deepEqual(await data(), before)
      assert.deepEqual(await leftovers(), [])
    })

  test('A power cut after the first import finds the archive under its name', async ({
    assert,
  }) => {
    await rm(join(here.storage, 'backups'), { recursive: true })
    const copy = join(here.folder, name)
    pack(copy, ['db.sqlite3', 'images'])
    const { code, said } = await command(['db:import', name], copy, await preloadJournal())
    assert.equal(code, 0, said)
    assert.deepEqual(await operations(), [
      'sync storage',
      'sync storage/backups/work/archive.tar',
      `link storage/backups/work/archive.tar storage/backups/${name}`,
      'sync storage/backups',
    ])
  })

  test('What is restored has the rights of the application, not those of the archive: {rights}')
    .with([
      { rights: 'read only', mode: 0o444 },
      { rights: 'none', mode: 0 },
      { rights: 'all', mode: 0o7777 },
    ])
    .run(async ({ assert }, { mode }) => {
      const copy = join(here.folder, name)
      await writeFile(copy, assemble(await wholeMembers(mode)))
      const rights = () =>
        Promise.all(
          ['db.sqlite3', 'images', ...files.map((file) => `images/${file}`)].map(async (path) => {
            const found = await stat(join(here.storage, path))
            return [path, (found.mode & 0o7777).toString(8)]
          })
        )
      const before = await rights()
      const imported = await command(['db:import', name], copy)
      assert.equal(imported.code, 0, imported.said)
      const { code, said } = await command(['db:restore', name])
      assert.equal(code, 0, said)
      assert.isTrue(await isArchived())
      assert.deepEqual(await rights(), before)
    })

  test('Nothing touches the data {when}: {what}')
    .with([
      { what: 'migration:run', when: 'during a restoration' },
      { what: 'migration:run', when: 'after an interrupted one' },
      { what: 'maintenance:run', when: 'during a restoration' },
      { what: 'maintenance:run', when: 'after an interrupted one' },
      { what: 'db:backup', when: 'during a restoration' },
      { what: 'db:backup', when: 'after an interrupted one' },
      { what: 'admin:invite', when: 'during a restoration' },
      { what: 'admin:invite', when: 'after an interrupted one' },
      { what: 'the server', when: 'during a restoration' },
      { what: 'the server', when: 'after an interrupted one' },
    ])
    .run(async ({ assert }, { what, when }) => {
      const isInterrupted = when === 'after an interrupted one'
      if (isInterrupted) await writeFile(join(here.storage, 'restore-unfinished'), '{}')
      const before = await data()
      const args = {
        'migration:run': ['ace', what, '--force', '--no-schema-generate'],
        'admin:invite': ['ace', what, 'Églantelle'],
        'the server': ['--import=@poppinss/ts-exec', 'bin/server.ts'],
      }[what] ?? ['ace', what]
      const restoration = new DatabaseSync(join(here.storage, '.lock'))
      let refused
      try {
        if (!isInterrupted) restoration.exec('BEGIN EXCLUSIVE')
        refused = await launch(args)
      } finally {
        restoration.close()
      }
      assert.equal(refused.code, 1, refused.said)
      assert.include(
        refused.said,
        isInterrupted ? 'A restoration was interrupted' : 'stop it first'
      )
      assert.deepEqual(await data(), before)
      assert.deepEqual(await readdir(join(here.storage, 'backups')), [])
    })

  test(
    'A restoration that {how} at step {step} loses nothing, and the application never starts between two states'
  )
    .with([
      { step: 1, how: 'fails' },
      { step: 1, how: 'is killed' },
      { step: 2, how: 'fails' },
      { step: 2, how: 'is killed' },
      { step: 3, how: 'fails' },
      { step: 3, how: 'is killed' },
      { step: 4, how: 'fails' },
      { step: 4, how: 'is killed' },
      { step: 5, how: 'fails' },
      { step: 5, how: 'is killed' },
      { step: 6, how: 'fails' },
      { step: 6, how: 'is killed' },
      { step: 7, how: 'fails' },
      { step: 7, how: 'is killed' },
    ])
    .run(async ({ assert }, { step, how }) => {
      pack(join(here.storage, 'backups', name), ['db.sqlite3', 'images'])
      await damage()
      const before = await data()
      const stopped = await command(['db:restore', name], '', await preloadStop(step, how))
      if (how === 'fails') {
        assert.equal(stopped.code, 1)
        assert.include(stopped.said, 'broken disk')
      } else {
        assert.equal(stopped.signal, 'SIGKILL')
        const { code, said } = await start()
        const isMoving = existsSync(join(here.storage, 'restore-unfinished'))
        assert.equal(isMoving, step > 1)
        assert.equal(code, isMoving ? 1 : 0)
        assert.equal(said === '', isMoving)
        const { code: next } = await command(['db:restore', absent])
        assert.equal(next, 1)
      }
      assert.deepEqual(await data(), before)
      const { code: started } = await start()
      assert.equal(started, 0)
      const { code } = await command(['db:restore', name])
      assert.equal(code, 0)
      assert.isTrue(await isArchived())
    })

  test('When the previous data cannot be put back either, the application waits for the next try', async ({
    assert,
  }) => {
    pack(join(here.storage, 'backups', name), ['db.sqlite3', 'images'])
    const before = await data()
    const broken = await command(['db:restore', name], '', await preloadStop(4, 'fails for good'))
    assert.equal(broken.code, 1)
    assert.match(broken.said, /still in storage\/before-restore-\w+/)
    const { code: refused } = await start()
    assert.equal(refused, 1)
    const { code } = await command(['db:restore', absent])
    assert.equal(code, 1)
    assert.deepEqual(await data(), before)
    assert.deepEqual(await leftovers(), [])
  })

  test('A restoration is refused while another process uses the data: {who}')
    .with([
      { who: 'the application', sql: 'BEGIN; SELECT * FROM sqlite_schema' },
      { who: 'another restoration', sql: 'BEGIN EXCLUSIVE' },
    ])
    .run(async ({ assert }, { sql }) => {
      pack(join(here.storage, 'backups', name), ['db.sqlite3', 'images'])
      const before = await data()
      const other = new DatabaseSync(join(here.storage, '.lock'))
      let refused
      try {
        other.exec(sql)
        refused = await command(['db:restore', name])
      } finally {
        other.close()
      }
      assert.equal(refused.code, 1)
      assert.include(refused.said, 'stop it first')
      assert.deepEqual(await data(), before)
      assert.deepEqual(await leftovers(), [])
    })

  test('An archive kept elsewhere comes back whole, for the user of the container only', async ({
    assert,
  }) => {
    await rm(join(here.storage, 'backups'), { recursive: true })
    const copy = join(here.folder, name)
    pack(copy, ['db.sqlite3', 'images'])
    const { code, said } = await command(['db:import', name], copy)
    assert.equal(code, 0, said)
    assert.deepEqual(await readdir(join(here.storage, 'backups')), [name])
    const imported = join(here.storage, 'backups', name)
    assert.deepEqual(await readFile(imported), await readFile(copy))
    const { mode } = await stat(imported)
    assert.equal(mode & 0o777, 0o600)
    const { mode: folderMode } = await stat(join(here.storage, 'backups'))
    assert.equal(folderMode & 0o777, 0o700)
  })

  test('Of two imports under one name at once, the last to end is refused', async ({ assert }) => {
    const copy = join(here.folder, name)
    pack(copy, ['db.sqlite3', 'images'])
    const backups = join(here.storage, 'backups')
    const transfer = Promise.withResolvers<Buffer>()
    const slow = command(['db:import', name], transfer.promise)
    // Its folder is there: the name was free when it looked.
    const isEmpty = async () => {
      const entries = await readdir(backups)
      return entries.length === 0
    }
    while (await isEmpty()) await setTimeout(50)
    const quick = await command(['db:import', name], copy)
    const first = await stat(join(backups, name))
    transfer.resolve(await readFile(copy))
    const { code, said } = await slow
    assert.equal(quick.code, 0, quick.said)
    assert.equal(code, 1)
    assert.include(said, 'already exists')
    assert.deepEqual(await readdir(backups), [name])
    const { ino } = await stat(join(backups, name))
    assert.equal(ino, first.ino)
  })

  test('A refused import leaves the folder as it was: {cause}')
    .with([
      { cause: 'the name is taken' },
      { cause: 'the transfer stops inside a file' },
      { cause: 'the transfer stops after the database' },
      { cause: 'the folder of images is missing' },
      { cause: 'nothing is received' },
      { cause: 'the name is not one of an archive' },
      { cause: 'the date does not exist' },
    ])
    .run(async ({ assert }, { cause }) => {
      const copy = join(here.folder, name)
      const isShort =
        cause === 'the transfer stops after the database' ||
        cause === 'the folder of images is missing'
      if (cause === 'the folder of images is missing') {
        const database = new DatabaseSync(join(here.folder, 'archived', 'db.sqlite3'))
        database.exec('DELETE FROM images')
        database.close()
      }
      pack(copy, isShort ? ['db.sqlite3'] : ['db.sqlite3', 'images'])
      const whole = await readFile(copy)
      if (cause === 'the name is taken')
        await writeFile(join(here.storage, 'backups', name), 'first')
      if (cause === 'the transfer stops inside a file')
        await writeFile(copy, whole.subarray(0, 6000))
      if (cause === 'nothing is received') await writeFile(copy, '')
      let asked = name
      if (cause === 'the name is not one of an archive') asked = '../db.sqlite3'
      if (cause === 'the date does not exist') asked = name.replace('01-31', '02-31')
      const before = await data()
      const { code, said } = await command(['db:import', asked], copy)
      assert.equal(code, 1)
      assert.include(said, 'Nothing imported')
      assert.deepEqual(await data(), before)
      const isTaken = cause === 'the name is taken'
      assert.deepEqual(await readdir(join(here.storage, 'backups')), isTaken ? [name] : [])
      if (isTaken)
        assert.equal(await readFile(join(here.storage, 'backups', name), 'utf8'), 'first')
    })
})
