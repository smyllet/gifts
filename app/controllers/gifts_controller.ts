import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import { errors } from '@adonisjs/lucid'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import { SecrecyService } from '#secrecy/secrecy_service'
import { personViewer } from '#secrecy/viewer'
import { accountTransaction } from '#services/account_session'
import { giftPage, giftsPage } from '#services/kept_gift_presenter'
import { notFound } from '#services/list_change'
import { listLabels } from '#services/list_presenter'
import { byName, peopleActedFor } from '#services/lists'
import { inNeutralView, isNeutral, neutralGifts, readPage, toNeutral } from '#services/neutral_view'
import { pageShell } from '#services/page_shell'

/** Everything here is a Secret: a browser in the neutral view only ever gets the way out of it. */
export default class GiftsController {
  async index(ctx: HttpContext) {
    const { auth, inertia, i18n, request } = ctx
    const path = router.urlBuilder.urlFor('gifts.index')
    const page = await readPage(ctx, async (trx) => {
      if (isNeutral(ctx))
        return {
          title: i18n.t('gifts.title'),
          neutral: await neutralGifts(ctx, trx, path),
          labels: listLabels(ctx),
        }
      if (await inNeutralView(ctx, trx)) return toNeutral(ctx, path)
      const me = auth.user!.personId
      const people = await this.people(trx, me)
      const { person = me, tab } = request.qs()
      const giver = people.find(({ id }) => id === person)
      const gifts = giver && (await SecrecyService.gifts(trx, personViewer(me), giver.id))
      if (!giver || !gifts) throw new errors.E_ROW_NOT_FOUND()
      return giftsPage(ctx, trx, gifts, people, { giver, past: tab === 'past' })
    })
    return page && inertia.render('gifts/index', { ...pageShell(ctx), ...page })
  }

  async show(ctx: HttpContext) {
    const page = await readPage(ctx, async (trx) => {
      if (isNeutral(ctx) || (await inNeutralView(ctx, trx)))
        return toNeutral(ctx, router.urlBuilder.urlFor('gifts.index'))
      const me = ctx.auth.user!.personId
      const found = await SecrecyService.gift(trx, personViewer(me), ctx.params.reservationId)
      const people = await this.people(trx, me)
      const giver = people.find(({ id }) => id === found?.giverId)
      if (!found || !giver) throw new errors.E_ROW_NOT_FOUND()
      return giftPage(ctx, trx, found.gift, giver)
    })
    return page && ctx.inertia.render('gifts/show', { ...pageShell(ctx), ...page })
  }

  acknowledge(ctx: HttpContext) {
    const { i18n, params, request, response } = ctx
    return accountTransaction(ctx, async (trx, { person_id: me }) => {
      // Before any reading, so that no identifier answers differently next to the Recipient.
      if (await inNeutralView(ctx, trx))
        return response.conflict({ message: i18n.t('neutral.refused') })
      const { seen, keepVariant } = request.body()
      const refusal = await SecrecyService.acknowledge(
        trx,
        personViewer(me),
        params.reservationId,
        { seen, keepVariant: keepVariant === true }
      )
      if (refusal === 'missing') return notFound(ctx)
      if (refusal) return response.conflict({ message: i18n.t('gifts.stale') })
      return { message: i18n.t('gifts.acknowledged') }
    })
  }

  /** The Account first, then those it manages directly, whether they give something or not. */
  private async people(client: QueryClientContract, me: string) {
    const people = await peopleActedFor(client, me).select('id', 'name', 'color', 'shape')
    return people.sort((a, b) => Number(b.id === me) - Number(a.id === me) || byName(a, b))
  }
}
