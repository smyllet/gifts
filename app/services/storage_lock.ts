import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { storageFolder } from '#services/archives'

/** There from the moment a restoration starts to move the data until it is whole again. */
export const unfinishedMarker = 'restore-unfinished'

/**
 * Whatever uses the data shares this lock as long as it runs, and a restoration takes it alone. An
 * empty database gives it: the system frees it if the process dies, and the data is not touched to
 * know. Once shared, no restoration can start: the data is refused if the last one left it halfway.
 * `close` frees it.
 */
export function lockStorage(how: 'shared' | 'alone') {
  const storage = storageFolder()
  const lock = new DatabaseSync(join(storage, '.lock'))
  try {
    if (how === 'alone') lock.exec('BEGIN EXCLUSIVE')
    else {
      lock.exec('BEGIN; SELECT * FROM sqlite_schema')
      if (existsSync(join(storage, unfinishedMarker))) {
        throw new Error('A restoration was interrupted: run db:restore again to put the data back')
      }
    }
    return lock
  } catch (cause) {
    lock.close()
    if ((cause as { errcode?: number }).errcode !== 5) throw cause
    throw new Error('The application or a restoration is running on this data: stop it first', {
      cause,
    })
  }
}
