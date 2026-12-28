import { link, mkdir, open, readdir, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import db from '@adonisjs/lucid/services/db'
import {
  archiveNameAt,
  archiveTime,
  checkedImages,
  isMissing,
  openWorkFolder,
  publishAs,
  runTar,
  storageFolder,
} from '#services/archives'
import { imageFiles } from '#services/images'

const kept = 14
const workName = /^\.partial-[A-Za-z0-9]{6}$/

/**
 * Makes an archive of the database and its images while the application runs, and returns its name.
 * It gets that name once whole: whatever stops this earlier leaves no archive, and deletes none.
 * Afterwards the backup is done, and what cannot be tidied up is only told to `warn`.
 */
export async function createBackup(warn: (message: string) => void = () => {}) {
  const tidy = (action: Promise<void>) =>
    action.catch((error: Error) => warn(`Unable to tidy up backups/: ${error.message}`))
  const storage = storageFolder()
  const backups = join(storage, 'backups')
  const work = await openWorkFolder(backups)
  try {
    await gather(storage, work)
    const archive = join(work, 'archive.tar')
    await pack(join(work, 'content'), archive)
    const name = await publish(archive, backups)
    await tidy(deleteOldest(backups))
    await tidy(deleteAbandonedWork(backups))
    return name
  } finally {
    await tidy(rm(work, { recursive: true, force: true }))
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

/** The archive reveals every Secret: only the user of the process can read it. */
async function pack(content: string, archive: string) {
  await using file = await open(archive, 'wx', 0o600)
  try {
    await runTar(['-cf', '-', '-C', content, 'db.sqlite3', 'images'], file.fd)
  } catch (cause) {
    throw new Error(`Unable to write the archive: ${(cause as Error).message}`, { cause })
  }
  await file.sync()
}

async function archiveTimes(backups: string) {
  const entries = await readdir(backups, { withFileTypes: true })
  return entries
    .map((entry) => (entry.isFile() ? archiveTime(entry.name) : undefined))
    .filter((time) => time !== undefined)
    .sort((one, other) => one - other)
}

/**
 * The name comes after every other, even when the clock went back: the oldest names are then the
 * oldest archives, and two backups that cross never delete each other's.
 */
async function publish(archive: string, backups: string) {
  const times = await archiveTimes(backups)
  for (let at = Math.max(Date.now(), (times.at(-1) ?? 0) + 1); ; at++) {
    const name = archiveNameAt(at)
    try {
      await publishAs(archive, backups, name)
      return name
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
  }
}

async function deleteOldest(backups: string) {
  const times = await archiveTimes(backups)
  for (const time of times.slice(0, -kept)) {
    await rm(join(backups, archiveNameAt(time)), { force: true })
  }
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
