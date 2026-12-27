import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { storageFolder } from '#services/archives'

/**
 * The application shares this lock as long as it runs, and a restoration takes it alone. An empty
 * database gives it: the system frees it if the process dies, and the data is not touched to know.
 * `close` frees it.
 */
export function lockStorage(how: 'shared' | 'alone') {
  const lock = new DatabaseSync(join(storageFolder(), '.lock'))
  try {
    if (how === 'alone') lock.exec('BEGIN EXCLUSIVE')
    else lock.exec('BEGIN; SELECT * FROM sqlite_schema')
    return lock
  } catch (cause) {
    lock.close()
    if ((cause as { errcode?: number }).errcode !== 5) throw cause
    throw new Error('The application or a restoration is running on this data: stop it first', {
      cause,
    })
  }
}
