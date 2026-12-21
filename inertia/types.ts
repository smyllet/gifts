import type { Avatar } from './avatar_palette.js'
import type { Data } from '@generated/data'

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
  meUrl: string
  meLabel: string
  navigationLabel: string
  skipLabel: string
  adminNavigation?: AdminNavigation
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

export type WishImage = { id: string; url: string }
export type WishFields = { price: string; url: string; image: WishImage | null }
export type WishValues = WishFields & {
  title: string
  note: string
  isFavorite: boolean
  variants: Array<WishFields & { id?: string; name: string; isPreferred: boolean }>
}
export type WishEdit = {
  url: string
  favoriteUrl: string
  removalTitle: string
  actionsLabel: string
  values: WishValues
}
export type WishCard = {
  id: string
  href: string
  title: string
  price: string | null
  favorite: boolean
  image: string | null
  edit: WishEdit | null
}
export type WishLink = { url: string; domain: string }
export type FieldError = { field: string; message: string }
