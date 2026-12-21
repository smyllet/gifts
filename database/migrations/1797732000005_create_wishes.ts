import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('images', (table) => {
      table.uuid('id').primary()
      table.uuid('uploaded_by_id').nullable().references('people.id').onDelete('SET NULL').index()
      table.integer('width').notNullable()
      table.integer('height').notNullable()
      table.timestamp('attached_at').nullable()
      table.timestamp('unreferenced_at').nullable()
      table.timestamp('created_at').notNullable().defaultTo(this.now())
      table.timestamp('updated_at').notNullable().defaultTo(this.now())
      table.check('width > 0 AND height > 0')
    })
    this.schema.createTable('wishes', (table) => {
      table.uuid('id').primary()
      table.uuid('list_id').notNullable().references('lists.id').onDelete('CASCADE')
      table.string('title', 140).notNullable()
      table.string('note', 1000).nullable()
      table.string('url', 2000).nullable()
      table.integer('price_cents').nullable()
      table.uuid('image_id').nullable().references('images.id').index()
      table.boolean('is_favorite').notNullable().defaultTo(false)
      table.integer('position').notNullable()
      table.timestamp('received_at').nullable()
      table.timestamp('created_at').notNullable().defaultTo(this.now())
      table.timestamp('updated_at').notNullable().defaultTo(this.now())
      table.index(['list_id', 'position'])
      table.check('length(title) BETWEEN 1 AND 140')
      table.check('length(note) <= 1000')
      table.check("length(url) <= 2000 AND url LIKE 'https://%'")
      table.check('price_cents >= 0')
      table.check('is_favorite IN (0, 1)')
    })
    this.schema.createTable('wish_variants', (table) => {
      table.uuid('id').primary()
      table.uuid('wish_id').notNullable().references('wishes.id').onDelete('CASCADE')
      table.string('name', 80).notNullable()
      table.integer('price_cents').nullable()
      table.string('url', 2000).nullable()
      table.uuid('image_id').nullable().references('images.id').index()
      table.boolean('is_preferred').notNullable().defaultTo(false)
      table.integer('position').notNullable()
      table.timestamp('created_at').notNullable().defaultTo(this.now())
      table.timestamp('updated_at').notNullable().defaultTo(this.now())
      table.index(['wish_id', 'position'])
      table.check('length(name) BETWEEN 1 AND 80')
      table.check("length(url) <= 2000 AND url LIKE 'https://%'")
      table.check('price_cents >= 0')
      table.check('is_preferred IN (0, 1)')
    })
    this.schema.raw(
      'CREATE UNIQUE INDEX wish_variants_one_preferred ON wish_variants (wish_id) WHERE is_preferred = 1'
    )
  }

  async down() {
    this.schema.dropTable('wish_variants')
    this.schema.dropTable('wishes')
    this.schema.dropTable('images')
  }
}
