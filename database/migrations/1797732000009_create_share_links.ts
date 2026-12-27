import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('share_links', (table) => {
      table.uuid('id').primary()
      table.uuid('list_id').notNullable().unique().references('lists.id').onDelete('CASCADE')
      table.string('token', 43).notNullable().unique()
      table.timestamp('created_at').notNullable().defaultTo(this.now())
      table.timestamp('updated_at').notNullable().defaultTo(this.now())
    })
    // Native SQLite column operations: no session is copied nor lost.
    this.schema.raw(
      'ALTER TABLE sessions ADD COLUMN share_link_id varchar(255) REFERENCES share_links(id) ON DELETE CASCADE'
    )
    this.schema.raw('ALTER TABLE sessions ADD COLUMN revealed_entry varchar(255)')
    // Without it, revoking a link would read every session.
    this.schema.raw('CREATE INDEX sessions_share_link_id_index ON sessions (share_link_id)')
  }

  async down() {
    this.schema.raw('DELETE FROM sessions WHERE share_link_id IS NOT NULL')
    this.schema.raw('DROP INDEX sessions_share_link_id_index')
    this.schema.raw('ALTER TABLE sessions DROP COLUMN revealed_entry')
    this.schema.raw('ALTER TABLE sessions DROP COLUMN share_link_id')
    this.schema.dropTable('share_links')
  }
}
