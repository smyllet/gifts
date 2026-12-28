import { rm, utimes } from 'node:fs/promises'
import { mock } from 'node:test'
import ace from '@adonisjs/core/services/ace'
import app from '@adonisjs/core/services/app'
import drive from '@adonisjs/drive/services/main'
import limiter from '@adonisjs/limiter/services/main'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'
import { demoPeople } from '#services/demo_account'
import { runMaintenanceDaily } from '#services/maintenance'
import env from '#start/env'
import { managerApi, managerSession } from '#tests/helpers/managers'
import { makeGroup, makeList } from '#tests/helpers/lists'
import { clearPeople, makeReservation, onlyReservation } from '#tests/helpers/reservations'
import { accountOf, makeNotification } from '#tests/helpers/notifications'
import { makeShareLink } from '#tests/helpers/shares'
import { makeSurprise } from '#tests/helpers/surprises'
import {
  makeImage,
  makeVariants,
  makeWish,
  picture,
  sendImage,
  uploadImage,
  wishForm,
} from '#tests/helpers/wishes'

const [, lea, paul, zoe] = demoPeople
const hour = 3_600_000
const ago = (hours: number) => new Date(Date.now() - hours * hour).toISOString()
const run = () => ace.exec('maintenance:run', [])
const file = (id: string, size = 400) => `images/${id}-${size}.webp`

/** Whether the row and both files are there. */
async function parts(id: string) {
  const row = await db.from('images').where('id', id).first()
  return [
    row !== null,
    await drive.use().exists(file(id)),
    await drive.use().exists(file(id, 1200)),
  ]
}
const whole = [true, true, true]
const gone = [false, false, false]

/** As if the maintenance had seen it without a reference that long ago. */
const unreferenced = (id: string, hours: number) =>
  db
    .from('images')
    .where('id', id)
    .update({ unreferenced_at: ago(hours) })

/** Every row of every table, and every image file. */
async function everything() {
  const tables: Array<{ name: string }> = await db
    .from('sqlite_schema')
    .where('type', 'table')
    .whereRaw("name NOT LIKE 'sqlite_%'")
    .orderBy('name')
    .select('name')
  const kept: string[] = []
  for (const { name } of tables)
    for (const row of await db.from(name)) kept.push(`${name} ${JSON.stringify(row)}`)
  const { objects } = await drive.use().listAll('images', { recursive: true })
  for (const object of objects) if (object.isFile) kept.push(`file ${object.key}`)
  return kept.sort()
}

test.group('Image maintenance', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('WSH-11 the maintenance deletes an image without a reference for more than 24 hours, and keeps the one a Reservation holds', async ({
    assert,
    client,
  }) => {
    await managerSession(client, lea)
    await managerSession(client, paul)
    const list = await makeList(lea.id)
    const lost = await makeImage(lea.id)
    const recent = await makeImage(lea.id)
    const kept = await makeImage(lea.id)
    await makeReservation(paul.id, await makeWish(list), {}, { imageId: kept })
    await unreferenced(lost, 25)
    await unreferenced(recent, 23)
    await unreferenced(kept, 25)
    await run()
    assert.deepEqual(await parts(lost), gone)
    assert.deepEqual(await parts(recent), whole)
    assert.deepEqual(await parts(kept), whole)
    const row = await db.from('images').where('id', kept).firstOrFail()
    assert.isNull(row.unreferenced_at)
  })

  test('a Wish, a Variant, a Surprise and a copied Variant hold their image')
    .with(['wish', 'variant', 'surprise', 'copied variant', 'withdrawn copy'])
    .run(async ({ assert, client }, holder) => {
      await managerSession(client, lea)
      await managerSession(client, paul)
      const list = await makeList(lea.id)
      const image = await makeImage(lea.id)
      const wish = await makeWish(list, 'Théière', holder === 'wish' ? { image_id: image } : {})
      if (holder === 'variant') await makeVariants(wish, ['Rouge', 'Bleue'], { image_id: image })
      if (holder === 'surprise') await makeSurprise(list, null, 'Vase', { image_id: image })
      const red = { name: 'Rouge', priceCents: null, url: null, imageId: image }
      if (holder === 'copied variant') await makeReservation(paul.id, wish, {}, { variants: [red] })
      if (holder === 'withdrawn copy') {
        await makeReservation(paul.id, wish, {}, { imageId: image })
        await db.from('reservations').update({ wish_id: null, withdrawn_at: ago(100) })
        await db.from('wishes').delete()
      }
      await unreferenced(image, 48)
      // A foreign key would keep the row as well, but with a run that fails for everyone.
      const done = await run()
      assert.equal(done.exitCode, 0)
      assert.deepEqual(await parts(image), whole)
    })

  test('the 24 hours start when the last reference goes', async ({ assert, client }) => {
    await managerSession(client, lea)
    const image = await makeImage(lea.id)
    await db
      .from('images')
      .where('id', image)
      .update({ created_at: ago(1000), attached_at: ago(1000) })
    await run()
    assert.deepEqual(await parts(image), whole)
    const { unreferenced_at: since } = await db.from('images').where('id', image).firstOrFail()
    assert.isNotNull(since)
    await run()
    const again = await db.from('images').where('id', image).firstOrFail()
    assert.equal(again.unreferenced_at, since)
  })

  test('an image that was never attached goes after 24 hours, and can no longer be attached', async ({
    assert,
    client,
  }) => {
    const cookies = await managerSession(client, lea)
    const list = await makeList(lea.id)
    const image = await uploadImage(client, cookies)
    await run()
    assert.deepEqual(await parts(image), whole)
    await db.from('images').update({ created_at: ago(25) })
    await run()
    assert.deepEqual(await parts(image), gone)
    const late = await managerApi(client, cookies)(
      'post',
      `/lists/${list}/wishes`,
      wishForm({ imageId: image })
    )
    late.assertStatus(422)
    assert.lengthOf(await db.from('wishes'), 0)
  })

  test('an attachment and a maintenance at the same time never leave a Wish without its image', async ({
    assert,
    client,
  }) => {
    const cookies = await managerSession(client, lea)
    const list = await makeList(lea.id)
    const image = await uploadImage(client, cookies)
    await db.from('images').update({ created_at: ago(25) })
    const form = wishForm({ imageId: image })
    const [saved] = await Promise.all([
      managerApi(client, cookies)('post', `/lists/${list}/wishes`, form),
      run(),
    ])
    const wishes = await db.from('wishes')
    assert.include([201, 422], saved.status())
    assert.lengthOf(wishes, saved.status() === 201 ? 1 : 0)
    assert.deepEqual(await parts(image), saved.status() === 201 ? whole : gone)
  })

  test('an interrupted deletion is finished by the next maintenance, and a missing file is no trouble', async ({
    assert,
    client,
  }) => {
    await managerSession(client, lea)
    const old = (Date.now() - 25 * hour) / 1000
    const [orphan, missing, writing] = [
      await makeImage(lea.id),
      await makeImage(lea.id),
      await makeImage(lea.id),
    ]
    await db.from('images').whereIn('id', [orphan, writing]).delete()
    await drive.use().delete(file(missing))
    await unreferenced(missing, 25)
    for (const size of [400, 1200])
      await utimes(app.makePath(env.get('STORAGE_PATH')!, file(orphan, size)), old, old)
    const done = await run()
    assert.equal(done.exitCode, 0)
    assert.deepEqual(await parts(orphan), gone)
    assert.deepEqual(await parts(missing), gone)
    // Its row may be on its way: the files are written first.
    assert.deepEqual(await parts(writing), [false, true, true])
  })

  test('the maintenance changes nothing a Recipient could read', async ({ assert, client }) => {
    await managerSession(client, lea)
    await managerSession(client, paul)
    const image = await makeImage(lea.id)
    await makeReservation(paul.id, await makeWish(await makeList(lea.id)), {}, { imageId: image })
    const read = async () => [
      await onlyReservation(),
      await db.from('wishes'),
      await db.from('lists'),
    ]
    const before = await read()
    await run()
    assert.deepEqual(await read(), before)
  })
})

test.group('Daily maintenance', () => {
  test('the server runs it every day, and one failure does not stop the next', async ({
    assert,
  }) => {
    let runs = 0
    const unhandled: unknown[] = []
    const note = (error: unknown) => unhandled.push(error)
    process.on('unhandledRejection', note)
    mock.timers.enable({ apis: ['setInterval'] })
    try {
      const stop = runMaintenanceDaily(async () => {
        runs++
        if (runs === 1) throw new Error('Disk full')
      })
      assert.equal(runs, 0)
      mock.timers.tick(24 * hour)
      await Promise.resolve()
      mock.timers.tick(24 * hour)
      assert.equal(runs, 2)
      stop()
      mock.timers.tick(48 * hour)
      assert.equal(runs, 2)
      // An unhandled rejection would stop the server.
      await new Promise((resolve) => setImmediate(resolve))
      assert.deepEqual(unhandled, [])
    } finally {
      process.off('unhandledRejection', note)
      mock.timers.reset()
    }
  })
})

test.group('Limit on pictures', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await limiter.clear()
    }
    await clear()
    return clear
  })

  test('an Account sends sixty pictures in ten minutes, and the others are not held back', async ({
    assert,
    client,
  }) => {
    const [first, second] = [await managerSession(client, lea), await managerSession(client, zoe)]
    await makeGroup('Rives', lea.id, zoe.id)
    const content = Buffer.from('not a picture')
    const statuses = new Set<number>()
    for (let sent = 0; sent < 60; sent++) {
      const answer = await sendImage(client, first, content)
      statuses.add(answer.status())
    }
    assert.deepEqual([...statuses], [422])
    const refused = await sendImage(client, first, await picture())
    refused.assertStatus(429)
    // The body the framework answers with for every limit.
    assert.equal(refused.body().errors[0].message, 'Trop de tentatives. Réessaie dans un instant.')
    assert.lengthOf(await db.from('images'), 0)
    const other = await sendImage(client, second, await picture())
    other.assertStatus(201)
  })
})

test.group('Maintenance of the whole instance', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await clearPeople()
      await limiter.clear()
      await db.from('used_challenges').delete()
      await db.from('rate_limits').delete()
      await rm(app.makePath(env.get('STORAGE_PATH')!, 'images'), { recursive: true, force: true })
    }
    await clear()
    return clear
  })

  test('DEP-2 the maintenance deletes exactly what the architecture says, and a second run changes nothing', async ({
    assert,
    client,
  }) => {
    await managerSession(client, lea)
    await managerSession(client, paul)
    const accountId = await accountOf(lea.id)
    const now = Date.now()
    const day = 24 * hour
    const list = await makeList(lea.id, [], { occasionOn: '2020-12-25', archived: true })
    await makeShareLink(list)
    // Each case is next to the one that looks the most like it, and stays.
    for (const [kind, expires] of [
      ['gone', now - 1],
      ['kept', now + hour],
    ] as const) {
      await db.table('one_time_links').insert({
        id: `${kind}-link`,
        kind: kind === 'gone' ? 'recovery' : 'device',
        person_id: lea.id,
        token_hash: `${kind}-hash`,
        expires_at: expires,
      })
      await db.table('used_challenges').insert({ value: `${kind}-challenge`, expires_at: expires })
      await db
        .table('dev_login_links')
        .insert({ token_hash: `${kind}-login`, account_id: accountId, expires_at: expires })
      await db
        .table('sent_forms')
        .insert({ account_id: accountId, id: `${kind}-form`, expires_at: expires })
      await db.table('rate_limits').insert({ key: `${kind}-limit`, points: 1, expire: expires })
      await db
        .table('sessions')
        .insert({ id: `${kind}-session`, data: '{}', user_id: accountId, expires_at: expires })
      await db.table('push_subscriptions').insert({
        id: `${kind}-push`,
        account_id: accountId,
        session_id: `${kind}-session`,
        endpoint: `https://boutique.test/${kind}`,
        p256dh: 'key',
        auth: 'auth',
      })
    }
    const old = { created_at: ago(24 * 400), updated_at: ago(24 * 400) }
    const readLongAgo = await makeNotification(lea.id, {
      read_at: new Date(now - 90 * day - 1000).toISOString(),
    })
    await makeNotification(lea.id, {
      ...old,
      read_at: new Date(now - 90 * day + hour).toISOString(),
    })
    await makeNotification(lea.id, { ...old, read_at: null })

    const lost = await makeImage(lea.id)
    await unreferenced(lost, 25)
    const neverUsed = await makeImage(lea.id)
    await db
      .from('images')
      .where('id', neverUsed)
      .update({ attached_at: null, created_at: ago(25) })
    const recent = await makeImage(lea.id)
    await unreferenced(recent, 23)
    const justSent = await makeImage(lea.id)
    await db
      .from('images')
      .where('id', justSent)
      .update({ attached_at: null, created_at: ago(23) })
    const justLeft = await makeImage(lea.id)
    const [onWish, onVariant, onSurprise, onReservation] = [
      await makeImage(lea.id),
      await makeImage(lea.id),
      await makeImage(paul.id),
      await makeImage(lea.id),
    ]
    const wish = await makeWish(list, 'Théière', { image_id: onWish })
    await makeVariants(wish, ['Rouge'], { image_id: onVariant })
    await makeSurprise(list, paul.id, 'Kaléidoscope', { image_id: onSurprise })
    await makeReservation(paul.id, wish, {}, { imageId: onReservation })
    for (const id of [onWish, onVariant, onSurprise, onReservation])
      await db
        .from('images')
        .where('id', id)
        .update({ created_at: ago(24 * 400) })
    for (const [name, hours] of [
      ['orphan', 25],
      ['waiting', 23],
    ] as const) {
      await drive.use().put(file(name), 'file')
      const date = new Date(now - hours * hour)
      await utimes(app.makePath(env.get('STORAGE_PATH')!, file(name)), date, date)
    }

    const before = await everything()
    await run()
    const after = await everything()
    const words = (rows: string[]) =>
      rows.map((row) => {
        const [table, ...rest] = row.split(' ')
        if (table === 'file') return row
        const { id, value, token_hash: hash, key } = JSON.parse(rest.join(' '))
        return `${table} ${hash ?? id ?? value ?? key}`
      })
    const left = new Set(words(after))
    assert.deepEqual(
      words(before).filter((row) => !left.has(row)),
      [
        'dev_login_links gone-login',
        ...[lost, neverUsed].flatMap((id) => [`file ${file(id, 1200)}`, `file ${file(id)}`]),
        `file ${file('orphan')}`,
        ...[lost, neverUsed].map((id) => `images ${id}`),
        `notifications ${readLongAgo}`,
        'one_time_links gone-hash',
        'push_subscriptions gone-push',
        'rate_limits gone-limit',
        'sent_forms gone-form',
        'sessions gone-session',
        'used_challenges gone-challenge',
      ].sort()
    )
    // Nothing else changes, but the image seen without a reference for the first time.
    const known = new Set(before)
    assert.deepEqual(words(after.filter((row) => !known.has(row))), [`images ${justLeft}`])
    await run()
    assert.deepEqual(await everything(), after)
  })
})
