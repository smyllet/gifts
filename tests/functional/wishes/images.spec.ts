import { randomBytes, randomUUIDv7 } from 'node:crypto'
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mock } from 'node:test'
import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import server from '@adonisjs/core/services/server'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import sharp from 'sharp'
import app from '@adonisjs/core/services/app'
import env from '#start/env'
import AccountMiddleware from '#middleware/account_middleware'
import { demoPeople } from '#services/demo_account'
import { sessionCookies } from '#tests/helpers/auth'
import { managerApi, managerSession } from '#tests/helpers/managers'
import { appoint, makeGroup, makeList, visit } from '#tests/helpers/lists'
import {
  imageStatus,
  makeVariants,
  makeWish,
  picture,
  sendImage,
  uploadImage,
  variantForm,
  wishForm,
} from '#tests/helpers/wishes'

const [admin, lea, paul, zoe] = demoPeople
const imagesFolder = app.makePath(env.get('STORAGE_PATH')!, 'images')

async function signIn(client: ApiClient, person: (typeof demoPeople)[number]) {
  const cookies = await managerSession(client, person)
  return { cookies, send: managerApi(client, cookies) }
}

const storedFiles = () => readdir(imagesFolder).catch(() => [] as string[])

async function clearStoredFiles() {
  await rm(imagesFolder, { recursive: true, force: true })
}

/** Reports whether anything was written in the temporary folder, even a file removed since. */
async function watchTemporaryFolder() {
  const previous = process.env.TMPDIR
  const folder = await mkdtemp(join(tmpdir(), 'gifts-upload-'))
  const { mtimeNs } = await stat(folder, { bigint: true })
  process.env.TMPDIR = folder
  return {
    async untouched() {
      const now = await stat(folder, { bigint: true })
      return now.mtimeNs === mtimeNs
    },
    async stop() {
      if (previous === undefined) delete process.env.TMPDIR
      else process.env.TMPDIR = previous
      await rm(folder, { recursive: true, force: true })
    },
  }
}

test.group('Images', (group) => {
  group.each.setup(async () => {
    const clear = async () => {
      await db.from('people').delete()
      await db.from('groups').delete()
      await db.from('images').delete()
      await db.from('sessions').delete()
      await limiter.clear()
      await clearStoredFiles()
    }
    await clear()
    return clear
  })

  test('A converted picture is not kept in memory', async ({ assert, client }) => {
    const { cookies } = await signIn(client, lea)
    await uploadImage(client, cookies)
    assert.equal(sharp.cache().items.current, 0)
  })

  test('WSH-8 a picture is turned upright, reduced, stripped of its metadata and saved in two sizes', async ({
    assert,
    client,
  }) => {
    const { cookies } = await signIn(client, lea)
    const temporary = await watchTemporaryFolder()
    try {
      // The camera was held sideways: shown upright, the left half (red) is at the top.
      const original = await sharp(await picture(2400, 1600))
        .withExif({
          IFD0: { Copyright: 'CANARY-EXIF' },
          IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '48/1 51/1 0/1' },
        })
        .withMetadata({ orientation: 6 })
        .jpeg()
        .toBuffer()
      const { exif } = await sharp(original).metadata()
      assert.isDefined(exif)
      const sent = await sendImage(client, cookies, original)
      sent.assertStatus(201)
      const { id } = sent.body()
      assert.deepEqual(sent.body(), {
        id,
        url: `/images/${id}/400`,
        width: 800,
        height: 1200,
      })
      const row = await db.from('images').where('id', id).firstOrFail()
      assert.include(row, {
        uploaded_by_id: lea.id,
        width: 800,
        height: 1200,
        attached_at: null,
        unreferenced_at: null,
      })
      for (const [size, width, height] of [
        [1200, 800, 1200],
        [400, 267, 400],
      ]) {
        const served = await client.get(`/images/${id}/${size}`).cookies(cookies)
        served.assertStatus(200)
        served.assertHeader('content-type', 'image/webp')
        served.assertHeader('cache-control', 'private, no-store')
        served.assertHeader('x-content-type-options', 'nosniff')
        const image = sharp(served.body())
        const metadata = await image.metadata()
        assert.include(metadata, { format: 'webp', width, height })
        for (const kind of ['exif', 'xmp', 'iptc', 'icc', 'orientation'] as const)
          assert.isUndefined(metadata[kind], kind)
        assert.notInclude(served.body().toString('latin1'), 'CANARY-')
        const top = await sharp(served.body())
          .extract({ left: 10, top: 10, width: 1, height: 1 })
          .raw()
          .toBuffer()
        assert.isAbove(top[0]!, 200)
        assert.isBelow(top[2]!, 60)
      }
      assert.sameMembers(await storedFiles(), [`${id}-1200.webp`, `${id}-400.webp`])
      assert.isTrue(await temporary.untouched())
    } finally {
      await temporary.stop()
    }
  })

  test('WSH-8 a small picture keeps its size')
    .with(['jpeg' as const, 'png' as const, 'webp' as const])
    .run(async ({ assert, client }, format) => {
      const { cookies } = await signIn(client, lea)
      const sent = await sendImage(client, cookies, await picture(60, 40, format))
      sent.assertStatus(201)
      assert.include(sent.body(), { width: 60, height: 40 })
    })

  test('WSH-8 a disguised, broken, heavy or oversized file is refused and leaves nothing behind')
    .with([
      'text',
      'svg',
      'gif',
      'tiff',
      'broken',
      'truncated',
      'heavy',
      'heavier than a request',
      'oversized',
      'other field',
      'nothing',
    ])
    .run(async ({ assert, client }, kind) => {
      const { cookies } = await signIn(client, lea)
      const flat = (width: number, height: number) =>
        sharp({ create: { width, height, channels: 3, background: '#fff' } })
      const contents: Record<string, () => Promise<Buffer>> = {
        'text': async () => Buffer.from('<script>alert(1)</script>'),
        'svg': async () =>
          Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'),
        'gif': () => flat(9, 9).gif().toBuffer(),
        'tiff': () => flat(9, 9).tiff().toBuffer(),
        'broken': async () => {
          const whole = await picture()
          return Buffer.concat([whole.subarray(0, 4), randomBytes(500)])
        },
        'truncated': async () => {
          const whole = await picture(600, 400)
          return whole.subarray(0, Math.floor(whole.length / 2))
        },
        'heavy': async () => Buffer.concat([await picture(), Buffer.alloc(15 * 1024 * 1024)]),
        'heavier than a request': async () =>
          Buffer.concat([await picture(), Buffer.alloc(21 * 1024 * 1024)]),
        'oversized': () => flat(8000, 6400).png().toBuffer(),
        'other field': () => picture(),
        'nothing': async () => Buffer.alloc(0),
      }
      const temporary = await watchTemporaryFolder()
      try {
        const sent = await sendImage(client, cookies, await contents[kind](), {
          field: kind === 'other field' ? 'avatar' : 'image',
        })
        sent.assertStatus(422)
        assert.match(
          sent.body().message,
          kind.startsWith('heavy') || kind.startsWith('heavier')
            ? /^Cette photo dépasse 15 Mo\./
            : kind === 'oversized'
              ? /^Cette photo est trop grande/
              : /^Choisis une photo JPEG, PNG ou WebP/
        )
        assert.lengthOf(await db.from('images'), 0)
        assert.deepEqual(await storedFiles(), [])
        assert.isTrue(await temporary.untouched())
      } finally {
        await temporary.stop()
      }
    })

  test('A request without a file receives the same refusal', async ({ assert, client }) => {
    const { send } = await signIn(client, lea)
    const refused = await send('post', '/images', { image: 'photo.jpg' })
    refused.assertStatus(422)
    assert.lengthOf(await db.from('images'), 0)
  })

  test('A request without a session is refused before anything is written', async ({
    assert,
    client,
  }) => {
    const { cookies } = await signIn(client, lea)
    const guest = sessionCookies(await client.get('/login'))
    const noToken = { ...cookies }
    delete noToken['XSRF-TOKEN']
    const temporary = await watchTemporaryFolder()
    try {
      const anonymous = await sendImage(client, guest, await picture())
      anonymous.assertStatus(302)
      anonymous.assertHeader('location', '/login')
      const forged = await sendImage(client, noToken, await picture())
      forged.assertStatus(403)
      assert.lengthOf(await db.from('images'), 0)
      assert.deepEqual(await storedFiles(), [])
      assert.isTrue(await temporary.untouched())
    } finally {
      await temporary.stop()
    }
  })

  test('A file sent to a route that expects none is never written', async ({ assert, client }) => {
    const { cookies } = await signIn(client, lea)
    const list = await makeList(lea.id)
    const temporary = await watchTemporaryFolder()
    try {
      const refused = await client
        .post(`/lists/${list}/wishes`)
        .cookies(cookies)
        .header('X-CSRF-TOKEN', cookies['XSRF-TOKEN']!)
        .accept('json')
        .field('title', 'Théière')
        .file('image', await picture(), { filename: 'photo.jpg' })
      refused.assertStatus(422)
      assert.isTrue(await temporary.untouched())
    } finally {
      await temporary.stop()
    }
  })

  test('An interrupted upload leaves nothing behind', async ({ assert, client }) => {
    const { cookies } = await signIn(client, lea)
    const temporary = await watchTemporaryFolder()
    try {
      const node = server.getNodeServer()!
      const { port } = node.address() as { port: number }
      const closed = new Promise<void>((resolve) =>
        node.once('request', (incoming, response) => {
          incoming.once('data', () => upload.destroy())
          response.once('close', resolve)
        })
      )
      const upload = request({
        port,
        host: env.get('HOST'),
        method: 'POST',
        path: '/images',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'multipart/form-data; boundary=limite',
          'Content-Length': 1_000_000,
          'X-CSRF-TOKEN': cookies['XSRF-TOKEN'],
          'Cookie': Object.entries(cookies)
            .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
            .join('; '),
        },
      })
      upload.on('error', () => {})
      upload.write(
        '--limite\r\nContent-Disposition: form-data; name="image"; filename="a.jpg"\r\n' +
          'Content-Type: image/jpeg\r\n\r\n'
      )
      upload.write(await picture(600, 400))
      await closed
      const next = await sendImage(client, cookies, await picture())
      next.assertStatus(201)
      assert.lengthOf(await db.from('images'), 1)
      assert.lengthOf(await storedFiles(), 2)
      assert.isTrue(await temporary.untouched())
    } finally {
      await temporary.stop()
    }
  })

  test('A session closed during the upload keeps neither row nor file', async ({
    assert,
    client,
  }) => {
    const { cookies } = await signIn(client, lea)
    const handle = AccountMiddleware.prototype.handle
    mock.method(
      AccountMiddleware.prototype,
      'handle',
      function (
        this: AccountMiddleware,
        ctx: Parameters<typeof handle>[0],
        next: Parameters<typeof handle>[1]
      ) {
        return handle.call(this, ctx, async () => {
          await db.from('sessions').delete()
          return next()
        })
      }
    )
    try {
      const refused = await sendImage(client, cookies, await picture())
      refused.assertStatus(401)
      assert.lengthOf(await db.from('images'), 0)
      assert.deepEqual(await storedFiles(), [])
    } finally {
      mock.restoreAll()
    }
  })

  test('WSH-9 an image answers 404 to an Account that sees nothing referencing it', async ({
    assert,
    client,
  }) => {
    const recipient = await signIn(client, lea)
    const member = await signIn(client, paul)
    const outsiders = [await signIn(client, zoe), await signIn(client, admin)]
    const family = await makeGroup('Famille', lea.id, paul.id)
    await makeGroup('Pétanque', lea.id, zoe.id)
    const shared = await makeList(lea.id, [family])
    const draft = await makeList(lea.id)
    const onWish = await uploadImage(client, recipient.cookies)
    const onVariant = await uploadImage(client, recipient.cookies)
    const hidden = await uploadImage(client, recipient.cookies)
    // Never attached: only the sender sees it.
    for (const image of [onWish, onVariant, hidden]) {
      assert.equal(await imageStatus(client, recipient.cookies, image), 200)
      assert.equal(await imageStatus(client, member.cookies, image), 404)
    }
    const variants = [variantForm('A', { imageId: onVariant }), variantForm('B')]
    for (const [list, body] of [
      [shared, wishForm({ imageId: onWish, variants })],
      [draft, wishForm({ imageId: hidden })],
    ] as const) {
      const created = await recipient.send('post', `/lists/${list}/wishes`, body)
      created.assertStatus(201)
    }
    for (const image of [onWish, onVariant]) {
      assert.equal(await imageStatus(client, recipient.cookies, image), 200)
      assert.equal(await imageStatus(client, member.cookies, image), 200)
      assert.equal(await imageStatus(client, member.cookies, image, 1200), 200)
      for (const { cookies } of outsiders)
        assert.equal(await imageStatus(client, cookies, image), 404)
    }
    assert.equal(await imageStatus(client, recipient.cookies, hidden), 200)
    assert.equal(await imageStatus(client, member.cookies, hidden), 404)

    await db.from('lists').where('id', shared).update({ archived_at: new Date().toISOString() })
    assert.equal(await imageStatus(client, recipient.cookies, onWish), 200)
    assert.equal(await imageStatus(client, member.cookies, onWish), 404)
    const guest = await client.get(`/images/${onWish}/400`).redirects(0)
    guest.assertStatus(302)
    guest.assertHeader('location', '/login')
  })

  test('WSH-9 a hidden, missing or malformed image and an unknown size answer alike', async ({
    assert,
    client,
  }) => {
    const { cookies: owner } = await signIn(client, lea)
    const { cookies } = await signIn(client, paul)
    const image = await uploadImage(client, owner)
    const mine = await uploadImage(client, cookies)
    const answers = []
    for (const path of [
      `/images/${image}/400`,
      `/images/${randomUUIDv7()}/400`,
      '/images/mauvais/400',
      `/images/${mine}/500`,
      `/images/${mine}/constructor`,
      `/images/${mine}/0400`,
    ]) {
      const response = await client.get(path).cookies(cookies).accept('json').redirects(0)
      response.assertStatus(404)
      const headers = { ...response.headers() }
      delete headers['set-cookie']
      delete headers.date
      delete headers['x-request-id']
      delete headers['content-security-policy']
      answers.push({ body: response.body(), headers })
    }
    for (const answer of answers) assert.deepEqual(answer, answers[0])
  })

  test('WSH-9 the image of someone else is refused like a missing one, on a Wish and on a Variant', async ({
    assert,
    client,
  }) => {
    const { cookies, send } = await signIn(client, lea)
    const other = await signIn(client, paul)
    await appoint(paul.id, lea.id)
    const list = await makeList(lea.id)
    const wish = await makeWish(list, 'Avant')
    const foreign = await uploadImage(client, other.cookies)
    const used = await uploadImage(client, cookies)
    const first = await send('post', `/lists/${list}/wishes`, wishForm({ imageId: used }))
    first.assertStatus(201)
    const answers = []
    for (const imageId of [foreign, randomUUIDv7(), used])
      for (const [method, path] of [
        ['post', `/lists/${list}/wishes`],
        ['put', `/wishes/${wish}`],
      ] as const) {
        const onWish = await send(method, path, wishForm({ title: 'Après', imageId }))
        onWish.assertStatus(422)
        const variants = [variantForm('A'), variantForm('B', { imageId })]
        const onVariant = await send(method, path, wishForm({ title: 'Après', variants }))
        onVariant.assertStatus(422)
        answers.push([onWish.body(), onVariant.body()])
      }
    for (const answer of answers) assert.deepEqual(answer, answers[0])
    assert.lengthOf(await db.from('wishes').where('title', 'Après'), 0)
    assert.lengthOf(await db.from('wish_variants'), 0)
    const row = await db.from('images').where('id', foreign).firstOrFail()
    assert.isNull(row.attached_at)
  })

  test('A refused Wish attaches none of its images', async ({ assert, client }) => {
    const { cookies, send } = await signIn(client, lea)
    const list = await makeList(lea.id)
    const image = await uploadImage(client, cookies)
    // The same new image cannot serve twice.
    const variants = [variantForm('A', { imageId: image }), variantForm('B')]
    const refused = await send(
      'post',
      `/lists/${list}/wishes`,
      wishForm({ imageId: image, variants })
    )
    refused.assertStatus(422)
    const free = await db.from('images').where('id', image).firstOrFail()
    assert.isNull(free.attached_at)
    assert.lengthOf(await db.from('wishes'), 0)
    assert.equal(await imageStatus(client, cookies, image), 200)
  })

  test('An image already in place stays when another Manager saves the Wish', async ({
    assert,
    client,
  }) => {
    const { cookies, send } = await signIn(client, lea)
    const manager = await signIn(client, paul)
    await appoint(paul.id, lea.id)
    const list = await makeList(lea.id)
    const onWish = await uploadImage(client, cookies)
    const onVariant = await uploadImage(client, cookies)
    const created = await send(
      'post',
      `/lists/${list}/wishes`,
      wishForm({
        imageId: onWish,
        variants: [variantForm('A', { imageId: onVariant }), variantForm('B')],
      })
    )
    created.assertStatus(201)
    const wish = await db.from('wishes').firstOrFail()
    const [a, b] = await db.from('wish_variants').orderBy('position')
    const attached = await db.from('images').orderBy('id')
    const kept = await manager.send(
      'put',
      `/wishes/${wish.id}`,
      wishForm({
        title: 'Changé',
        imageId: onWish,
        variants: [
          variantForm('B', { id: b.id }),
          variantForm('A', { id: a.id, imageId: onVariant }),
        ],
      })
    )
    kept.assertStatus(200)
    const wishRow = await db.from('wishes').firstOrFail()
    const variantRow = await db.from('wish_variants').where('id', a.id).firstOrFail()
    assert.equal(wishRow.image_id, onWish)
    assert.equal(variantRow.image_id, onVariant)
    assert.deepEqual(await db.from('images').orderBy('id'), attached)
  })

  test('Two Wishes that claim the same image together do not share it', async ({
    assert,
    client,
  }) => {
    const { cookies, send } = await signIn(client, lea)
    const list = await makeList(lea.id)
    const imageId = await uploadImage(client, cookies)
    const responses = await Promise.all(
      ['A', 'B'].map((title) => send('post', `/lists/${list}/wishes`, wishForm({ title, imageId })))
    )
    assert.sameMembers(
      responses.map((response) => response.status()),
      [201, 422]
    )
    assert.lengthOf(await db.from('wishes').where('image_id', imageId), 1)
    assert.lengthOf(await db.from('wishes'), 1)
  })

  test('The image of a removed or changed Wish or Variant answers 404 to everyone, even its sender')
    .with(['removed Wish', 'replaced image', 'cleared image', 'removed Variant', 'removed List'])
    .run(async ({ assert, client }, change) => {
      const { cookies, send } = await signIn(client, lea)
      const member = await signIn(client, paul)
      const family = await makeGroup('Famille', lea.id, paul.id)
      const list = await makeList(lea.id, [family])
      const image = await uploadImage(client, cookies)
      const onVariant = change === 'removed Variant'
      const created = await send(
        'post',
        `/lists/${list}/wishes`,
        wishForm(
          onVariant
            ? { variants: [variantForm('A', { imageId: image }), variantForm('B')] }
            : { imageId: image }
        )
      )
      created.assertStatus(201)
      const { id } = await db.from('wishes').firstOrFail()
      const { attached_at: attachedAt } = await db.from('images').firstOrFail()
      assert.isNotNull(attachedAt)
      assert.equal(await imageStatus(client, member.cookies, image), 200)
      const imageId = change === 'replaced image' ? await uploadImage(client, cookies) : null
      const done =
        change === 'removed Wish'
          ? await send('delete', `/wishes/${id}`)
          : change === 'removed List'
            ? await send('delete', `/lists/${list}`)
            : await send('put', `/wishes/${id}`, wishForm({ imageId }))
      done.assertStatus(200)
      for (const account of [cookies, member.cookies])
        for (const size of [400, 1200])
          assert.equal(await imageStatus(client, account, image, size), 404)
      const row = await db.from('images').where('id', image).firstOrFail()
      assert.equal(row.attached_at, attachedAt)
      // Once detached it cannot come back either.
      const other = await makeList(lea.id)
      const again = await send('post', `/lists/${other}/wishes`, wishForm({ imageId: image }))
      again.assertStatus(422)
    })

  test('The first images of a Variant cannot be taken by another place of the same Wish', async ({
    assert,
    client,
  }) => {
    const { cookies, send } = await signIn(client, lea)
    const list = await makeList(lea.id)
    const image = await uploadImage(client, cookies)
    await db.from('images').where('id', image).update({ attached_at: new Date().toISOString() })
    const wish = await makeWish(list, 'Avant', { image_id: image })
    const [a, b] = await makeVariants(wish, ['A', 'B'])
    const moved = await send(
      'put',
      `/wishes/${wish}`,
      wishForm({
        variants: [variantForm('A', { id: a, imageId: image }), variantForm('B', { id: b })],
      })
    )
    moved.assertStatus(422)
    const kept = await db.from('wishes').firstOrFail()
    assert.equal(kept.image_id, image)
    const page = await visit(client, cookies, `/wishes/${wish}`)
    assert.deepEqual(page.body().props.image, {
      url: `/images/${image}/1200`,
      width: 60,
      height: 40,
    })
  })
})
