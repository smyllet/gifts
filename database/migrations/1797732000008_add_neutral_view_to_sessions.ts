import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    // Native SQLite column operations: no session is copied nor lost.
    this.schema.raw('ALTER TABLE sessions ADD COLUMN neutral_entry varchar(255)')
  }

  async down() {
    this.schema.raw('ALTER TABLE sessions DROP COLUMN neutral_entry')
  }
}
