import { randomUUIDv7 } from 'node:crypto'
import type { ApiClient } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import sharp from 'sharp'
import { convertImage, storeImage } from '#services/images'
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
