import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { link, mkdir, mkdtemp, open, readdir, rename, rm, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { text } from 'node:stream/consumers'
import config from '@adonisjs/core/services/config'
import db from '@adonisjs/lucid/services/db'
import { imageFiles } from '#services/images'

const kept = 14
/** Sorting these names sorts the dates. Nothing else in the folder is ours to delete. */
const archiveName = /^gifts-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z\.tar$/
const workName = /^\.partial-[A-Za-z0-9]{6}$/

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT'

/**
 * Makes an archive of the database and its images while the application runs, and returns its name.
 * It gets that name once whole: whatever stops this earlier leaves no archive, and deletes none.
 */
export async function createBackup() {
  const storage = dirname(config.get<string>('database.connections.sqlite.connection.filename'))
  const backups = join(storage, 'backups')
  await mkdir(backups, { recursive: true, mode: 0o700 })
  await deleteAbandonedWork(backups)
  const work = await mkdtemp(join(backups, '.partial-'))
  try {
    await gather(storage, work)
    const archive = join(work, 'archive.tar')
    await pack(join(work, 'content'), archive)
    const name = await publish(archive, backups)
    await deleteOldest(backups, name)
    return name
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

/**
 * A picture never changes, so a second link to its file is a copy. Links are taken before the
 * database is read: the maintenance can then delete a picture without taking it from the archive.
 */
async function gather(storage: string, work: string) {
  const content = join(work, 'content')
  await mkdir(join(work, 'images'))
  await mkdir(join(content, 'images'), { recursive: true })
  const present = await readdir(join(storage, 'images')).catch((error) => {
    if (isMissing(error)) return []
    throw error
  })
  for (const file of present) {
    await link(join(storage, 'images', file), join(work, 'images', file)).catch((error) => {
      if (!isMissing(error)) throw error
    })
  }
  await db.rawQuery('VACUUM INTO ?', [join(content, 'db.sqlite3')])
  for (const file of checkedImages(join(content, 'db.sqlite3')).flatMap(imageFiles)) {
    try {
      await rename(join(work, file), join(content, file))
    } catch (error) {
      if (!isMissing(error)) throw error
      // Sent since the links were taken: its files come before its row.
      await link(join(storage, file), join(content, file)).catch((cause) => {
        if (!isMissing(cause)) throw cause
        throw new Error(`${file} is missing: take it back from an earlier archive`, { cause })
      })
    }
  }
}

/** The images this copy of the database knows, once it is found sound. */
function checkedImages(path: string) {
  const copy = new DatabaseSync(path, { readOnly: true })
  try {
    const found = copy.prepare('PRAGMA integrity_check').get()?.integrity_check
    if (found !== 'ok') throw new Error(`The copy of the database is damaged: ${found}`)
    return copy
      .prepare('SELECT id FROM images')
      .all()
      .map(({ id }) => String(id))
  } finally {
    copy.close()
  }
}

/** The archive reveals every Secret: only the user of the process can read it. */
async function pack(content: string, archive: string) {
  await using file = await open(archive, 'wx', 0o600)
  const tar = spawn('tar', ['-cf', '-', '-C', content, 'db.sqlite3', 'images'], {
    stdio: ['ignore', file.fd, 'pipe'],
  })
  const [[code], said] = await Promise.all([once(tar, 'close'), text(tar.stderr!)])
  if (code !== 0) throw new Error(`Unable to write the archive: ${said.trim()}`)
  await file.sync()
}

/** Names the archive without ever replacing one: another backup can end at the same instant. */
async function publish(archive: string, backups: string) {
  for (let at = Date.now(); ; at++) {
    const name = `gifts-${new Date(at).toISOString().replace(/[:.]/g, '-')}.tar`
    try {
      await link(archive, join(backups, name))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') continue
      throw error
    }
    await using folder = await open(backups)
    await folder.sync()
    return name
  }
}

/** `latest` stays even when the clock went back and makes it look like the oldest. */
async function deleteOldest(backups: string, latest: string) {
  const entries = await readdir(backups, { withFileTypes: true })
  const others = entries
    .filter((entry) => entry.isFile() && archiveName.test(entry.name) && entry.name !== latest)
    .map(({ name }) => name)
    .sort()
  for (const name of others.slice(0, 1 - kept)) await rm(join(backups, name), { force: true })
}

/** A killed backup leaves its folder. A recent one may still be at work. */
async function deleteAbandonedWork(backups: string) {
  for (const entry of await readdir(backups, { withFileTypes: true })) {
    if (!entry.isDirectory() || !workName.test(entry.name)) continue
    const path = join(backups, entry.name)
    const { mtimeMs } = await stat(path).catch(() => ({ mtimeMs: Date.now() }))
    if (mtimeMs < Date.now() - 12 * 60 * 60 * 1000) await rm(path, { recursive: true, force: true })
  }
}
