import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'

test.group('SQLite connection', () => {
  test('INS-8 SQLite connection enables foreign_keys and WAL journal_mode', async ({ assert }) => {
    const foreignKeys = await db.rawQuery<{ foreign_keys: number }[]>('PRAGMA foreign_keys')
    const journalMode = await db.rawQuery<{ journal_mode: string }[]>('PRAGMA journal_mode')
    const busyTimeout = await db.rawQuery<{ timeout: number }[]>('PRAGMA busy_timeout')
    const synchronous = await db.rawQuery<{ synchronous: number }[]>('PRAGMA synchronous')

    assert.equal(foreignKeys[0]?.foreign_keys, 1)
    assert.equal(journalMode[0]?.journal_mode?.toLowerCase(), 'wal')
    assert.equal(busyTimeout[0]?.timeout, 5000)
    assert.equal(synchronous[0]?.synchronous, 1)
  })
})
