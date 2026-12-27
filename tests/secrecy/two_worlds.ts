import { mock } from 'node:test'
import type { Assert } from '@japa/assert'
import type { ApiClient } from '@japa/api-client'
import { withFixedDraws } from '#tests/helpers/fixed_draws'
import { neutralizeHeaders, neutralizeHtml } from './neutralized_values.js'

interface Observation {
  /** The status this answer must have: two identical errors would prove nothing. */
  expected: number
  status: number
  headers: Record<string, string | readonly string[]>
  body: string
}
type Answer = Awaited<ReturnType<ApiClient['get']>>

/**
 * With `fixedDraws`, required as soon as `observe` signs in or creates something, both worlds draw
 * the same values: `observe` calls `answered` after each answer. Two draws made with different
 * parameters fail here, since the value they give could be the same.
 */
export async function observeTwoWorlds(
  prepare: (world: 'A' | 'B') => Promise<() => Promise<void>>,
  observe: (answered: () => void) => Promise<Observation[]>,
  { fixedDraws = false } = {}
) {
  const drawn: string[][] = []
  async function run(world: 'A' | 'B') {
    // Prepare the same public data and clock in each world, adding secrets only in B.
    const cleanup = await prepare(world)
    try {
      const { result: observations, draws } = fixedDraws
        ? await withFixedDraws(observe)
        : { result: await observe(() => {}), draws: [] }
      drawn.push(draws)
      if (!observations.length) throw new Error(`World ${world} has no observations`)
      return observations.map(({ expected, status, headers, body }, index) => {
        if (status !== expected)
          throw new Error(
            `World ${world}, observation ${index}: expected ${expected}, got ${status}`
          )
        return {
          status,
          headers: neutralizeHeaders(headers),
          body: String(headers['content-type']).startsWith('text/html')
            ? neutralizeHtml(body)
            : body,
        }
      })
    } finally {
      await cleanup()
    }
  }

  const worlds = { withoutSecrets: await run('A'), withSecrets: await run('B') }
  const [without, withSecrets] = drawn
  const index = Array.from({ length: Math.max(without.length, withSecrets.length) }).findIndex(
    (_, position) => without[position] !== withSecrets[position]
  )
  if (index !== -1)
    throw new Error(
      `The worlds draw differently. A: ${without[index] ?? 'nothing'}. B: ${withSecrets[index] ?? 'nothing'}.`
    )
  return worlds
}

/** Collects protected answers that must hold no witness. An id created on the way is replaced. */
export function observer(assert: Assert) {
  const observations: Observation[] = []
  const inspect = (response: Answer, expected: number, createdId = '') => {
    response.assertStatus(expected)
    response.assertHeader('cache-control', 'private, no-store')
    const content: unknown = response.body()
    const text = Buffer.isBuffer(content) ? content.toString('base64') : response.text()
    assert.notInclude(text, 'CANARY-')
    observations.push({
      expected,
      status: response.status(),
      headers: { ...response.headers() },
      body: createdId ? text.replaceAll(createdId, 'created') : text,
    })
  }
  return { observations, inspect }
}

/** Freezes the clock of both worlds, so that no date can differ on its own. */
export async function withFrozenClock<T>(run: () => Promise<T>) {
  mock.timers.enable({ apis: ['Date'], now: new Date() })
  try {
    return await run()
  } finally {
    mock.timers.reset()
  }
}
