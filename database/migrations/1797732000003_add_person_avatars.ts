import { BaseSchema } from '@adonisjs/lucid/schema'
import { avatarColors, avatarShapes } from '../../inertia/avatar_palette.js'

function paletteColumn(name: string, values: readonly string[]) {
  const allowed = values.map((value) => `'${value}'`).join(', ')
  return `${name} varchar(255) NOT NULL DEFAULT '${values[0]}' CHECK (${name} IN (${allowed}))`
}

export default class extends BaseSchema {
  async up() {
    this.defer(async (db) => {
      // Native SQLite column operations preserve tables that reference people.
      await db.rawQuery(`ALTER TABLE people ADD COLUMN ${paletteColumn('new_color', avatarColors)}`)
      await db.rawQuery(`ALTER TABLE people ADD COLUMN ${paletteColumn('shape', avatarShapes)}`)
      const people = await db.from('people').select('id').orderBy(['created_at', 'id'])
      for (const [index, { id }] of people.entries()) {
        const color = index % avatarColors.length
        const round = Math.floor(index / avatarColors.length)
        await db
          .from('people')
          .where({ id })
          .update({
            new_color: avatarColors[color],
            shape: avatarShapes[(color + round) % avatarShapes.length],
          })
      }
      await db.rawQuery('ALTER TABLE people DROP COLUMN color')
      await db.rawQuery('ALTER TABLE people RENAME COLUMN new_color TO color')
    })
  }

  async down() {
    this.defer(async (db) => {
      await db.rawQuery("ALTER TABLE people ADD COLUMN old_color varchar(255) NOT NULL DEFAULT ''")
      await db.rawQuery('UPDATE people SET old_color = color')
      await db.rawQuery('ALTER TABLE people DROP COLUMN color')
      await db.rawQuery('ALTER TABLE people DROP COLUMN shape')
      await db.rawQuery('ALTER TABLE people RENAME COLUMN old_color TO color')
    })
  }
}
