import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('reservations', (table) => {
      table.uuid('id').primary()
      table
        .uuid('giver_person_id')
        .notNullable()
        .references('people.id')
        .onDelete('CASCADE')
        .index()
      table
        .uuid('recipient_person_id')
        .nullable()
        .references('people.id')
        .onDelete('SET NULL')
        .index()
      table.uuid('list_id').nullable().references('lists.id').onDelete('SET NULL').index()
      table.uuid('wish_id').nullable().unique().references('wishes.id').onDelete('SET NULL')
      // SQLite refuses every write on a table that references a missing one: the lot that creates
      // `surprises` adds the reference.
      table.uuid('surprise_id').nullable().unique()
      table
        .uuid('variant_id')
        .nullable()
        .references('wish_variants.id')
        .onDelete('SET NULL')
        .index()
      table.string('status').notNullable().defaultTo('reserved')
      table.json('snapshot').notNullable()
      table.timestamp('withdrawn_at').nullable()
      table.timestamp('acknowledged_at').nullable()
      table.timestamp('created_at').notNullable().defaultTo(this.now())
      table.timestamp('updated_at').notNullable().defaultTo(this.now())
      table.check("status IN ('reserved', 'bought')")
      table.check('json_valid(snapshot)')
      table.check('wish_id IS NULL OR surprise_id IS NULL')
      table.check('wish_id IS NOT NULL OR surprise_id IS NOT NULL OR withdrawn_at IS NOT NULL')
      table.check('giver_person_id <> recipient_person_id')
    })
  }

  async down() {
    this.schema.dropTable('reservations')
  }
}
