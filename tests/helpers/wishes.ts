import { randomUUIDv7 } from 'node:crypto'
import { once } from 'node:events'
import { request } from 'node:http'
import { mock } from 'node:test'
import type { ApiClient } from '@japa/api-client'
import { CookieClient, type HttpContext } from '@adonisjs/core/http'
import { Encryption } from '@adonisjs/core/encryption'
import app from '@adonisjs/core/services/app'
import server from '@adonisjs/core/services/server'
import db from '@adonisjs/lucid/services/db'
import sharp from 'sharp'
import AccountMiddleware from '#middleware/account_middleware'
import { convertImage, storeImage } from '#services/images'
import env from '#start/env'
import { withSessionCookies } from './auth.js'

/** A plain picture. Its left half is red and its right half blue, to follow its orientation. */
export async function picture(width = 60, height = 40, format: 'jpeg' | 'png' | 'webp' = 'jpeg') {
  const half = await sharp({
    create: { width: Math.floor(width / 2), height, channels: 3, background: '#0000ff' },
  })
    .png()
    .toBuffer()
  return sharp({ create: { width, height, channels: 3, background: '#ff0000' } })
    .composite([{ input: half, gravity: 'east' }])
    .toFormat(format)
    .toBuffer()
}

/** Tells when the server reads the first bytes of the picture of a request, then all of it. */
export function followPicture({ request: { multipart } }: HttpContext) {
  const begun = Promise.withResolvers<void>()
  const whole = Promise.withResolvers<void>()
  const { onFile } = multipart
  multipart.onFile = (name, options, handler) =>
    onFile.call(multipart, name, options, async (part, report) => {
      const received = await handler(part, (chunk) => {
        begun.resolve()
        return report(chunk)
      })
      whole.resolve()
      return received
    })
  return { begun: begun.promise, whole: whole.promise }
}

/** Runs `act` for each picture sent by an Account, before its controller, until `stop`. */
export function onPictures(act: (ctx: HttpContext) => void) {
  const { handle } = AccountMiddleware.prototype
  const { mock: hold } = mock.method(
    AccountMiddleware.prototype,
    'handle',
    function (this: AccountMiddleware, ctx: HttpContext, next: Parameters<typeof handle>[1]) {
      act(ctx)
      return handle.call(this, ctx, next)
    }
  )
  return () => hold.restore()
}

/** Begins to send a picture, and never ends: returns once the server reads it, or refuses it. */
export async function beginImage(cookies: Record<string, string>, content: Buffer) {
  const node = server.getNodeServer()!
  const { port } = node.address() as { port: number }
  const jar = new CookieClient(await app.container.make(Encryption))
  const reached = Promise.withResolvers<{ begun: Promise<void>; closed: Promise<unknown> }>()
  const stop = onPictures((ctx) => {
    const { begun } = followPicture(ctx)
    reached.resolve({ begun, closed: once(ctx.response.response, 'close') })
  })
  const sending = request({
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
        .map(([name, value]) => {
          const sent = name === 'gifts-session' ? jar.sign(name, value) : jar.encrypt(name, value)
          return `${name}=${encodeURIComponent(sent!)}`
        })
        .join('; '),
    },
  })
  sending.on('error', () => {})
  let refusal: number | undefined
  const refused = Promise.withResolvers<void>()
  sending.on('response', ({ statusCode }) => {
    refusal = statusCode
    refused.resolve()
  })
  sending.write(
    '--limite\r\nContent-Disposition: form-data; name="image"; filename="a.jpg"\r\n' +
      'Content-Type: image/jpeg\r\n\r\n'
  )
  sending.write(content)
  const { begun, closed } = await reached.promise
  stop()
  await Promise.race([begun, refused.promise])
  return {
    /** The status of an answer that came too soon, if any. */
    refusal: () => refusal,
    async giveUp() {
      sending.destroy()
      await closed
    },
  }
}

export function sendImage(
  client: ApiClient,
  cookies: Record<string, string>,
  content: Buffer,
  { filename = 'photo.jpg', contentType = 'image/jpeg', field = 'image' } = {}
) {
  return withSessionCookies(client.post('/images'), cookies)
    .header('X-CSRF-TOKEN', cookies['XSRF-TOKEN'] ?? '')
    .accept('json')
    .redirects(0)
    .file(field, content, { filename, contentType })
}

/** Sends a picture as the Account does and returns its identifier. */
export async function uploadImage(client: ApiClient, cookies: Record<string, string>) {
  const sent = await sendImage(client, cookies, await picture())
  sent.assertStatus(201)
  return sent.body().id as string
}

export async function imageStatus(
  client: ApiClient,
  cookies: Record<string, string>,
  id: string,
  size: string | number = 400
) {
  const response = await client.get(`/images/${id}/${size}`).cookies(cookies).redirects(0)
  return response.status()
}

export async function makeWish(
  listId: string,
  title = 'Théière',
  { id = randomUUIDv7(), ...columns }: Record<string, unknown> & { id?: string } = {}
) {
  const last = await db.from('wishes').where('list_id', listId).max('position as position').first()
  await db
    .table('wishes')
    .insert({ id, list_id: listId, title, position: (last?.position ?? -1) + 1, ...columns })
  return id
}

export async function makeVariants(
  wishId: string,
  names: string[],
  columns = {},
  ids = names.map(() => randomUUIDv7())
) {
  await db.table('wish_variants').multiInsert(
    names.map((name, position) => ({
      id: ids[position],
      wish_id: wishId,
      name,
      position,
      ...columns,
    }))
  )
  return ids
}

export async function titles(listId: string) {
  const rows = await db.from('wishes').where('list_id', listId).orderBy(['position', 'id'])
  return rows.map((row) => row.title as string)
}

/** Stores a picture without a request, already attached as a Wish or a Variant would leave it. */
export async function makeImage(uploadedById: string, id: string = randomUUIDv7()) {
  const image = await convertImage(await picture())
  if (typeof image === 'string') throw new Error(image)
  await storeImage(
    image,
    (row) =>
      db
        .table('images')
        .insert({ ...row, uploaded_by_id: uploadedById, attached_at: new Date().toISOString() }),
    id
  )
  return id
}

/** Everything a Wish form sends. */
export function wishForm(changes = {}) {
  return {
    title: 'Théière',
    note: null,
    url: null,
    price: null,
    imageId: null,
    isFavorite: false,
    variants: [],
    ...changes,
  }
}

export function variantForm(name: string, changes = {}) {
  return { name, price: null, url: null, imageId: null, isPreferred: false, ...changes }
}
