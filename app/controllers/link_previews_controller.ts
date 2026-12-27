import type { HttpContext } from '@adonisjs/core/http'
import { accountTransaction } from '#services/account_session'
import { storeImage } from '#services/images'
import { previewLink } from '#services/link_preview'
import { LinkReader, LinkRefusal } from '#services/link_reader'
import { fieldValues } from '#services/wish_presenter'
import { readLink } from '#validators/wish'

export default class LinkPreviewsController {
  async store(ctx: HttpContext) {
    const found = await this.#read(ctx)
    // One answer, whatever failed: a precise one would describe the network of the server.
    if (!found)
      return ctx.response.unprocessableEntity({ message: ctx.i18n.t('wishes.fill_unreadable') })
    const { title, cents, image } = found
    const imageId =
      image &&
      (await storeImage(image, (row) =>
        accountTransaction(ctx, (trx, { person_id: me }) =>
          trx.table('images').insert({ ...row, uploaded_by_id: me })
        )
      ))
    const fields = fieldValues({ price_cents: cents, url: null, image_id: imageId })
    return { title, price: fields.price, image: fields.image }
  }

  async #read({ request, logger, containerResolver }: HttpContext) {
    const typed: unknown = request.input('url')
    const link = typeof typed === 'string' ? readLink(typed) : { issue: 'link' }
    try {
      if ('issue' in link) throw new LinkRefusal('link')
      return await previewLink(await containerResolver.make(LinkReader), link.url)
    } catch (error) {
      // Neither the link nor the Account: who runs the instance may be the one to surprise. The
      // reason a certificate is refused names the site.
      const reason = error instanceof LinkRefusal ? error.reason : undefined
      const { code, name } = error as { code?: unknown; name?: unknown }
      logger.warn({ reason, code, name }, 'Unable to read a link')
      return null
    }
  }
}
