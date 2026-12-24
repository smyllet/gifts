import { randomBytes, randomInt } from 'node:crypto'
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
    { expected: 200, status: 200, headers: {}, body: world },
  ])
  assert.equal(observation.withoutSecrets[0].body, 'A')
  assert.equal(observation.withSecrets[0].body, 'B')
  await assert.rejects(() => observeTwoWorlds(prepare, async () => []), /observations/)
  assert.deepEqual(cleaned, ['A', 'B', 'A'])
})

test('A72 refuses an answer that does not have its expected status', async ({ assert }) => {
  const answers = (statuses: { A: number; B: number }) => {
    let status = 0
    return observeTwoWorlds(
      async (world) => {
        status = statuses[world]
        return async () => {}
      },
      async () => [{ expected: 200, status, headers: {}, body: '' }]
    )
  }
  await assert.rejects(() => answers({ A: 500, B: 500 }), /World A, observation 0: expected 200/)
  await assert.rejects(() => answers({ A: 200, B: 302 }), /World B, observation 0: expected 200/)
  const { withSecrets } = await answers({ A: 200, B: 200 })
  assert.lengthOf(withSecrets, 1)
})

test('SEC-6 the comparison fails when the bounds of a draw depend on a secret', async ({
  assert,
}) => {
  const draw = (one: () => unknown, other: () => unknown) => {
    let drawIn = one
    return observeTwoWorlds(
      async (world) => {
        if (world === 'B') drawIn = other
        return async () => {}
      },
      async (answered) => {
        const observations = [{ expected: 200, status: 200, headers: {}, body: '' }]
        answered()
        // The value itself is not returned: it is the same in both worlds anyway.
        drawIn()
        return observations
      },
      { fixedDraws: true }
    )
  }
  await assert.rejects(
    () =>
      draw(
        () => randomInt(1),
        () => randomInt(2)
      ),
    'The worlds draw differently. A: after 1 answers: randomInt(0, 1). B: after 1 answers: randomInt(0, 2).'
  )
  await assert.rejects(
    () =>
      draw(
        () => randomInt(0, 6),
        () => randomInt(3, 6)
      ),
    /randomInt\(0, 6\).*randomInt\(3, 6\)/
  )
  await assert.rejects(
    () =>
      draw(
        () => {},
        () => randomInt(1)
      ),
    /A: nothing/
  )
  await assert.rejects(
    () =>
      draw(
        () => randomBytes(16),
        () => randomBytes(24)
      ),
    /randomBytes/
  )
  const same = await draw(
    () => randomInt(2),
    () => randomInt(0, 2)
  )
  assert.deepEqual(same.withoutSecrets, same.withSecrets)
})
