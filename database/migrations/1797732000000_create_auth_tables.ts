import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('people', (table) => {
      table.uuid('id').primary()
      table.string('name', 60).notNullable()
      table.string('color').notNullable()
      table.timestamp('created_at').notNullable().defaultTo(this.now())
      table.timestamp('updated_at').notNullable().defaultTo(this.now())
    })

    this.schema.createTable('accounts', (table) => {
      table.uuid('id').primary()
      table.uuid('person_id').notNullable().unique().references('people.id').onDelete('CASCADE')
      table.boolean('is_admin').notNullable().defaultTo(false).checkIn(['0', '1'])
      table.string('webauthn_user_id').notNullable().unique()
      table.timestamp('last_seen_at')
      table.timestamp('created_at').notNullable().defaultTo(this.now())
      table.timestamp('updated_at').notNullable().defaultTo(this.now())
    })

    this.schema.createTable('passkeys', (table) => {
      table.uuid('id').primary()
      table.uuid('account_id').notNullable().references('accounts.id').onDelete('CASCADE').index()
      table.text('credential_id').notNullable().unique()
      table.binary('public_key').notNullable()
      table.integer('counter').notNullable()
      table.json('transports').notNullable()
      table.string('label', 60).notNullable()
      table.timestamp('last_used_at')
      table.timestamp('created_at').notNullable().defaultTo(this.now())
      table.timestamp('updated_at').notNullable().defaultTo(this.now())
    })

    this.schema.createTable('one_time_links', (table) => {
      table.uuid('id').primary()
      table.string('kind').notNullable().checkIn(['invitation', 'recovery', 'device'])
      table.uuid('person_id').notNullable().references('people.id').onDelete('CASCADE')
      table.string('token_hash').notNullable().unique()
      table.boolean('grants_admin').notNullable().defaultTo(false).checkIn(['0', '1'])
      table.uuid('created_by_id').references('people.id').onDelete('SET NULL')
      table.bigInteger('expires_at').notNullable().index()
      table.timestamp('created_at').notNullable().defaultTo(this.now())
      table.timestamp('updated_at').notNullable().defaultTo(this.now())
      table.unique(['kind', 'person_id'])
    })

    this.schema.createTable('sessions', (table) => {
      table.string('id').primary()
      table.text('data').notNullable()
      table.string('user_id').nullable().index()
      table.timestamp('expires_at').notNullable().index()
    })

    this.schema.createTable('rate_limits', (table) => {
      table.string('key', 255).notNullable().primary()
      table.integer('points', 9).notNullable().defaultTo(0)
      table.bigint('expire').unsigned()
    })

    this.schema.createTable('login_challenges', (table) => {
      table.string('session_id').notNullable()
      table.string('purpose').notNullable()
      table.string('value').notNullable()
      table.string('user_handle')
      table.bigInteger('expires_at').notNullable().index()
      table.primary(['session_id', 'purpose'])
    })

    this.schema.createTable('dev_login_links', (table) => {
      table.string('token_hash').primary()
      table.uuid('account_id').notNullable().references('accounts.id').onDelete('CASCADE')
      table.bigInteger('expires_at').notNullable().index()
    })
  }

  async down() {
    for (const table of [
      'dev_login_links',
      'login_challenges',
      'rate_limits',
      'sessions',
      'one_time_links',
      'passkeys',
      'accounts',
      'people',
    ])
      this.schema.dropTable(table)
  }
}
