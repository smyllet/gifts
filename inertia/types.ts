import type { Avatar } from './avatar_palette.js'
import type { Data } from '@generated/data'
import type { WishFields } from './composables/wish_fields.js'

export type { FieldName, FoundFields, WishFields, WishImage } from './composables/wish_fields.js'

/**
 * Bridge the shared props and flash data inferred from the Inertia
 * middleware into the Inertia client, so `usePage().props`, `usePage().flash`,
 * and layout callbacks are typed globally without passing a generic at each
 * call site.
 */
declare module '@inertiajs/core' {
  interface InertiaConfig {
    sharedPageProps: Data.SharedProps
    flashDataType: Data.FlashMessages
  }
}

/** How to add the application to the home screen of a phone. */
export type InstallHelp = { title: string; steps: string[]; note?: string }

export type AdminNavigation = {
  label: string
  subtitle: string
  people: { href: string; label: string }
  groups: { href: string; label: string }
}

export type PageShell = {
  brand: string
  brandInitial: string
  homeUrl: string
  homeLabel: string
  myListsUrl: string
  myListsLabel: string
  giftsUrl: string
  giftsLabel: string
  meUrl: string
  meLabel: string
  notificationsUrl: string
  notificationsLabel: string
  /** Absent without anything new, and in the neutral view. */
  unread?: { count: number; label: string }
  navigationLabel: string
  skipLabel: string
  adminNavigation?: AdminNavigation
}

export type NotificationsLink = {
  href: string
  label: string
  /** `shown` is short, to leave room for the bell; `label` always says the exact number. */
  unread?: { shown: string; label: string }
  current: boolean
}

export type PushOffer = {
  publicKey: string
  url: string
  subscribed: boolean
  texts: Record<
    'title' | 'titleOn' | 'help' | 'enable' | 'disable' | 'denied' | 'failure' | 'busy',
    string
  >
}

export type AdminPage = PageShell & {
  title: string
  adminNavigation: AdminNavigation
  labels: Record<string, string>
}

export type ListCard = {
  id: string
  href: string
  name: string
  date: string
  countdown: string | null
  badge: string | null
  photos: string[]
  count: string
}

export type PersonAppearance = Avatar & { name: string }
export type PersonLists = PersonAppearance & { id: string; ofPerson: string; lists: ListCard[] }
export type AvatarLabels = {
  color: string
  shape: string
  colors: Record<string, string>
  shapes: Record<string, string>
}
export type ManagerEntry = PersonAppearance & { id: string; action: string; deleteUrl: string }
export type ManagerChoice = PersonAppearance & { id: string }

export type WishValues = SurpriseValues & {
  isFavorite: boolean
  variants: Array<WishFields & { id?: string; name: string; isPreferred: boolean }>
}
export type WishEdit = {
  url: string
  favoriteUrl: string
  receivedUrl: string
  removalTitle: string
  actionsLabel: string
  values: WishValues
}
export type WishCard = {
  id: string
  href: string
  title: string
  price: string | null
  favorite?: boolean
  received?: boolean
  image: string | null
  edit: WishEdit | null
}
/** What a page knows of a Wish's Reservation. The Recipient never receives it. */
export type GiftState = {
  title: string
  actionsLabel: string
  reservation: {
    bought: boolean
    mine: boolean
    label: string
    variant: string | null
    giver: PersonAppearance
  } | null
  give: { url: string; text: string; label: string } | null
  change: {
    url: string
    buy: { text: string; label: string } | null
    variants: boolean
    variantId: string | null
    release: { text: string; title: string; help: string }
  } | null
  variants: Array<{ id: string; name: string; preferred: boolean; price: string | null }>
}
/** What a page needs to speak of Reservations, whatever is given. */
export type GiftTexts = {
  notice: string
  giveTitle: string
  giveHelp: string
  givers: Array<PersonAppearance & { id: string; text: string; help: string }>
  labels: Record<string, string>
}
/** Where nothing new can be given: only what is already given changes. */
export type KeptGiftTexts = Pick<GiftTexts, 'givers' | 'labels'>
export type GiftSecrets = GiftTexts & {
  wishes: Record<string, GiftState>
}
export type ListSecrets = GiftSecrets & { surprises: SurpriseSection | null }
export type SurpriseValues = WishFields & { title: string; note: string }
export type SurpriseEdit = { url: string; values: SurpriseValues }
export type SurpriseRemoval = { url: string; title: string }
export type Proposer = { person: PersonAppearance | null; text: string }
export type SurpriseItem = {
  id: string
  href: string
  title: string
  price: string | null
  image: string | null
  gift: GiftState
  edit: SurpriseEdit | null
  removal: SurpriseRemoval | null
  proposer: Proposer
}
export type SurpriseSection = {
  title: string
  help: string
  formHelp: string
  labels: Record<string, string>
  propose: {
    url: string
    authors: Array<PersonAppearance & { id: string; proposes: string | null; giving: string }>
  } | null
  items: SurpriseItem[]
}
/** The neutral view of a List shows no Secret. The Recipient, who reads none, is not offered it. */
export type NeutralView = {
  active: boolean
  url: string
  leaveUrl: string | null
  suggested: boolean
  label: string
  action: string
  actionLabel: string
  title: string
  help: string
  done: string
  /** What a gift chosen in the neutral view is answered. */
  refused: string
}
/** The sharing link of a List, for its Recipient and their Managers alone. */
export type ShareLink = {
  url: string
  link: string | null
  title: string
  help: string
  create: string
  copy: string
  copied: string
  revoke: string
  revokeTitle: string
  revokeHelp: string
}
export type SharedWish = {
  id: string
  title: string
  price: string | null
  favorite: boolean
  received: boolean
  image: string | null
  largeImage: string | null
  note: string | null
  link: WishLink | null
  variants: Array<{
    name: string
    preferred: boolean
    price: string | null
    link: WishLink | null
    image: string | null
  }>
}
type ShownValue = { text: string | null; image: string | null }
export type GiftAlert = {
  kind: 'withdrawn' | 'variant' | 'changed'
  title: string
  help: string | null
  changes: Array<{ label: string; before: ShownValue; after: ShownValue }>
  acknowledge: { text: string; body: { seen: string; keepVariant?: true } } | null
}
/** A gift as its giver keeps it, whatever became of the List. */
export type KeptGift = {
  id: string
  href: string
  title: string
  price: string | null
  image: string | null
  received: boolean
  state: string
  archived: string | null
  access: string | null
  origin: { href: string; text: string } | null
  acknowledgeUrl: string
  gift: GiftState
  alerts: GiftAlert[]
}
export type GiftGroup = {
  person: PersonAppearance
  list: string | null
  date: string | null
  countdown: string | null
  total: string | null
  gifts: Array<KeptGift & { moment: string | null }>
}
export type GiftAction = 'give' | 'buy' | 'unbuy' | 'variant' | 'release'
/** What proposes to put a List away once its occasion is over. */
export type ListReminder = { title: string; text: string; url: string }
export type WishLink = { url: string; domain: string }
export type FieldError = { field: string; message: string }
