import { BaseModel, column } from '@adonisjs/lucid/orm'

type Description = {
  name: string
  priceCents: number | null
  url: string | null
  imageId: string | null
}

/** What the Wish or the Surprise said when it was reserved. It outlives them. */
export type Snapshot = {
  recipientName: string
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
}
