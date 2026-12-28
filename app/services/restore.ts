import { existsSync } from 'node:fs'
import {
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  rename,
  rm,
  rmdir,
  stat,
  unlink,
} from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { Readable } from 'node:stream'
import {
  archiveTime,
  isMissing,
  openWorkFolder,
  publishAs,
  storageFolder,
  syncPath,
  unpackWhole,
} from '#services/archives'
import { lockStorage, unfinishedMarker as marker } from '#services/storage_lock'

/** All that a restoration replaces: a journal left behind would be read with the new database. */
const items = ['images', 'db.sqlite3', 'db.sqlite3-wal', 'db.sqlite3-shm']

interface Unfinished {
  aside: string
  /** What was there before. The rest, if any, comes from the archive. */
  present: string[]
}

function checkName(name: string) {
  if (archiveTime(name) === undefined) throw new Error(`${name} is not the name of an archive`)
}

/** Adds an archive kept elsewhere to `backups/`, once received whole. It never replaces one. */
export async function importBackup(name: string, content: Readable) {
  checkName(name)
  const backups = join(storageFolder(), 'backups')
  const refusal = new Error(`backups/${name} already exists`)
  if (existsSync(join(backups, name))) throw refusal
  const work = await openWorkFolder(backups)
  try {
    const received = join(work, 'archive.tar')
    {
      await using file = await open(received, 'wx', 0o600)
      await file.writeFile(content)
      await file.sync()
    }
    const unpacked = join(work, 'content')
    await mkdir(unpacked)
    await unpackWhole(received, unpacked)
    await publishAs(received, backups, name).catch((error) => {
      throw error.code === 'EEXIST' ? refusal : error
    })
  } finally {
    // What stays here is deleted by a later backup.
    await rm(work, { recursive: true, force: true }).catch(() => {})
  }
}

/**
 * Replaces the data with that of an archive, and returns the folder that keeps the previous data.
 * Nothing moves before the archive is found whole, and any failure puts the previous data back.
 */
export async function restoreBackup(name: string) {
  checkName(name)
  const storage = storageFolder()
  const lock = lockStorage('alone')
  const unpacked = join(storage, 'restoring')
  try {
    await finishUndo(storage)
    const archive = join(storage, 'backups', name)
    if (!existsSync(archive)) throw new Error(`backups/${name} does not exist`)
    await rm(unpacked, { recursive: true, force: true })
    await mkdir(unpacked, { mode: 0o700 })
    await unpackWhole(archive, unpacked)
    const images = join(unpacked, 'images')
    for (const image of await readdir(images)) await syncPath(join(images, image))
    for (const path of [images, join(unpacked, 'db.sqlite3'), unpacked]) await syncPath(path)
    return await replaceData(storage, unpacked)
  } finally {
    await rm(unpacked, { recursive: true, force: true }).catch(() => {})
    lock.close()
  }
}

/**
 * The marker is on the disk before the data moves, and goes only once all the moves are there too:
 * a power cut leaves either whole data, or an application that refuses to start.
 */
async function replaceData(storage: string, unpacked: string) {
  const aside = await mkdtemp(join(storage, 'before-restore-'))
  const present = items.filter((item) => existsSync(join(storage, item)))
  const unfinished = { aside: basename(aside), present }
  let isOver = false
  try {
    await writeMarker(storage, unfinished)
    for (const item of present) await rename(join(storage, item), join(aside, item))
    for (const item of ['images', 'db.sqlite3']) {
      await rename(join(unpacked, item), join(storage, item))
    }
    await syncPath(aside)
    await syncPath(storage)
    await unlink(join(storage, marker))
    isOver = true
    await syncPath(storage)
  } catch (error) {
    try {
      if (isOver) await writeMarker(storage, unfinished)
      isOver = false
      await finishUndo(storage)
    } catch (cause) {
      const folder = `storage/${basename(aside)}`
      // Without the marker, nothing stops a start on data that a power cut could still lose.
      let advice = `The previous data is still in ${folder}: run this command again to put it back`
      if (isOver)
        advice = `Do not start the application: the previous data is in ${folder}. Repair the disk first`
      else if (await stat(join(storage, marker)).then(() => false, isMissing)) {
        // Only the last write could not be made sure of: the moves back were, before it.
        advice = 'The previous data is back in place'
        await dropEmpty(aside)
      }
      throw new Error(`${(error as Error).message}. ${advice} (${(cause as Error).message})`, {
        cause,
      })
    }
    await dropEmpty(aside)
    throw error
  }
  return basename(aside)
}

/** Under its name only once written, so that it is always readable. */
async function writeMarker(storage: string, unfinished: Unfinished) {
  const draft = join(storage, unfinished.aside, marker)
  {
    await using file = await open(draft, 'wx', 0o600)
    await file.writeFile(JSON.stringify(unfinished))
    await file.sync()
  }
  await rename(draft, join(storage, marker))
  await syncPath(storage)
}

/** Puts back what an unfinished restoration had moved. It can itself be stopped and run again. */
async function finishUndo(storage: string) {
  const content = await readFile(join(storage, marker), 'utf8').catch((error) => {
    if (isMissing(error)) return
    throw error
  })
  if (!content) return
  const { aside, present } = JSON.parse(content) as Unfinished
  for (const item of items) {
    const path = join(storage, item)
    const moved = join(storage, aside, item)
    if (present.includes(item) && !existsSync(moved)) continue
    await rm(path, { recursive: true, force: true })
    if (present.includes(item)) await rename(moved, path)
  }
  await syncPath(join(storage, aside))
  await syncPath(storage)
  await unlink(join(storage, marker))
  await syncPath(storage)
  await dropEmpty(join(storage, aside))
}

/** Never deletes data: a folder that still holds some stays. */
async function dropEmpty(aside: string) {
  await rm(join(aside, marker), { force: true }).catch(() => {})
  await rmdir(aside).catch(() => {})
}
