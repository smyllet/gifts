import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { linkSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

if (process.env.NODE_ENV === 'production') {
  throw new Error('dev:setup cannot run in production')
}

const root = new URL('../', import.meta.url)
const template = readFileSync(new URL('.env.example', root), 'utf8')
const temporary = mkdtempSync(fileURLToPath(new URL('.env-setup-', root)))
const candidate = join(temporary, 'env')

try {
  const contents = template.replace(
    /^APP_KEY=$/m,
    `APP_KEY=${randomBytes(32).toString('base64url')}`
  )
  writeFileSync(candidate, contents, { mode: 0o600 })
  try {
    linkSync(candidate, new URL('.env', root))
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error
  }
} finally {
  rmSync(temporary, { recursive: true })
}

for (const args of [
  ['migration:run', '--no-schema-generate'],
  ['db:seed', '--files=database/seeders/demo_seeder.ts'],
]) {
  execFileSync(process.execPath, ['ace', ...args], { cwd: root, stdio: 'inherit' })
}
