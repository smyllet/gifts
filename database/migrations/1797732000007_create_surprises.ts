import { BaseSchema } from '@adonisjs/lucid/schema'

const columns = [
  'id',
  'giver_person_id',
  'recipient_person_id',
  'list_id',
  'wish_id',
  'surprise_id',
  'variant_id',
  'status',
  'snapshot',
  'withdrawn_at',
  'acknowledged_at',
  'created_at',
  'updated_at',
].join(', ')

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('surprises', (table) => {
      table.uuid('id').primary()
      table.uuid('list_id').notNullable().references('lists.id').onDelete('CASCADE').index()
      table
        .uuid('author_person_id')
        .nullable()
        .references('people.id')
        .onDelete('SET NULL')
        .index()
      table.string('title', 140).notNullable()
      table.string('note', 1000).nullable()
      table.string('url', 2000).nullable()
      table.integer('price_cents').nullable()
      table.uuid('image_id').nullable().references('images.id').index()
      table.timestamp('created_at').notNullable().defaultTo(this.now())
      table.timestamp('updated_at').notNullable().defaultTo(this.now())
      table.check('length(title) BETWEEN 1 AND 140')
      table.check('length(note) <= 1000')
      table.check("length(url) <= 2000 AND url LIKE 'https://%'")
      table.check('price_cents >= 0')
    })
    this.rebuildReservations({ linked: true })
  }

  async down() {
    // What was reserved stays with its giver, as when a Surprise is withdrawn.
    this.schema.raw(
      `UPDATE reservations SET surprise_id = NULL,
        withdrawn_at = coalesce(withdrawn_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        WHERE surprise_id IS NOT NULL`
    )
    this.rebuildReservations({ linked: false })
    this.schema.dropTable('surprises')
  }

  /** SQLite cannot add a foreign key to a table: the rows wait aside while it is made again. */
  private rebuildReservations({ linked }: { linked: boolean }) {
    this.schema.raw(`CREATE TABLE reservations_kept AS SELECT ${columns} FROM reservations`)
    this.schema.dropTable('reservations')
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
      const surprise = table.uuid('surprise_id').nullable().unique()
      if (linked) surprise.references('surprises.id').onDelete('SET NULL')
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
    this.schema.raw(
      `INSERT INTO reservations (${columns}) SELECT ${columns} FROM reservations_kept`
    )
    this.schema.dropTable('reservations_kept')
  }
}
