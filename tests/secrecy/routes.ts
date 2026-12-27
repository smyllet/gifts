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
  'lists.archive': {
    scenario: 'Hidden Lists change neither the home nor any List route for a member',
  },
  'lists.dismissReminder': {
    scenario: 'Hidden Lists change neither the home nor any List route for a member',
  },
  'list_copies.create': {
    scenario: 'Hidden Wishes and images change no Wish, order or image route for a member',
  },
  'list_copies.store': {
    scenario: 'Hidden Wishes and images change no Wish, order or image route for a member',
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
  'wishes.received': {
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
  'link_previews.store': {
    scenario:
      'The links read for a Surprise tell its recipient nothing, whatever they read themselves',
  },
  'wish_reservations.store': {
    scenario:
      'SEC-3 every write of {who} answers and leaves the same pages whether gifts are reserved or not',
  },
  'reservations.update': {
    scenario:
      'SEC-3 every write of {who} answers and leaves the same pages whether gifts are reserved or not',
  },
  'reservations.destroy': {
    scenario:
      'SEC-3 every write of {who} answers and leaves the same pages whether gifts are reserved or not',
  },
  'surprises.store': {
    scenario:
      'SEC-3 every write of {who} answers and leaves the same pages whether gifts are reserved or not',
  },
  'surprises.update': {
    scenario:
      'SEC-3 every write of {who} answers and leaves the same pages whether gifts are reserved or not',
  },
  'surprises.destroy': {
    scenario:
      'SEC-3 every write of {who} answers and leaves the same pages whether gifts are reserved or not',
  },
  'surprise_reservations.store': {
    scenario:
      'SEC-3 every write of {who} answers and leaves the same pages whether gifts are reserved or not',
  },
  'surprises.show': {
    scenario: 'SEC-2 every page of {who} is the same whether gifts are reserved or not',
  },
  'notifications.index': {
    scenario: 'SEC-2 every page of {who} is the same whether gifts are reserved or not',
  },
  'notifications.open': {
    scenario:
      'SEC-3 every write of {who} answers and leaves the same pages whether gifts are reserved or not',
  },
  'notifications.readAll': {
    scenario:
      'SEC-3 every write of {who} answers and leaves the same pages whether gifts are reserved or not',
  },
  'push_subscriptions.store': {
    scenario:
      'SEC-3 every write of {who} answers and leaves the same pages whether gifts are reserved or not',
  },
  'push_subscriptions.destroy': {
    scenario:
      'SEC-3 every write of {who} answers and leaves the same pages whether gifts are reserved or not',
  },
  'gifts.index': {
    scenario: 'GFT-6 the gifts of a Person tell {who} nothing of what this Person gives them',
  },
  'gifts.show': {
    scenario: 'GFT-6 the gifts of a Person tell {who} nothing of what this Person gives them',
  },
  'gifts.acknowledge': {
    scenario:
      'SEC-3 every write of {who} answers and leaves the same pages whether gifts are reserved or not',
  },
  'neutral_view.destroy': {
    scenario:
      'A browser in the neutral view gets no Secret at any address, nor in any answer: {who}',
  },
  'manifest.show': {
    scenario: 'The files of the installed app are the same for everyone, without a session',
  },
  'service_worker.show': {
    scenario: 'The files of the installed app are the same for everyone, without a session',
  },
  'offline.show': {
    scenario: 'The files of the installed app are the same for everyone, without a session',
  },
  'share_links.store': {
    scenario:
      'SEC-3 every write of {who} answers and leaves the same pages whether gifts are reserved or not',
  },
  'share_links.destroy': {
    scenario:
      'SEC-3 every write of {who} answers and leaves the same pages whether gifts are reserved or not',
  },
  'shared_lists.show': {
    scenario:
      'SEC-4 the sharing link tells a guest who {who} the same whether gifts are reserved or not',
  },
  'shared_lists.answer': {
    scenario:
      'SEC-4 the sharing link tells a guest who {who} the same whether gifts are reserved or not',
  },
  'shared_images.show': {
    scenario:
      'SEC-4 the sharing link tells a guest who {who} the same whether gifts are reserved or not',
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

/** A finished test, with the name of every route the server matched while it ran. */
export type ScenarioRun = {
  title: string
  dataset?: { index: number; size: number }
  routes: readonly string[]
}

export function scenarioCoverageErrors(successful: ScenarioRun[], coverage = routeCoverage) {
  return Object.entries(coverage)
    .flatMap(([name, entry]) => {
      if (!('scenario' in entry)) return []
      const runs = successful.filter(({ title }) => title === entry.scenario)
      const dataset = runs[0]?.dataset
      const complete = dataset
        ? runs.length === dataset.size &&
          runs.every((run) => run.dataset?.size === dataset.size) &&
          new Set(runs.map((run) => run.dataset?.index)).size === dataset.size
        : runs.length === 1
      if (!complete) return [`Unverified scenario: ${name}`]
      return runs.some(({ routes }) => routes.includes(name)) ? [] : [`Uncalled route: ${name}`]
    })
    .sort()
}
