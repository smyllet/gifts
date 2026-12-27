import type { HttpContext } from '@adonisjs/core/http'
import { accountTransaction } from '#services/account_session'
import { LinkReader, LinkRefusal } from '#services/link_reader'
import { notFound } from '#services/list_change'
import { inNeutralView } from '#services/neutral_view'
import { checkSubscription, removeSubscription, saveSubscription, vapidKeys } from '#services/push'
import { pushSubscriptionValidator } from '#validators/push_subscription'

export default class PushSubscriptionsController {
  async store(ctx: HttpContext) {
    const { auth, containerResolver, i18n, request, response, session } = ctx
    if (!vapidKeys()) return notFound(ctx)
    const [invalid, subscription] = await pushSubscriptionValidator.tryValidate(request.body())
    // One answer, whatever is wrong: a precise one would describe the network of the server.
    const refused = () =>
      response.unprocessableEntity({ message: i18n.t('notifications.push_refused') })
    if (invalid) return refused()
    try {
      // Before the transaction: it goes through the network.
      await checkSubscription(await containerResolver.make(LinkReader), subscription)
    } catch (error) {
      const reason = error instanceof LinkRefusal ? error.reason : undefined
      ctx.logger.warn({ reason }, 'Unable to keep a push subscription')
      return refused()
    }
    return accountTransaction(ctx, async (trx) => {
      if (await inNeutralView(ctx, trx))
        return response.conflict({ message: i18n.t('neutral.refused') })
      const owner = { accountId: auth.user!.id, sessionId: session.sessionId }
      await saveSubscription(trx, owner, subscription)
      return { message: i18n.t('notifications.push_on') }
    })
  }

  destroy(ctx: HttpContext) {
    const { i18n, response, session } = ctx
    return accountTransaction(ctx, async (trx) => {
      if (await inNeutralView(ctx, trx))
        return response.conflict({ message: i18n.t('neutral.refused') })
      await removeSubscription(trx, session.sessionId)
      return { message: i18n.t('notifications.push_off') }
    })
  }
}
