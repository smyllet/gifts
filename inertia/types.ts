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

export type AdminPage = {
  brand: string
  brandInitial: string
  title: string
  homeUrl: string
  homeLabel: string
  meUrl: string
  meLabel: string
  navigationLabel: string
  skipLabel: string
  adminNavigation: AdminNavigation
  labels: Record<string, string>
}

export type PersonAppearance = Avatar & { name: string }
export type AvatarLabels = {
  color: string
  shape: string
  colors: Record<string, string>
  shapes: Record<string, string>
}
export type ManagerEntry = PersonAppearance & { id: string; action: string; deleteUrl: string }
export type ManagerChoice = PersonAppearance & { id: string }
