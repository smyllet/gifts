import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import { errors } from '@adonisjs/lucid'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { SecrecyService, type ReadSurprise } from '#secrecy/secrecy_service'
import { personViewer, type Viewer } from '#secrecy/viewer'
import { accountTransaction } from '#services/account_session'
import { formRefusals, notFound } from '#services/list_change'
import { inNeutralView, isNeutral, readPage } from '#services/neutral_view'
import { pageShell } from '#services/page_shell'
import { createOnce } from '#services/sent_forms'
import { surprisePage } from '#services/surprise_presenter'
import { createSurpriseValidator, priceCents, updateSurpriseValidator } from '#validators/wish'

export default class SurprisesController {
  async show(ctx: HttpContext) {
    const viewer = personViewer(ctx.auth.user!.personId)
    const page = await readPage(ctx, async (trx) => {
      // The whole page is a Secret: a neutral browser, read next to the Recipient, finds nothing.
      if (isNeutral(ctx) || (await inNeutralView(ctx, trx))) return null
      const found = await SecrecyService.surprise(trx, viewer, ctx.params.id)
      return found && surprisePage(ctx, trx, found)
    })
    if (!page) throw new errors.E_ROW_NOT_FOUND()
    return ctx.inertia.render('surprises/show', { ...pageShell(ctx), ...page })
  }

  store(ctx: HttpContext) {
    const { auth, i18n, params, request, response } = ctx
    return formRefusals(ctx, () =>
      accountTransaction(ctx, async (trx, { person_id: me }) => {
        const viewer = personViewer(me)
        // The Recipient, or their Manager in their name, leaves here, whatever they sent.
        const list = await SecrecyService.openList(trx, viewer, params.id, request.body().authorId)
        if (!list) return notFound(ctx)
        if (await inNeutralView(ctx, trx))
          return response.conflict({ message: i18n.t('neutral.refused') })
        if (list.archived_at) return response.conflict({ message: i18n.t('lists.archived_help') })
        const {
          authorId = me,
          giving,
          sendId,
          ...typed
        } = await createSurpriseValidator.validate(request.body(), this.messages(ctx))
        if (!(await SecrecyService.mayPropose(trx, viewer, list, authorId))) {
          const message = i18n.t('surprises.choose_author')
          return response.unprocessableEntity({ errors: [{ field: 'authorId', message }] })
        }
        await createOnce(trx, auth.user!.id, sendId, () =>
          SecrecyService.addSurprise(trx, viewer, list, {
            ...this.input(typed),
            authorId,
            giving: giving ?? false,
          })
        )
        return response.created({ message: i18n.t('surprises.added') })
      })
    )
  }

  update(ctx: HttpContext) {
    return formRefusals(ctx, () =>
      this.change(ctx, 'update', async (trx, surprise, viewer) => {
        const typed = await updateSurpriseValidator.validate(ctx.request.body(), this.messages(ctx))
        await SecrecyService.changeSurprise(trx, viewer, surprise, this.input(typed))
        return { message: ctx.i18n.t('surprises.saved') }
      })
    )
  }

  destroy(ctx: HttpContext) {
    return this.change(ctx, 'destroy', async (trx, surprise, viewer) => {
      await SecrecyService.removeSurprise(trx, viewer, surprise)
      return {
        href: router.urlBuilder.urlFor('lists.show', { id: surprise.list_id }),
        message: ctx.i18n.t('surprises.removed'),
      }
    })
  }

  /**
   * A neutral browser gets one refusal, the identifier unread: a 404 beside it would tell which
   * Surprises exist. Else 404 for the Recipient as for an unknown one, before rights, state and form.
   */
  private change<T>(
    ctx: HttpContext,
    action: 'update' | 'destroy',
    run: (trx: TransactionClientContract, surprise: ReadSurprise, viewer: Viewer) => Promise<T>
  ) {
    const { i18n, params, response } = ctx
    return accountTransaction(ctx, async (trx, { person_id: me, is_admin: isAdmin }) => {
      if (await inNeutralView(ctx, trx))
        return response.conflict({ message: i18n.t('neutral.refused') })
      const viewer = personViewer(me)
      const found = await SecrecyService.surprise(trx, viewer, params.id)
      if (!found) return notFound(ctx)
      if (!found.surprise.acted && !(action === 'destroy' && isAdmin))
        return response.forbidden({ message: i18n.t(`surprises.forbidden_${action}`) })
      if (found.list.archived_at)
        return response.conflict({ message: i18n.t('lists.archived_help') })
      return run(trx, found.surprise, viewer)
    })
  }

  private input({ title, note, url, price, imageId }: SurpriseForm) {
    return {
      title,
      note: note || null,
      url: url ?? null,
      priceCents: price ? priceCents(price) : null,
      imageId: imageId ?? null,
    }
  }

  private messages({ i18n }: HttpContext) {
    return { messagesProvider: i18n.createMessagesProvider('wish_validation') }
  }
}

type SurpriseForm = {
  title: string
  note?: string | null
  url?: string | null
  price?: string | null
  imageId?: string | null
}
