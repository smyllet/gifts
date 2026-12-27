import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createWriteStream } from 'node:fs'
import { type FileHandle, link, mkdir, mkdtemp, open, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { text } from 'node:stream/consumers'
import { pipeline } from 'node:stream/promises'
import config from '@adonisjs/core/services/config'
import { imageFiles, imageSizes } from '#services/images'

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

export async function runTar(args: string[], output: number) {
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

interface Member {
  start: number
  size: number
}

const block = 512
const imageName = new RegExp(
  `^images/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}-(${imageSizes.join('|')})\\.webp$`
)

/**
 * Unpacks an archive in an empty folder, and throws unless everything is there, and nothing else.
 * An archive cut between two files looks whole: only the database tells which images are missing.
 * `tar` is not used: each one has its own way to change the names it reads, and to tell them. Here
 * the names checked are those written, and the files get the usual rights, not those of the archive.
 */
export async function unpackWhole(archive: string, folder: string) {
  await using file = await open(archive)
  const members = await readMembers(file)
  if (!members.has('db.sqlite3') || !members.has('images/')) {
    throw new Error('The archive is not whole')
  }
  await mkdir(join(folder, 'images'))
  for (const [name, { start, size }] of members) {
    if (name === 'images/') continue
    const content = size
      ? file.createReadStream({ start, end: start + size - 1, autoClose: false })
      : []
    await pipeline(content, createWriteStream(join(folder, name), { flags: 'wx' }))
  }
  for (const name of checkedImages(join(folder, 'db.sqlite3')).flatMap(imageFiles)) {
    if (!members.has(name)) throw new Error(`The archive is not whole: ${name} is missing`)
  }
}

/** Where each file is in the archive. Any entry that `db:backup` does not write is refused. */
async function readMembers(file: FileHandle) {
  const members = new Map<string, Member>()
  const { size: length } = await file.stat()
  const header = Buffer.alloc(block)
  let isEnded = false
  let at = 0
  while (at + block <= length) {
    await file.read(header, 0, block, at)
    at += block
    if (header.every((byte) => byte === 0)) {
      isEnded = true
      continue
    }
    const { name, size, isPlain } = readHeader(header)
    if (isEnded || !isPlain || members.has(name)) {
      throw new Error(`The archive holds something else than its files: ${JSON.stringify(name)}`)
    }
    members.set(name, { start: at, size })
    at += Math.ceil(size / block) * block
  }
  if (!isEnded || at !== length) throw new Error('The archive is not whole')
  return members
}

function readHeader(header: Buffer) {
  const field = (from: number, to: number) => header.toString('latin1', from, to)
  const number = (from: number, to: number) => {
    const digits = /^ *([0-7]+)[ \0]*$/.exec(field(from, to))
    if (!digits) throw new Error('The archive is damaged')
    return Number.parseInt(digits[1]!, 8)
  }
  // The sum of the header is made with spaces in its own place.
  const sum = header.reduce((total, byte, at) => total + (at >= 148 && at < 156 ? 32 : byte), 0)
  if (sum !== number(148, 156)) throw new Error('The archive is damaged')
  const name = field(0, 100).replace(/\0.*$/s, '')
  const size = number(124, 136)
  const type = field(156, 157)
  const isKnown =
    name === 'images/'
      ? type === '5' && size === 0
      : type === '0' && (name === 'db.sqlite3' || imageName.test(name))
  // The start of a name too long for its field.
  const isPlain = isKnown && /^\0*$/.test(field(345, 500))
  return { name, size, isPlain }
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
