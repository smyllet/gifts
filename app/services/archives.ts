import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { link, lstat, mkdir, mkdtemp, open, readdir, unlink } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { text } from 'node:stream/consumers'
import config from '@adonisjs/core/services/config'
import { imageFiles } from '#services/images'

export const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT'

/** Where the database, `images/` and `backups/` are. */
export const storageFolder = () =>
  dirname(config.get<string>('database.connections.sqlite.connection.filename'))

/** Sorting these names sorts the dates. */
export const archiveNameAt = (time: number) =>
  `gifts-${new Date(time).toISOString().replace(/[:.]/g, '-')}.tar`

/** The date in the name of an archive, or nothing for any other name. */
export function archiveTime(name: string) {
  const parts = /^gifts-(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z\.tar$/.exec(name)
  if (!parts) return
  const [, day, hours, minutes, seconds, thousandths] = parts
  const time = Date.parse(`${day}T${hours}:${minutes}:${seconds}.${thousandths}Z`)
  return Number.isNaN(time) || archiveNameAt(time) !== name ? undefined : time
}

/** A folder to work in, that a later backup deletes if this process is killed. */
export async function openWorkFolder(backups: string) {
  await mkdir(backups, { recursive: true, mode: 0o700 })
  return mkdtemp(join(backups, '.partial-'))
}

export async function runTar(args: string[], output: number | 'ignore' = 'ignore') {
  const tar = spawn('tar', args, { stdio: ['ignore', output, 'pipe'] })
  const [[code], said] = await Promise.all([once(tar, 'close'), text(tar.stderr!)])
  if (code !== 0) throw new Error(said.trim() || `tar ended with ${code}`)
}

/** The images this copy of the database knows, once it is found sound. */
export function checkedImages(path: string) {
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

/**
 * Unpacks an archive in an empty folder, and throws unless everything is there, and nothing else.
 * An archive cut between two files looks whole to `tar`: only the database tells which images are
 * missing.
 */
export async function unpackWhole(archive: string, folder: string) {
  await runTar(['-xf', archive, '-C', folder])
  await refuseStrangers(folder)
  const database = join(folder, 'db.sqlite3')
  const isWhole =
    (await isKind(database, 'isFile')) && (await isKind(join(folder, 'images'), 'isDirectory'))
  if (!isWhole) throw new Error('The archive is not whole')
  for (const file of checkedImages(database).flatMap(imageFiles)) {
    if (!(await isKind(join(folder, file), 'isFile'))) {
      throw new Error(`The archive is not whole: ${file} is missing`)
    }
  }
}

/**
 * Through a link, what is checked here could be gone once restored. A journal beside the database
 * would be read now, and not restored.
 */
async function refuseStrangers(folder: string) {
  for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name)
    const isKnown = entry.parentPath !== folder || ['db.sqlite3', 'images'].includes(entry.name)
    const { nlink } = await lstat(path)
    if (isKnown && (entry.isDirectory() || (entry.isFile() && nlink === 1))) continue
    throw new Error(`The archive holds something else than its files: ${relative(folder, path)}`)
  }
}

async function isKind(path: string, kind: 'isFile' | 'isDirectory') {
  try {
    const found = await lstat(path)
    return found[kind]()
  } catch (error) {
    if (isMissing(error)) return false
    throw error
  }
}

export async function syncFolder(path: string) {
  await using folder = await open(path)
  await folder.sync()
}

/** Gives a whole file its final name, never the one of another file, or leaves nothing there. */
export async function publishAs(file: string, folder: string, name: string) {
  const path = join(folder, name)
  await link(file, path)
  try {
    await syncFolder(folder)
  } catch (error) {
    await unlink(path)
    throw error
  }
}
