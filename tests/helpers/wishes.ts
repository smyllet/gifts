import { randomUUIDv7 } from 'node:crypto'
import { once } from 'node:events'
import { request, type ServerResponse } from 'node:http'
import type { ApiClient } from '@japa/api-client'
import { CookieClient } from '@adonisjs/core/http'
import { Encryption } from '@adonisjs/core/encryption'
import app from '@adonisjs/core/services/app'
import server from '@adonisjs/core/services/server'
import db from '@adonisjs/lucid/services/db'
import sharp from 'sharp'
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

/** Begins to send a picture, and never ends. `closed` resolves once the server knows it is given up. */
export async function beginImage(cookies: Record<string, string>, content: Buffer) {
  const node = server.getNodeServer()!
  const { port } = node.address() as { port: number }
  const jar = new CookieClient(await app.container.make(Encryption))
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
  sending.on('response', ({ statusCode }) => {
    refusal = statusCode
  })
  sending.write(
    '--limite\r\nContent-Disposition: form-data; name="image"; filename="a.jpg"\r\n' +
      'Content-Type: image/jpeg\r\n\r\n'
  )
  sending.write(content)
  const [, response] = (await once(node, 'request')) as [unknown, ServerResponse]
  const closed = once(response, 'close')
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
