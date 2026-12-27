import { Exception } from '@adonisjs/core/exceptions'
import type { HttpContext } from '@adonisjs/core/http'
import { accountTransaction } from '#services/account_session'
import { storeImage, type ConvertedImage } from '#services/images'
import { previewLink } from '#services/link_preview'
import { LinkReader, LinkRefusal } from '#services/link_reader'
import { inNeutralView } from '#services/neutral_view'
import { fieldValues } from '#services/wish_presenter'
import { readLink } from '#validators/wish'

/** The browser entered the neutral view during the visit: nothing of it is kept. */
class NeutralViewEntered extends Error {}

export default class LinkPreviewsController {
  async store(ctx: HttpContext) {
    try {
      const { title, cents, image } = await this.#read(ctx)
      const imageId = image && (await this.#keep(ctx, image))
      const fields = fieldValues({ price_cents: cents, url: null, image_id: imageId })
      return { title, price: fields.price, image: fields.image }
    } catch (error) {
      if (error instanceof NeutralViewEntered)
        return ctx.response.conflict({ message: ctx.i18n.t('neutral.refused') })
      // The session closed during the visit.
      if (error instanceof Exception && error.status === 401) throw error
      // Neither the link nor the Account: who runs the instance may be the one to surprise. The
      // message of an error can name the site, or a file of the server.
      const reason = error instanceof LinkRefusal ? error.reason : undefined
      const { code, name, cause } = error as { code?: unknown; name?: unknown; cause?: unknown }
      const origin = cause instanceof Error && 'code' in cause ? cause.code : undefined
      ctx.logger.warn({ reason, code, name, cause: origin }, 'Unable to read a link')
      // One answer, whatever failed: a precise one would describe the network of the server.
      return ctx.response.unprocessableEntity({ message: ctx.i18n.t('wishes.fill_unreadable') })
    }
  }

  async #read({ auth, request, response, containerResolver }: HttpContext) {
    const typed: unknown = request.input('url')
    const link = typeof typed === 'string' ? readLink(typed) : { issue: 'link' }
    if ('issue' in link) throw new LinkRefusal('link')
    // Nobody waits for the answer any more: the place goes to another reading.
    const abandoned = new AbortController()
    response.response.once('close', () => abandoned.abort())
    return previewLink(await containerResolver.make(LinkReader), link.url, {
      accountId: auth.user!.id,
      abandoned: abandoned.signal,
    })
  }

  #keep(ctx: HttpContext, image: ConvertedImage) {
    return storeImage(image, (row) =>
      accountTransaction(ctx, async (trx, { person_id: me }) => {
        if (await inNeutralView(ctx, trx)) throw new NeutralViewEntered()
        await trx.table('images').insert({ ...row, uploaded_by_id: me })
      })
    )
  }
}
