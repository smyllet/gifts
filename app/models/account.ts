import { BaseModel, column } from '@adonisjs/lucid/orm'

export default class Account extends BaseModel {
  static selfAssignPrimaryKey = true

  @column({ isPrimary: true })
  declare id: string

  @column()
  declare personId: string

  @column()
  declare isAdmin: boolean

  @column({ serializeAs: null })
  declare webauthnUserId: string
}
