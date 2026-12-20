import type router from '@adonisjs/core/services/router'

type Coverage = { scenario: string } | { exemption: string }

export const routeCoverage: Record<string, Coverage> = {
  'home': { exemption: 'The public landing page displays only the application name in L02.' },
  'health_checks.live': { exemption: 'The stateless probe returns a constant response.' },
}

export function routeCoverageErrors(routes: ReturnType<typeof router.toJSON>) {
  const names = new Set(
    Object.values(routes).flatMap((domain) => domain.flatMap((route) => route.name ?? []))
  )
  return [
    ...[...names]
      .filter((name) => !Object.hasOwn(routeCoverage, name))
      .map((name) => `Missing: ${name}`),
    ...Object.keys(routeCoverage)
      .filter((name) => !names.has(name))
      .map((name) => `Stale: ${name}`),
    ...Object.entries(routeCoverage)
      .filter(([, entry]) => !('scenario' in entry ? entry.scenario : entry.exemption).trim())
      .map(([name]) => `Empty: ${name}`),
  ].sort()
}
