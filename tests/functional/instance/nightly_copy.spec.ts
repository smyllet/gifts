import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import app from '@adonisjs/core/services/app'
import { test } from '@japa/runner'

const made = 'gifts-2026-01-31T02-15-00-000Z.tar'
const later = 'gifts-2026-06-30T02-15-00-000Z.tar'

const here = { folder: '' }

/** `docker` and `rsync` as the script of the guide calls them, on folders of this test. */
const tools = {
  docker: `#!/bin/sh
case "$2" in
  exec)
    if [ "$BROKEN" = backup ]; then echo 'Backup failed' >&2; exit 1; fi
    case "$*" in *db:backup) echo "[ info ] Backup created: backups/${made}";; *) ls "$ROOT/volume" | sed 's|^|storage/backups/|' | tail -n 1;; esac ;;
  cp)
    file="$ROOT/volume/$(basename "$3")"
    to="$4$(basename "$3")"
    if [ "$BROKEN" = copy ]; then head -c 3 "$file" > "$to"; exit 1; fi
    if [ "$BROKEN" = power ]; then head -c 3 "$file" > "$to"; kill -9 $PPID; exit 1; fi
    cp "$file" "$to" ;;
esac
`,
  rsync: `#!/bin/sh
if [ "$BROKEN" = network ]; then exit 1; fi
mv "$ROOT"/gifts/outgoing/* "$ROOT/elsewhere/"
`,
}

/** Runs the script of the guide, and gives its exit code. */
async function night(broken = '') {
  const child = execFile('sh', [join(here.folder, 'backup.sh')], {
    env: {
      PATH: `${join(here.folder, 'tools')}:${process.env.PATH}`,
      ROOT: here.folder,
      BROKEN: broken,
    },
  })
  const [code] = await once(child, 'close')
  return code
}

async function elsewhere() {
  const names = await readdir(join(here.folder, 'elsewhere'))
  const contents = await Promise.all(
    names.map((name) => readFile(join(here.folder, 'elsewhere', name), 'utf8'))
  )
  return Object.fromEntries(names.map((name, index) => [name, contents[index]]))
}

test.group('Nightly copy of the guide', (group) => {
  group.each.setup(async () => {
    here.folder = await mkdtemp(join(tmpdir(), 'gifts-night-'))
    for (const name of ['tools', 'gifts', 'volume', 'elsewhere'])
      await mkdir(join(here.folder, name))
    for (const [name, content] of Object.entries(tools)) {
      await writeFile(join(here.folder, 'tools', name), content)
      await chmod(join(here.folder, 'tools', name), 0o755)
    }
    await writeFile(join(here.folder, 'volume', made), 'made tonight')
    const guide = await readFile(app.makePath('docs/deployment.md'), 'utf8')
    const [script] = /^#!\/bin\/sh\n.*?(?=^```$)/ms.exec(guide)!
    await writeFile(
      join(here.folder, 'backup.sh'),
      script.replaceAll('/opt/gifts', join(here.folder, 'gifts'))
    )
    return () => rm(here.folder, { recursive: true, force: true })
  })

  test('The archive sent is the one just made, whatever the other names say', async ({
    assert,
  }) => {
    await writeFile(join(here.folder, 'volume', later), 'made before the clock went back')
    assert.equal(await night(), 0)
    assert.deepEqual(await elsewhere(), { [made]: 'made tonight' })
  })

  test('A copy cut short is never sent, that night or the next: {broken}')
    .with([{ broken: 'copy' }, { broken: 'power' }])
    .run(async ({ assert }, { broken }) => {
      assert.notEqual(await night(broken), 0)
      assert.deepEqual(await elsewhere(), {})
      await rm(join(here.folder, 'volume', made))
      await writeFile(join(here.folder, 'volume', made), 'made the next night')
      assert.equal(await night(), 0)
      assert.deepEqual(await elsewhere(), { [made]: 'made the next night' })
      assert.deepEqual(await readdir(join(here.folder, 'gifts', 'receiving')), [])
    })

  test('What the network refused leaves the next night, and a failed backup sends nothing', async ({
    assert,
  }) => {
    assert.notEqual(await night('network'), 0)
    assert.deepEqual(await readdir(join(here.folder, 'gifts', 'outgoing')), [made])
    assert.notEqual(await night('backup'), 0)
    assert.deepEqual(await elsewhere(), {})
    assert.equal(await night(), 0)
    assert.deepEqual(await elsewhere(), { [made]: 'made tonight' })
  })
})
