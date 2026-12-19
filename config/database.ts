import { mkdirSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import env from '#start/env'
import app from '@adonisjs/core/services/app'
import { defineConfig } from '@adonisjs/lucid'

interface SqliteConnection {
  pragma(sql: string): unknown
}

const storagePath = env.get('STORAGE_PATH', 'storage')
const resolvedStoragePath = isAbsolute(storagePath) ? storagePath : app.makePath(storagePath)
const dbFilePath = join(resolvedStoragePath, 'db.sqlite3')

mkdirSync(dirname(dbFilePath), { recursive: true })

const dbConfig = defineConfig({
  connection: 'sqlite',

  connections: {
    sqlite: {
      client: 'better-sqlite3',
      connection: {
        filename: dbFilePath,
      },
      pool: {
        min: 1,
        max: 1,
        afterCreate(
          connection: SqliteConnection,
          done: (err: Error | null, conn: SqliteConnection) => void
        ) {
          try {
            connection.pragma('foreign_keys = ON')
            connection.pragma('journal_mode = WAL')
            connection.pragma('busy_timeout = 5000')
            connection.pragma('synchronous = NORMAL')
            done(null, connection)
          } catch (error) {
            done(error instanceof Error ? error : new Error(String(error)), connection)
          }
        },
      },
      useNullAsDefault: true,
      migrations: {
        naturalSort: true,
        paths: ['database/migrations'],
      },
      schemaGeneration: {
        enabled: true,
        rulesPaths: ['./database/schema_rules.js'],
      },
    },
  },
})

export default dbConfig
