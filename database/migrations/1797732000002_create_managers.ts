import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('managers', (table) => {
      table.uuid('id').primary()
      table.uuid('manager_person_id').notNullable().references('people.id').onDelete('CASCADE')
      table
        .uuid('managed_person_id')
        .notNullable()
        .references('people.id')
        .onDelete('CASCADE')
        .index()
      table.unique(['manager_person_id', 'managed_person_id'])
      table.check('manager_person_id <> managed_person_id')
      table.timestamp('created_at').notNullable().defaultTo(this.now())
      table.timestamp('updated_at').notNullable().defaultTo(this.now())
    })
  }

  async down() {
    this.schema.dropTable('managers')
  }
}
