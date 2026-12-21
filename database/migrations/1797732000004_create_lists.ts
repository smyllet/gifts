import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('lists', (table) => {
      table.uuid('id').primary()
      table.uuid('person_id').notNullable().references('people.id').onDelete('CASCADE').index()
      table.string('name', 80).notNullable()
      table.date('occasion_on').nullable()
      table.timestamp('archived_at').nullable()
      table.timestamp('reminder_dismissed_at').nullable()
      table.timestamp('created_at').notNullable().defaultTo(this.now())
      table.timestamp('updated_at').notNullable().defaultTo(this.now())
    })
    this.schema.createTable('list_groups', (table) => {
      table.uuid('list_id').notNullable().references('lists.id').onDelete('CASCADE')
      table.uuid('group_id').notNullable().references('groups.id').onDelete('CASCADE').index()
      table.primary(['list_id', 'group_id'])
      table.timestamp('created_at').notNullable().defaultTo(this.now())
      table.timestamp('updated_at').notNullable().defaultTo(this.now())
    })
  }

  async down() {
    this.schema.dropTable('list_groups')
    this.schema.dropTable('lists')
  }
}
