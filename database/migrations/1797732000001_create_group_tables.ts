import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('groups', (table) => {
      table.uuid('id').primary()
      table.string('name', 60).notNullable()
      table.string('name_key').notNullable().unique()
      table.timestamp('created_at').notNullable().defaultTo(this.now())
      table.timestamp('updated_at').notNullable().defaultTo(this.now())
    })
    this.schema.createTable('group_people', (table) => {
      table.uuid('group_id').notNullable().references('groups.id').onDelete('CASCADE')
      table.uuid('person_id').notNullable().references('people.id').onDelete('CASCADE').index()
      table.primary(['group_id', 'person_id'])
      table.timestamp('created_at').notNullable().defaultTo(this.now())
      table.timestamp('updated_at').notNullable().defaultTo(this.now())
    })
  }

  async down() {
    this.schema.dropTable('group_people')
    this.schema.dropTable('groups')
  }
}
