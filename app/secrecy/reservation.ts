import { BaseModel, column } from '@adonisjs/lucid/orm'
import type { AvatarColor, AvatarShape } from '../../inertia/avatar_palette.js'

export type Description = {
  /** Missing from the copies made before this identifier was kept. */
  id?: string
  name: string
  priceCents: number | null
  url: string | null
  imageId: string | null
}

/** What the Wish or the Surprise said when it was reserved. It outlives them. */
export type Snapshot = {
  recipientName: string
  /** Missing, like the shape, from the copies made before « Mes cadeaux » kept them. */
  recipientColor?: AvatarColor
  recipientShape?: AvatarShape
  listName: string
  occasionOn: string | null
  title: string
  note: string | null
  url: string | null
  priceCents: number | null
  imageId: string | null
  variant: Description | null
  variantKept: boolean
  variants: Description[]
  /** Only on the copy of a Surprise: once it is withdrawn, nothing else tells it from a Wish. */
  surprise?: true
  /**
   * Drawn when the Recipient is deleted, the same on all their gifts, to keep them together and
   * apart from a namesake. It names nobody and never leaves the server.
   */
  recipientGone?: string
}

export type ReservationStatus = 'reserved' | 'bought'

export default class Reservation extends BaseModel {
  static selfAssignPrimaryKey = true

  @column({ isPrimary: true })
  declare id: string

  @column()
  declare giverPersonId: string

  @column()
  declare recipientPersonId: string | null

  @column()
  declare listId: string | null

  @column()
  declare wishId: string | null

  @column()
  declare surpriseId: string | null

  @column()
  declare variantId: string | null

  @column()
  declare status: ReservationStatus

  @column({
    prepare: (value: Snapshot) => JSON.stringify(value),
    consume: (value: string) => JSON.parse(value),
  })
  declare snapshot: Snapshot

  /** When the Wish, the Surprise or their List went away. */
  @column()
  declare withdrawnAt: string | null

  /** When the giver chose to give a withdrawn gift anyway. */
  @column()
  declare acknowledgedAt: string | null
}
