import { Exception } from '@adonisjs/core/exceptions'
import { randomUUIDv7 } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import logger from '@adonisjs/core/services/logger'
import router from '@adonisjs/core/services/router'
import drive from '@adonisjs/drive/services/main'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import sharp from 'sharp'
import { SecrecyService } from '#secrecy/secrecy_service'
import { personViewer } from '#secrecy/viewer'
import { visibleWishes } from '#services/wishes'

export const imageSizes = [1200, 400] as const
export type ImageSize = (typeof imageSizes)[number]
export type ImageProblem = 'invalid' | 'too_heavy' | 'too_large'

const maxBytes = 15 * 1024 * 1024
const maxPixels = 50_000_000

const file = (id: string, size: ImageSize) => `images/${id}-${size}.webp`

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
    for (const size of imageSizes) await drive.use().delete(file(id, size))
    throw error
  }
  return id
}

/**
 * The right to see an image comes from what references it for this reader: a Wish or a Variant of a
 * List they see, their own upload that was never attached, or a Secret they may know. The neutral view
 * leaves the Secrets out.
 */
export async function readImage(
  client: QueryClientContract,
  me: string,
  id: string,
  size: string,
  { secrets }: { secrets: boolean }
) {
  const known = imageSizes.find((value) => String(value) === size)
  if (!known) return null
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
  if (!image) {
    const shown = secrets && (await SecrecyService.showsImage(client, personViewer(me), id))
    if (!shown) return null
  }
  try {
    return Buffer.from(await drive.use().getBytes(file(id, known)))
  } catch (error) {
    logger.error({ err: error }, 'Unable to read an image file')
    return null
  }
}
