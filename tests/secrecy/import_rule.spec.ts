import { test } from '@japa/runner'
import { ESLint } from 'eslint'

const message = 'Only app/secrecy/ reads Secrets: go through SecrecyService.'

async function refusals(filePath: string, code: string) {
  const [result] = await new ESLint().lintText(code, { filePath })
  return result.messages.filter((found) => found.message.includes(message)).length
}

test.group('Secret models', () => {
  test('SEC-7 importing a secret model outside app/secrecy fails the lint')
    .with([
      "import Reservation from '#secrecy/reservation'",
      "import Reservation from '../secrecy/reservation.js'",
      "import type Reservation from '#secrecy/reservation'",
      "import Surprise from '#secrecy/surprise'",
      "import Surprise from '#models/surprise'",
      "export { default } from '#secrecy/reservation'",
      "export const load = () => import('#secrecy/reservation')",
      "export type Hidden = import('#secrecy/surprise').default",
    ])
    .run(async ({ assert }, code) => {
      for (const file of ['app/services/example.ts', 'app/controllers/admin/example.ts'])
        assert.equal(await refusals(file, `${code}\n`), 1)
      assert.equal(await refusals('app/secrecy/example.ts', `${code}\n`), 0)
    })

  test('The service and the viewer stay importable everywhere', async ({ assert }) => {
    const code =
      "import { SecrecyService } from '#secrecy/secrecy_service'\n" +
      "import { personViewer } from '#secrecy/viewer'\n" +
      'export const read = [SecrecyService, personViewer]\n'
    assert.equal(await refusals('app/services/example.ts', code), 0)
  })
})
