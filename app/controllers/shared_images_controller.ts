import { Exception } from '@adonisjs/core/exceptions'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { imageUrl, isImageSize, isWishImage, readImage } from '#services/images'
import { visibleLists } from '#services/lists'
import { sharedList } from '#services/share_links'

export default class SharedImagesController {
  /** The pictures of the Wishes as they are now. None depends on a Secret, nor on an answer. */
  async show(ctx: HttpContext) {
    const { auth, params, response } = ctx
    const size = Number(params.size)
    const shown =
      String(size) === params.size &&
      isImageSize(size) &&
      (await db.transaction(async (trx) => {
        const list = await sharedList(trx, params.token)
        if (!list || !(await isWishImage(trx, list.id, params.id))) return null
        const me = auth.user?.personId
        const own = me && (await visibleLists(trx, me).where('lists.id', list.id).first())
        return { path: own ? imageUrl(params.id, size) : null }
      }))
    if (shown && shown.path) return response.redirect().withQs(false).toPath(shown.path)
    const content = shown && (await readImage(params.id, params.size))
    // Hidden, missing, malformed, unknown or behind a dead link: one answer.
    if (!content) throw new Exception('Image not found', { status: 404, code: 'E_IMAGE_NOT_FOUND' })
    return response.type('image/webp').send(content)
  }
}
