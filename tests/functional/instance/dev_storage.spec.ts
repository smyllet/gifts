import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from '@japa/runner'

test('A63 keeps development storage private while serving app assets', async ({
  assert,
  client,
}) => {
  const directory = await mkdtemp('storage/test-storage-')
  try {
    await writeFile(join(directory, 'probe.txt'), 'PRIVATE_STORAGE_FIXTURE')
    const privateFile = await client.get(`/${directory}/probe.txt`)
    assert.include([403, 404], privateFile.status())
    assert.notInclude(privateFile.text(), 'PRIVATE_STORAGE_FIXTURE')
    const asset = await client
      .get('/inertia/css/app.css')
      .header('Origin', 'https://other.example.test')
    asset.assertStatus(200)
    assert.isUndefined(asset.header('access-control-allow-origin'))
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
