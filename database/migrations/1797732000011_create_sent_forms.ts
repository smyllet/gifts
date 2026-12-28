import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('sent_forms', (table) => {
      table.uuid('account_id').notNullable().references('accounts.id').onDelete('CASCADE')
      // Drawn by the browser: it is unknown to the other Accounts, and means nothing for them.
      table.uuid('id').notNullable()
      table.bigInteger('expires_at').notNullable().index()
      table.primary(['account_id', 'id'])
    })
  }

  async down() {
    this.schema.dropTable('sent_forms')
  }
}
