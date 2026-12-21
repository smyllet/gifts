import type router from '@adonisjs/core/services/router'

type Coverage = { scenario: string } | { exemption: string }

export const routeCoverage: Record<string, Coverage> = {
  'admin/managers.store': {
    scenario: 'Manager writes and subsequent protected pages expose only relationship data',
  },
  'admin/managers.destroy': {
    scenario: 'Manager writes and subsequent protected pages expose only relationship data',
  },
  'me.managers.store': {
    scenario: 'Manager writes and subsequent protected pages expose only relationship data',
  },
  'me.managers.destroy': {
    scenario: 'Manager writes and subsequent protected pages expose only relationship data',
  },
  'me.managed.destroy': {
    scenario: 'Manager writes and subsequent protected pages expose only relationship data',
  },
  'admin/people.index': {
    scenario: 'SEC-9 protects the signed-in home for an Admin and another Account',
  },
  'admin/people.store': {
    scenario: 'Administration actions return only their public result and reload protected pages',
  },
  'admin/people.show': {
    scenario: 'SEC-9 protects the signed-in home for an Admin and another Account',
  },
  'admin/people.update': {
    scenario: 'Administration actions return only their public result and reload protected pages',
  },
  'admin/people.destroy': {
    scenario: 'Administration actions return only their public result and reload protected pages',
  },
  'admin/links.store': {
    scenario: 'Administration actions return only their public result and reload protected pages',
  },
  'admin/links.destroy': {
    scenario: 'Administration actions return only their public result and reload protected pages',
  },
  'admin/admins.update': {
    scenario: 'Administration actions return only their public result and reload protected pages',
  },
  'admin/groups.index': {
    scenario: 'SEC-9 protects the signed-in home for an Admin and another Account',
  },
  'admin/groups.store': {
    scenario: 'Administration actions return only their public result and reload protected pages',
  },
  'admin/groups.show': {
    scenario: 'SEC-9 protects the signed-in home for an Admin and another Account',
  },
  'admin/groups.update': {
    scenario: 'Administration actions return only their public result and reload protected pages',
  },
  'admin/groups.destroy': {
    scenario: 'Administration actions return only their public result and reload protected pages',
  },
  'admin/person_groups.store': {
    scenario: 'Administration actions return only their public result and reload protected pages',
  },
  'admin/group_people.store': {
    scenario: 'Administration actions return only their public result and reload protected pages',
  },
  'admin/group_people.destroy': {
    scenario: 'Administration actions return only their public result and reload protected pages',
  },
  'me.update': {
    scenario: 'Moi only exposes and changes the active Account’s devices and sessions',
  },
  'me.show': { scenario: 'Moi only exposes and changes the active Account’s devices and sessions' },
  'me.devices.store': {
    scenario: 'Moi only exposes and changes the active Account’s devices and sessions',
  },
  'me.devices.update': {
    scenario: 'Moi only exposes and changes the active Account’s devices and sessions',
  },
  'me.devices.destroy': {
    scenario: 'Moi only exposes and changes the active Account’s devices and sessions',
  },
  'me.sessions.destroy': {
    scenario: 'Moi only exposes and changes the active Account’s devices and sessions',
  },
  'recoveries.show': {
    scenario: 'Device and recovery links refuse a different Account and conceal invalid links',
  },
  'devices.create': {
    scenario: 'Device and recovery links refuse a different Account and conceal invalid links',
  },
  'devices.show': {
    scenario: 'Device and recovery links refuse a different Account and conceal invalid links',
  },
  'home': { scenario: 'SEC-9 protects the signed-in home for an Admin and another Account' },
  'sessions.create': {
    scenario: 'Login routes reveal no Person or Account to a guest and require a verified passkey',
  },
  'sessions.options': {
    scenario: 'Login routes reveal no Person or Account to a guest and require a verified passkey',
  },
  'sessions.store': {
    scenario: 'Login routes reveal no Person or Account to a guest and require a verified passkey',
  },
  'invitations.show': {
    scenario:
      'Invitation routes show only the named Person and accept only a verified registration',
  },
  'one_time_links.options': {
    scenario:
      'Invitation routes show only the named Person and accept only a verified registration',
  },
  'one_time_links.accept': {
    scenario:
      'Invitation routes show only the named Person and accept only a verified registration',
  },
  'dev_login.show': {
    scenario:
      'A demo link signs in the chosen Account once and logout clears its session and history',
  },
  'sessions.destroy': {
    scenario:
      'A demo link signs in the chosen Account once and logout clears its session and history',
  },
  'my_lists.index': {
    scenario: 'Hidden Lists change neither the home nor any List route for a member',
  },
  'lists.store': {
    scenario: 'Hidden Lists change neither the home nor any List route for a member',
  },
  'lists.show': {
    scenario: 'Hidden Lists change neither the home nor any List route for a member',
  },
  'lists.update': {
    scenario: 'Hidden Lists change neither the home nor any List route for a member',
  },
  'lists.destroy': {
    scenario: 'Hidden Lists change neither the home nor any List route for a member',
  },
  'wishes.store': {
    scenario: 'Hidden Wishes and images change no Wish, order or image route for a member',
  },
  'wishes.show': {
    scenario: 'Hidden Wishes and images change no Wish, order or image route for a member',
  },
  'wishes.update': {
    scenario: 'Hidden Wishes and images change no Wish, order or image route for a member',
  },
  'wishes.destroy': {
    scenario: 'Hidden Wishes and images change no Wish, order or image route for a member',
  },
  'wishes.favorite': {
    scenario: 'Hidden Wishes and images change no Wish, order or image route for a member',
  },
  'list_orders.update': {
    scenario: 'Hidden Wishes and images change no Wish, order or image route for a member',
  },
  'images.store': {
    scenario: 'Hidden Wishes and images change no Wish, order or image route for a member',
  },
  'images.show': {
    scenario: 'Hidden Wishes and images change no Wish, order or image route for a member',
  },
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

export type ScenarioRun = { title: string; dataset?: { index: number; size: number } }

export function scenarioCoverageErrors(
  successful: Array<string | ScenarioRun>,
  coverage = routeCoverage
) {
  const successfulRuns = successful.map((run) => (typeof run === 'string' ? { title: run } : run))

  return Object.entries(coverage)
    .filter(([, entry]) => {
      if (!('scenario' in entry)) return false
      const runs = successfulRuns.filter(({ title }) => title === entry.scenario)
      const dataset = runs[0]?.dataset
      if (!dataset) return runs.length !== 1
      return (
        runs.length !== dataset.size ||
        runs.some((run) => run.dataset?.size !== dataset.size) ||
        new Set(runs.map((run) => run.dataset?.index)).size !== dataset.size
      )
    })
    .map(([name]) => `Unverified scenario: ${name}`)
    .sort()
}
