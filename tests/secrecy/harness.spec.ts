import { test } from '@japa/runner'
import { neutralizeHeaders } from './neutralized_values.js'
import { observeTwoWorlds } from './two_worlds.js'

test('A55 preserves unknown cookie values and known cookie attributes', ({ assert }) => {
  assert.deepEqual(
    neutralizeHeaders({
      'Set-Cookie': ['gifts-session=abc; HttpOnly', 'XSRF-TOKEN=def; Secure', 'reserved=3'],
    }),
    {
      'Set-Cookie': ['gifts-session=<value>; HttpOnly', 'XSRF-TOKEN=<value>; Secure', 'reserved=3'],
    }
  )
})

test('A58 observes both worlds and rejects missing observations', async ({ assert }) => {
  let world = ''
  const cleaned: string[] = []
  const prepare = async (value: 'A' | 'B') => {
    world = value
    return async () => {
      cleaned.push(value)
    }
  }
  const observation = await observeTwoWorlds(prepare, async () => [
    { status: 200, headers: {}, body: world },
  ])
  assert.equal(observation.withoutSecrets[0].body, 'A')
  assert.equal(observation.withSecrets[0].body, 'B')
  await assert.rejects(() => observeTwoWorlds(prepare, async () => []), /observations/)
  assert.deepEqual(cleaned, ['A', 'B', 'A'])
})
