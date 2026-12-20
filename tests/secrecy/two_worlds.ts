import { neutralizeHeaders, neutralizeHtml } from './neutralized_values.js'

interface Observation {
  status: number
  headers: Parameters<typeof neutralizeHeaders>[0]
  body: string
}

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
      return observations.map(({ status, headers, body }) => ({
        status,
        headers: neutralizeHeaders(headers),
        body: String(headers['content-type']).startsWith('text/html') ? neutralizeHtml(body) : body,
      }))
    } finally {
      await cleanup()
    }
  }

  return { withoutSecrets: await run('A'), withSecrets: await run('B') }
}
