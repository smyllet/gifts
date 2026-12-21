import type { Assert } from '@japa/assert'
import type { ApiClient } from '@japa/api-client'
import { neutralizeHeaders, neutralizeHtml } from './neutralized_values.js'

interface Observation {
  /** The status this answer must have: two identical errors would prove nothing. */
  expected: number
  status: number
  headers: Record<string, string | readonly string[]>
  body: string
}
type Answer = Awaited<ReturnType<ApiClient['get']>>

export async function observeTwoWorlds(
  prepare: (world: 'A' | 'B') => Promise<() => Promise<void>>,
  observe: () => Promise<Observation[]>
) {
  async function run(world: 'A' | 'B') {
    // Prepare the same public data and clock in each world, adding secrets only in B.
    const cleanup = await prepare(world)
    try {
      const observations = await observe()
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

  return { withoutSecrets: await run('A'), withSecrets: await run('B') }
}

/** Collects protected answers that must hold no witness. An id created on the way is replaced. */
export function observer(assert: Assert, clean = (text: string) => text) {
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
      body: clean(createdId ? text.replaceAll(createdId, 'created') : text),
    })
  }
  return { observations, inspect }
}
