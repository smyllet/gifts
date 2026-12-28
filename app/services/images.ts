import { Exception } from '@adonisjs/core/exceptions'
import { randomUUIDv7 } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import logger from '@adonisjs/core/services/logger'
import router from '@adonisjs/core/services/router'
import drive from '@adonisjs/drive/services/main'
import db from '@adonisjs/lucid/services/db'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import type { DatabaseQueryBuilderContract } from '@adonisjs/lucid/types/querybuilder'
import sharp from 'sharp'
import { SecrecyService } from '#secrecy/secrecy_service'
import { personViewer } from '#secrecy/viewer'
import { errorCodes } from '#services/error_codes'
import { visibleWishes } from '#services/wishes'

// Its cache keeps whole decoded pictures, up to several hundred MiB each, and none is read twice.
sharp.cache(false)

export const imageSizes = [1200, 400] as const
export type ImageSize = (typeof imageSizes)[number]
export const isImageSize = (size: number): size is ImageSize =>
  imageSizes.some((known) => known === size)
export type ImageProblem = 'invalid' | 'too_heavy' | 'too_large'

const maxBytes = 15 * 1024 * 1024
const maxPixels = 50_000_000

const file = (id: string, size: ImageSize) => `images/${id}-${size}.webp`
/** The files of an image, from the storage folder. */
export const imageFiles = (id: string) => imageSizes.map((size) => file(id, size))

export function imageUrl(id: string, size: ImageSize) {
  return router.urlBuilder.urlFor('images.show', { id, size })
}

/** Reads the sent file in memory: no temporary file exists, whatever the outcome. */
export async function readUpload({ request }: HttpContext): Promise<Buffer | ImageProblem> {
  if (!request.multipart) return 'invalid'
  const files: Buffer[] = []
  let heavy = false
  request.multipart.onFile('image', {}, async (part, report) => {
    const chunks: Buffer[] = []
    let bytes = 0
    for await (const chunk of part) {
      await report(chunk)
      bytes += chunk.length
      if (bytes > maxBytes) heavy = true
      else chunks.push(chunk)
    }
    files.push(Buffer.concat(chunks))
  })
  try {
    await request.multipart.process()
  } catch (error) {
    if (error instanceof Exception && error.code === 'E_REQUEST_ENTITY_TOO_LARGE')
      return 'too_heavy'
    throw error
  }
  if (heavy) return 'too_heavy'
  return files.length === 1 ? files[0]! : 'invalid'
}

/** The type comes from the first bytes, never from the name or the announced type. */
function isPicture(content: Buffer) {
  return (
    content.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ||
    content.subarray(0, 8).equals(Buffer.from('\x89PNG\r\n\x1a\n', 'latin1')) ||
    (content.toString('latin1', 0, 4) === 'RIFF' && content.toString('latin1', 8, 12) === 'WEBP')
  )
}

/** Turns the picture upright, reduces it and drops its metadata. The original is not kept. */
export async function convertImage(content: Buffer) {
  if (!isPicture(content)) return 'invalid' satisfies ImageProblem
  try {
    // Only the header is read here: the limit below still guards the decoding.
    const { width, height } = await sharp(content, { limitInputPixels: false }).metadata()
    if (width * height > maxPixels) return 'too_large' satisfies ImageProblem
    const image = sharp(content, { limitInputPixels: maxPixels, failOn: 'error' })
    const resized = async (size: ImageSize) =>
      image
        .clone()
        .autoOrient()
        .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true })
        .webp()
        .toBuffer({ resolveWithObject: true })
    const large = await resized(1200)
    const small = await resized(400)
    return {
      width: large.info.width,
      height: large.info.height,
      contents: { 1200: large.data, 400: small.data },
    }
  } catch {
    return 'invalid' satisfies ImageProblem
  }
}

export type ConvertedImage = Exclude<Awaited<ReturnType<typeof convertImage>>, ImageProblem>

/** Writes the files, then the row. The files go away when the row cannot be written. */
export async function storeImage(
  image: ConvertedImage,
  insert: (row: { id: string; width: number; height: number }) => Promise<unknown>,
  id: string = randomUUIDv7()
) {
  try {
    for (const size of imageSizes) await drive.use().put(file(id, size), image.contents[size])
    await insert({ id, width: image.width, height: image.height })
  } catch (error) {
    for (const key of imageFiles(id)) await drive.use().delete(key)
    throw error
  }
  return id
}

/**
 * Deletes the images nothing has referenced for 24 hours, then the files left without a row, which
 * finishes an interrupted run. A single transaction reads the references and deletes the rows, so
 * an attachment comes either before, and keeps the image, or after, and is refused.
 */
export async function deleteUnusedImages() {
  const limit = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const deleted = await db.transaction(async (trx) => {
    const held = (query: DatabaseQueryBuilderContract) =>
      query
        .whereIn('id', trx.from('wishes').whereNotNull('image_id').select('image_id'))
        .orWhereIn('id', trx.from('wish_variants').whereNotNull('image_id').select('image_id'))
        .orWhereIn('id', SecrecyService.heldImages(trx))
    // The write comes first: it takes the lock before anything is read.
    await trx.from('images').where(held).update({ unreferenced_at: null })
    await trx
      .from('images')
      .whereNotNull('attached_at')
      .whereNull('unreferenced_at')
      .whereNot(held)
      .update({ unreferenced_at: new Date().toISOString() })
    // Dates written by SQLite and by the application do not have the same shape.
    const unused = () =>
      trx
        .from('images')
        .whereNot(held)
        .whereRaw('datetime(coalesce(unreferenced_at, created_at)) <= datetime(?)', [
          limit.toISOString(),
        ])
    const rows: Array<{ id: string }> = await unused().select('id')
    await unused().delete()
    return rows
  })
  for (const { id } of deleted) for (const key of imageFiles(id)) await drive.use().delete(key)
  await deleteOrphanFiles(limit)
}

/** A recent file may be waiting for its row: `storeImage` writes it first. */
async function deleteOrphanFiles(limit: Date) {
  const files: string[] = []
  let paginationToken: string | undefined
  do {
    const page = await drive.use().listAll('images', { recursive: true, paginationToken })
    for (const object of page.objects) if (object.isFile) files.push(object.key)
    paginationToken = page.paginationToken
  } while (paginationToken)
  // Read after the files, so that a file listed with its row is never taken for an orphan.
  const rows = await db.from('images').select('id')
  const known = new Set(rows.flatMap(({ id }) => imageFiles(id)))
  for (const key of files) {
    if (known.has(key)) continue
    const { lastModified } = await drive.use().getMetaData(key)
    if (lastModified <= limit) await drive.use().delete(key)
  }
}

/**
 * The right to see an image comes from what references it for this reader: a Wish or a Variant of a
 * List they see, their own upload that was never attached, or a Secret they may know. The neutral view
 * leaves the Secrets out.
 */
export async function mayReadImage(
  client: QueryClientContract,
  me: string,
  id: string,
  { secrets }: { secrets: boolean }
) {
  const wishes = () => visibleWishes(client, me).whereColumn('wishes.image_id', 'images.id')
  const variants = () =>
    visibleWishes(client, me)
      .join('wish_variants', 'wish_variants.wish_id', 'wishes.id')
      .whereColumn('wish_variants.image_id', 'images.id')
  const image = await client
    .from('images')
    .where('images.id', id)
    .where((query) =>
      query
        .whereExists(wishes())
        .orWhereExists(variants())
        .orWhere((mine) => mine.where('uploaded_by_id', me).whereNull('attached_at'))
    )
    .select('images.id')
    .first()
  return Boolean(image) || (secrets && SecrecyService.showsImage(client, personViewer(me), id))
}

/** Whether a current Wish of this List, or one of its Variants, shows this image. */
export async function isWishImage(client: QueryClientContract, listId: string, id: string) {
  const wish = await client
    .from('wishes')
    .where('wishes.list_id', listId)
    .where((query) =>
      query
        .where('wishes.image_id', id)
        .orWhereIn(
          'wishes.id',
          client.from('wish_variants').where('image_id', id).select('wish_id')
        )
    )
    .select('wishes.id')
    .first()
  return Boolean(wish)
}

/** The file of an image this reader may read: see `mayReadImage`. Never called in a transaction. */
export async function readImage(id: string, size: string) {
  const known = imageSizes.find((value) => String(value) === size)
  if (!known) return null
  try {
    return Buffer.from(await drive.use().getBytes(file(id, known)))
  } catch (error) {
    logger.error(errorCodes(error), 'Unable to read an image file')
    return null
  }
}
