import { readdir, readFile } from 'node:fs/promises'
import { test } from '@japa/runner'

test('French quotation marks never leave their text at the end of a line', async ({ assert }) => {
  const folder = 'resources/lang/fr'
  const files = await readdir(folder)
  assert.isNotEmpty(files)
  for (const file of files) {
    const texts = await readFile(`${folder}/${file}`, 'utf8')
    const loose = texts.match(/«(?!\u00a0)|(?<!\u00a0)»/g)
    assert.isNull(loose, file)
  }
})
