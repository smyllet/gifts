import { Exception } from '@adonisjs/core/exceptions'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { accountTransaction } from '#services/account_session'
import { convertImage, imageUrl, readImage, readUpload, storeImage } from '#services/images'
import { inNeutralView } from '#services/neutral_view'

export default class ImagesController {
  async store(ctx: HttpContext) {
    const upload = await readUpload(ctx)
    const image = typeof upload === 'string' ? upload : await convertImage(upload)
    if (typeof image === 'string')
      return ctx.response.unprocessableEntity({ message: ctx.i18n.t(`wishes.photo_${image}`) })
    const id = await storeImage(image, (row) =>
      accountTransaction(ctx, (trx, { person_id: me }) =>
        trx.table('images').insert({ ...row, uploaded_by_id: me })
      )
    )
    return ctx.response.created({
      id,
      url: imageUrl(id, 400),
      width: image.width,
      height: image.height,
    })
  }

  async show(ctx: HttpContext) {
    const { auth, params, response } = ctx
    const client = db.connection()
    const content = await readImage(client, auth.user!.personId, params.id, params.size, {
      secrets: !(await inNeutralView(ctx, client)),
    })
    // Hidden, missing, malformed or unknown: one answer.
    if (!content) throw new Exception('Image not found', { status: 404, code: 'E_IMAGE_NOT_FOUND' })
    return response.type('image/webp').send(content)
  }
}
