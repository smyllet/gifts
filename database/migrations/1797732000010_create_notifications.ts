import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('notifications', (table) => {
      table.uuid('id').primary()
      table.uuid('account_id').notNullable().references('accounts.id').onDelete('CASCADE')
      table
        .string('type')
        .notNullable()
        .checkIn([
          'wish_changed',
          'wish_withdrawn',
          'wish_received',
          'reservation_released',
          'manager_added',
        ])
      table.uuid('about_person_id').references('people.id').onDelete('CASCADE').index()
      table.uuid('reservation_id').references('reservations.id').onDelete('SET NULL').index()
      // A Wish or a Surprise, and what is still told of it once it is gone: no foreign key.
      table.uuid('gift_id')
      table.uuid('recipient_person_id').references('people.id').onDelete('SET NULL').index()
      table.uuid('list_id').references('lists.id').onDelete('SET NULL').index()
      table.json('data').notNullable()
      table.timestamp('read_at')
      table.timestamp('created_at').notNullable().defaultTo(this.now())
      table.timestamp('updated_at').notNullable().defaultTo(this.now())
      table.index(['account_id', 'updated_at'])
    })

    this.schema.createTable('push_subscriptions', (table) => {
      table.uuid('id').primary()
      table.uuid('account_id').notNullable().references('accounts.id').onDelete('CASCADE').index()
      table.string('session_id').notNullable().index()
      table.text('endpoint').notNullable().unique()
      table.string('p256dh').notNullable()
      table.string('auth').notNullable()
      table.timestamp('created_at').notNullable().defaultTo(this.now())
      table.timestamp('updated_at').notNullable().defaultTo(this.now())
    })
    // A session ends in many places: none of them may forget its device.
    this.schema.raw(
      `CREATE TRIGGER push_subscriptions_end AFTER DELETE ON sessions BEGIN
        DELETE FROM push_subscriptions WHERE session_id = OLD.id;
      END`
    )
  }

  async down() {
    this.schema.raw('DROP TRIGGER push_subscriptions_end')
    this.schema.dropTable('push_subscriptions')
    this.schema.dropTable('notifications')
  }
}
