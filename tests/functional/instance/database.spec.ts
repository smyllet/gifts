import { randomUUIDv7 } from 'node:crypto'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import { avatarColors, avatarShapes } from '../../../inertia/avatar_palette.js'

test.group('SQLite connection', () => {
  test('INS-8 SQLite connection enables foreign_keys and WAL journal_mode', async ({ assert }) => {
    const foreignKeys = await db.rawQuery<{ foreign_keys: number }[]>('PRAGMA foreign_keys')
    const journalMode = await db.rawQuery<{ journal_mode: string }[]>('PRAGMA journal_mode')
    const busyTimeout = await db.rawQuery<{ timeout: number }[]>('PRAGMA busy_timeout')
    const synchronous = await db.rawQuery<{ synchronous: number }[]>('PRAGMA synchronous')

    assert.equal(foreignKeys[0]?.foreign_keys, 1)
    assert.equal(journalMode[0]?.journal_mode?.toLowerCase(), 'wal')
    assert.equal(busyTimeout[0]?.timeout, 5000)
    assert.equal(synchronous[0]?.synchronous, 1)
  })
})

test('ADM-18 migrates 144 distinct avatars and preserves dependent rows in both directions', async ({
  assert,
}) => {
  const file = '1797732000003_add_person_avatars'
  const { default: Migration } = await import(`../../../database/migrations/${file}.js`)
  const trx = await db.transaction()
  try {
    await trx.from('people').delete()
    await trx.from('groups').delete()
    await trx.from('sessions').delete()
    await new Migration(trx, file).execDown()
    await trx.table('people').multiInsert(
      Array.from({ length: 144 }, (_, index) => ({
        id: String(index),
        name: 'Brumétoile',
        color: 'legacy',
      }))
    )
    await trx
      .table('accounts')
      .insert({ id: 'avatar-account', person_id: '0', webauthn_user_id: 'avatar-user' })
    await trx.table('passkeys').insert({
      id: 'avatar-key',
      account_id: 'avatar-account',
      credential_id: 'avatar-credential',
      public_key: Buffer.alloc(0),
      counter: 0,
      transports: '[]',
      label: 'Tablette',
    })
    await trx.table('groups').insert({ id: 'avatar-group', name: 'Rives', name_key: 'rives' })
    await trx.table('group_people').insert({ person_id: '1', group_id: 'avatar-group' })
    await trx
      .table('managers')
      .insert({ id: 'avatar-manager', manager_person_id: '0', managed_person_id: '1' })
    await trx.table('sessions').insert({
      id: 'avatar-session',
      user_id: 'avatar-account',
      data: '{}',
      expires_at: 1700000000000,
    })
    await trx.table('one_time_links').insert({
      id: 'avatar-link',
      person_id: '1',
      created_by_id: '0',
      kind: 'invitation',
      token_hash: 'avatar-token',
      expires_at: 1700000000000,
    })
    await trx.table('dev_login_links').insert({
      account_id: 'avatar-account',
      token_hash: 'avatar-demo-token',
      expires_at: 1700000000000,
    })
    const tables = [
      'accounts',
      'passkeys',
      'groups',
      'group_people',
      'managers',
      'sessions',
      'one_time_links',
      'dev_login_links',
    ]
    const snapshot = () => Promise.all(tables.map((table) => trx.from(table).select('*')))
    const before = await snapshot()
    assert.deepEqual(
      before.map((rows) => rows.length),
      tables.map(() => 1)
    )
    await new Migration(trx, file).execUp()
    assert.deepEqual(await snapshot(), before)
    const avatars = await trx.from('people').select('color', 'shape')
    assert.equal(new Set(avatars.map(({ color, shape }) => `${color}/${shape}`)).size, 144)
    assert.sameMembers([...new Set(avatars.map(({ color }) => color))], [...avatarColors])
    assert.sameMembers([...new Set(avatars.map(({ shape }) => shape))], [...avatarShapes])
    for (const column of ['color', 'shape']) {
      await assert.rejects(
        () =>
          trx
            .from('people')
            .where('id', '0')
            .update({ [column]: null }),
        /NOT NULL/
      )
      await assert.rejects(
        () =>
          trx
            .from('people')
            .where('id', '0')
            .update({ [column]: 'unknown' }),
        /CHECK/
      )
    }
    await new Migration(trx, file).execDown()
    assert.deepEqual(await snapshot(), before)
    assert.lengthOf(await trx.from('people').select('color'), 144)
    assert.notProperty(await trx.from('people').first(), 'shape')
  } finally {
    await trx.rollback()
  }
})

test('Keeping the neutral view with the sessions loses none of them, in both directions', async ({
  assert,
}) => {
  const file = '1797732000008_add_neutral_view_to_sessions'
  const { default: Migration } = await import(`../../../database/migrations/${file}.js`)
  const trx = await db.transaction()
  try {
    await trx.from('sessions').delete()
    await new Migration(trx, file).execDown()
    const session = { id: 'open', user_id: null, data: '{}', expires_at: 1700000000000 }
    await trx.table('sessions').insert(session)
    await new Migration(trx, file).execUp()
    assert.deepEqual(await trx.from('sessions'), [{ ...session, neutral_entry: null }])
    await trx.from('sessions').update({ neutral_entry: 'entry' })
    await new Migration(trx, file).execDown()
    assert.deepEqual(await trx.from('sessions'), [session])
  } finally {
    await trx.rollback()
  }
})

test('The Wish tables go down and up again, and their limits hold in the database', async ({
  assert,
}) => {
  const file = '1797732000005_create_wishes'
  const { default: Migration } = await import(`../../../database/migrations/${file}.js`)
  const trx = await db.transaction()
  try {
    const schema = () =>
      trx.from('sqlite_master').whereNotNull('sql').orderBy('name').select('name', 'sql')
    const before = await schema()
    await new Migration(trx, file).execDown()
    const remaining = await schema()
    const names = remaining.map((row) => row.name)
    for (const table of ['images', 'wishes', 'wish_variants']) assert.notInclude(names, table)
    await new Migration(trx, file).execUp()
    assert.deepEqual(await schema(), before)

    const person = { id: randomUUIDv7(), name: 'Brumétoile', color: 'mint' }
    const list = { id: randomUUIDv7(), person_id: person.id, name: 'Noël' }
    const image = { id: randomUUIDv7(), uploaded_by_id: person.id, width: 10, height: 10 }
    const wish = { id: randomUUIDv7(), list_id: list.id, title: 'Théière', position: 0 }
    const variant = { id: randomUUIDv7(), wish_id: wish.id, name: 'Bleue', position: 0 }
    await trx.table('people').insert(person)
    await trx.table('lists').insert(list)
    await trx.table('images').insert(image)
    await trx.table('wishes').insert({ ...wish, image_id: image.id })
    await trx.table('wish_variants').insert({ ...variant, is_preferred: true })
    const refused = (table: string, row: object, expected: RegExp) =>
      assert.rejects(() => trx.table(table).insert({ ...row, id: randomUUIDv7() }), expected)
    await refused('images', { ...image, width: 0 }, /CHECK/)
    for (const change of [
      { title: '' },
      { title: 'a'.repeat(141) },
      { note: 'a'.repeat(1001) },
      { url: 'http://exemple.test' },
      { url: `https://${'a'.repeat(2000)}` },
      { price_cents: -1 },
      { is_favorite: 2 },
    ])
      await refused('wishes', { ...wish, ...change }, /CHECK/)
    for (const change of [
      { name: '' },
      { name: 'a'.repeat(81) },
      { url: 'http://exemple.test' },
      { price_cents: -1 },
      { is_preferred: 2 },
    ])
      await refused('wish_variants', { ...variant, ...change }, /CHECK/)
    await refused('wish_variants', { ...variant, is_preferred: true }, /UNIQUE/)
    await assert.rejects(() => trx.from('images').where('id', image.id).delete(), /FOREIGN KEY/)
    await trx.from('people').where('id', person.id).delete()
    assert.isEmpty(await trx.from('wish_variants').select('id'))
    const kept = await trx.from('images').where('id', image.id).firstOrFail()
    assert.isNull(kept.uploaded_by_id)
  } finally {
    await trx.rollback()
  }
})
