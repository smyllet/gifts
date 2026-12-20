import type router from '@adonisjs/core/services/router'

type Coverage = { scenario: string } | { exemption: string }

export const routeCoverage: Record<string, Coverage> = {
  'home': { exemption: 'The public landing page displays only the application name in L02.' },
  'health_checks.live': { exemption: 'The stateless probe returns a constant response.' },
}

export function routeCoverageErrors(
  routes: ReturnType<typeof router.toJSON>,
  coverage = routeCoverage
) {
  const registered = Object.values(routes).flat()
  const names = new Set(registered.flatMap((route) => route.name || []))
  return [
    ...registered
      .filter((route) => !route.name)
      .map((route) => `Unnamed: ${route.methods.join(',')} ${route.pattern}`),
    ...[...names]
      .filter((name) => !Object.hasOwn(coverage, name))
      .map((name) => `Missing: ${name}`),
    ...Object.keys(coverage)
      .filter((name) => !names.has(name))
      .map((name) => `Stale: ${name}`),
    ...Object.entries(coverage)
      .filter(([, entry]) => !('scenario' in entry ? entry.scenario : entry.exemption).trim())
      .map(([name]) => `Empty: ${name}`),
  ].sort()
}

export function scenarioCoverageErrors(successfulTitles: string[], coverage = routeCoverage) {
  return Object.entries(coverage)
    .filter(
      ([, entry]) =>
        'scenario' in entry &&
        successfulTitles.filter((title) => title === entry.scenario).length !== 1
    )
    .map(([name]) => `Unverified scenario: ${name}`)
    .sort()
}
