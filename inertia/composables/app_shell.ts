import { Gift, House, List, UserRound } from 'lucide-vue-next'
import type { PageShell } from '~/types'

type Section = 'home' | 'lists' | 'gifts' | 'me' | 'notifications'

/** The navigation of a signed-in page, as `AppLayout` expects it. */
export function appShell(page: PageShell, current?: Section) {
  return {
    brand: page.brand,
    brandInitial: page.brandInitial,
    adminNavigation: page.adminNavigation,
    navigationLabel: page.navigationLabel,
    skipLabel: page.skipLabel,
    notifications: {
      href: page.notificationsUrl,
      label: page.notificationsLabel,
      unread: page.unread && {
        label: page.unread.label,
        shown: page.unread.count > 99 ? '99+' : String(page.unread.count),
      },
      current: current === 'notifications',
    },
    items: [
      { href: page.homeUrl, label: page.homeLabel, icon: House, current: current === 'home' },
      { href: page.myListsUrl, label: page.myListsLabel, icon: List, current: current === 'lists' },
      { href: page.giftsUrl, label: page.giftsLabel, icon: Gift, current: current === 'gifts' },
      { href: page.meUrl, label: page.meLabel, icon: UserRound, current: current === 'me' },
    ],
  }
}
