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
  const later = '1797732000009_create_share_links'
  const { default: Migration } = await import(`../../../database/migrations/${file}.js`)
  const { default: Later } = await import(`../../../database/migrations/${later}.js`)
  const trx = await db.transaction()
  try {
    await trx.from('sessions').delete()
    await new Later(trx, later).execDown()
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

test('Sharing links come with the sessions they already hold, and leave with the answers alone', async ({
  assert,
}) => {
  const file = '1797732000009_create_share_links'
  const { default: Migration } = await import(`../../../database/migrations/${file}.js`)
  const trx = await db.transaction()
  try {
    const schema = () =>
      trx.from('sqlite_master').whereNotNull('sql').orderBy('name').select('name', 'sql')
    await trx.from('sessions').delete()
    const before = await schema()
    await new Migration(trx, file).execDown()
    const session = { id: 'open', user_id: null, data: '{}', expires_at: 1700000000000 }
    await trx.table('sessions').insert({ ...session, neutral_entry: 'entry' })
    const [stored] = await trx.from('sessions')
    await new Migration(trx, file).execUp()
    assert.deepEqual(await schema(), before)
    assert.deepEqual(await trx.from('sessions'), [
      { ...stored, share_link_id: null, revealed_entry: null },
    ])

    const person = { id: randomUUIDv7(), name: 'Brumétoile', color: 'mint' }
    const list = { id: randomUUIDv7(), person_id: person.id, name: 'Noël' }
    const link = { id: randomUUIDv7(), list_id: list.id, token: 'a'.repeat(43) }
    await trx.table('people').insert(person)
    await trx.table('lists').insert(list)
    await trx.table('share_links').insert(link)
    for (const change of [{ token: 'b'.repeat(43) }, { list_id: randomUUIDv7() }])
      await assert.rejects(
        () => trx.table('share_links').insert({ ...link, id: randomUUIDv7(), ...change }),
        /UNIQUE|FOREIGN KEY/
      )
    const answer = { ...session, id: 'answer', share_link_id: link.id, revealed_entry: 'view' }
    await trx.table('sessions').insert(answer)
    await new Migration(trx, file).execDown()
    assert.deepEqual(await trx.from('sessions'), [stored])
    await new Migration(trx, file).execUp()
    await trx.table('share_links').insert(link)
    await trx.table('sessions').insert(answer)
    await trx.from('lists').where('id', list.id).delete()
    assert.isEmpty(await trx.from('share_links'))
    const left = await trx.from('sessions')
    assert.deepEqual(
      left.map(({ id }) => id),
      ['open']
    )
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

test('Adding the Surprises rebuilds the Reservations in both directions without losing a row, a limit or a link', async ({
  assert,
}) => {
  const file = '1797732000007_create_surprises'
  const { default: Migration } = await import(`../../../database/migrations/${file}.js`)
  const trx = await db.transaction()
  try {
    const schema = () =>
      trx.from('sqlite_master').whereNotNull('sql').orderBy('name').select('name', 'sql')
    const links = async (table: string) => {
      const rows = await trx.rawQuery(`PRAGMA foreign_key_list(${table})`)
      return rows
        .map((row: Record<string, string>) =>
          [row.from, row.table, row.to, row.on_delete].join(' ')
        )
        .sort()
    }
    const people = ['Brumétoile', 'Rosétoile', 'Plumevent'].map((name) => ({
      id: randomUUIDv7(),
      name,
      color: 'mint',
    }))
    const [recipient, giver, author] = people.map(({ id }) => id)
    const list = { id: randomUUIDv7(), person_id: recipient, name: 'Noël' }
    const image = { id: randomUUIDv7(), width: 10, height: 10 }
    const wishes = ['Théière', 'Boussole', 'Lampe'].map((title, position) => ({
      id: randomUUIDv7(),
      list_id: list.id,
      title,
      position,
    }))
    const variant = { id: randomUUIDv7(), wish_id: wishes[0]!.id, name: 'Bleue', position: 0 }
    const reservation = (changes: object) => ({
      id: randomUUIDv7(),
      giver_person_id: giver,
      recipient_person_id: recipient,
      list_id: list.id,
      snapshot: JSON.stringify({ title: 'Théière' }),
      created_at: '2026-01-02T03:04:05.000Z',
      updated_at: '2026-01-03T03:04:05.000Z',
      ...changes,
    })
    const old = [
      reservation({ wish_id: wishes[0]!.id, variant_id: variant.id }),
      reservation({ wish_id: wishes[1]!.id, status: 'bought', giver_person_id: author }),
      reservation({ withdrawn_at: '2026-02-02T00:00:00.000Z', recipient_person_id: null }),
      reservation({
        withdrawn_at: '2026-02-02T00:00:00.000Z',
        acknowledged_at: '2026-02-03T00:00:00.000Z',
        list_id: null,
      }),
    ]
    const after = await schema()
    await new Migration(trx, file).execDown()
    const before = await schema()
    assert.notInclude(
      before.map((row) => row.name),
      'surprises'
    )
    assert.notInclude(await links('reservations'), 'surprise_id surprises id SET NULL')
    await trx.table('people').multiInsert(people)
    await trx.table('lists').insert(list)
    await trx.table('images').insert(image)
    await trx.table('wishes').multiInsert(wishes)
    await trx.table('wish_variants').insert(variant)
    for (const row of old) await trx.table('reservations').insert(row)
    const rows = () => trx.from('reservations').orderBy('id')
    const saved = await rows()
    assert.lengthOf(saved, 4)
    await new Migration(trx, file).execUp()
    assert.deepEqual(await rows(), saved)
    assert.deepEqual(await schema(), after)
    assert.sameMembers(await links('reservations'), [
      'giver_person_id people id CASCADE',
      'recipient_person_id people id SET NULL',
      'list_id lists id SET NULL',
      'wish_id wishes id SET NULL',
      'surprise_id surprises id SET NULL',
      'variant_id wish_variants id SET NULL',
    ])
    assert.sameMembers(await links('surprises'), [
      'list_id lists id CASCADE',
      'author_person_id people id SET NULL',
      'image_id images id NO ACTION',
    ])

    const surprise = { id: randomUUIDv7(), list_id: list.id, title: 'Lanterne', image_id: image.id }
    await trx.table('surprises').insert({ ...surprise, author_person_id: author })
    const refused = (table: string, row: object, expected: RegExp) =>
      assert.rejects(() => trx.table(table).insert({ ...row, id: randomUUIDv7() }), expected)
    for (const change of [
      { title: '' },
      { title: 'a'.repeat(141) },
      { note: 'a'.repeat(1001) },
      { url: 'http://exemple.test' },
      { url: `https://${'a'.repeat(2000)}` },
      { price_cents: -1 },
    ])
      await refused('surprises', { ...surprise, ...change }, /CHECK/)
    const given = reservation({ surprise_id: surprise.id })
    await trx.table('reservations').insert(given)
    await refused('reservations', given, /UNIQUE/)
    await refused('reservations', reservation({ wish_id: wishes[0]!.id }), /UNIQUE/)
    await refused('reservations', reservation({ surprise_id: randomUUIDv7() }), /FOREIGN KEY/)
    for (const change of [
      { wish_id: null },
      { wish_id: wishes[2]!.id, surprise_id: surprise.id },
      { wish_id: wishes[2]!.id, status: 'lost' },
      { wish_id: wishes[2]!.id, snapshot: 'illisible' },
      { wish_id: wishes[2]!.id, recipient_person_id: giver },
    ])
      await refused('reservations', reservation(change), /CHECK/)
    // The copy is marked before its Surprise goes away, never after.
    const remove = () => trx.from('surprises').where('id', surprise.id).delete()
    await assert.rejects(remove, /CHECK/)
    await trx
      .from('reservations')
      .where('id', given.id)
      .update({ withdrawn_at: '2026-02-04T00:00:00.000Z' })
    await remove()
    const traced = await rows()
    assert.lengthOf(traced, 5)

    await new Migration(trx, file).execDown()
    assert.deepEqual(await rows(), traced)
    assert.deepEqual(await schema(), before)
    await new Migration(trx, file).execUp()
    assert.deepEqual(await rows(), traced)
    assert.isEmpty(await trx.rawQuery('PRAGMA foreign_key_check'))
  } finally {
    await trx.rollback()
  }
})

test('Going back before the Surprises keeps what their givers had reserved', async ({ assert }) => {
  const file = '1797732000007_create_surprises'
  const { default: Migration } = await import(`../../../database/migrations/${file}.js`)
  const trx = await db.transaction()
  try {
    const [recipient, giver] = [randomUUIDv7(), randomUUIDv7()]
    const [list, surprise, reservation] = [randomUUIDv7(), randomUUIDv7(), randomUUIDv7()]
    await trx.table('people').multiInsert([
      { id: recipient, name: 'Brumétoile', color: 'mint' },
      { id: giver, name: 'Rosétoile', color: 'mint' },
    ])
    await trx.table('lists').insert({ id: list, person_id: recipient, name: 'Noël' })
    await trx.table('surprises').insert({ id: surprise, list_id: list, title: 'Lanterne' })
    await trx.table('reservations').insert({
      id: reservation,
      giver_person_id: giver,
      recipient_person_id: recipient,
      list_id: list,
      surprise_id: surprise,
      snapshot: JSON.stringify({ title: 'Lanterne' }),
    })
    await new Migration(trx, file).execDown()
    const kept = await trx.from('reservations').where('id', reservation).firstOrFail()
    assert.isNull(kept.surprise_id)
    assert.isNotNull(kept.withdrawn_at)
    assert.equal(kept.snapshot, JSON.stringify({ title: 'Lanterne' }))
  } finally {
    await trx.rollback()
  }
})
