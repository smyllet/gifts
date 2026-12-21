import type { HttpContext } from '@adonisjs/core/http'
import { changeList } from '#services/list_change'
import { orderWishes } from '#services/wishes'
import { orderValidator } from '#validators/wish'

export default class ListOrdersController {
  async update(ctx: HttpContext) {
    const { i18n, request, response } = ctx
    const { wishIds } = await orderValidator.validate(request.body(), {
      messagesProvider: i18n.createMessagesProvider('wish_validation'),
    })
    return changeList(ctx, async (trx, list) =>
      (await orderWishes(trx, list.id, wishIds))
        ? { message: i18n.t('wishes.ordered') }
        : response.conflict({ message: i18n.t('wishes.reload') })
    )
  }
}
