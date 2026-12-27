import { Exception } from '@adonisjs/core/exceptions'
import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import db from '@adonisjs/lucid/services/db'
import { visibleLists } from '#services/lists'
import {
  answerMargin,
  givenAnswer,
  keepAnswer,
  sendAnswer,
  takeBack,
} from '#services/share_answers'
import { sharedList } from '#services/share_links'
import { sharedPage } from '#services/share_presenter'
import { inNeutralView, inView, isNeutral } from '#services/neutral_view'

const missing = () => new Exception('Link not found', { status: 404, code: 'E_LINK_NOT_FOUND' })

export default class SharedListsController {
  /** The link, the answer, the right and the Secret are read in one state of the database. */
  async show(ctx: HttpContext) {
    const me = ctx.auth.user?.personId
    // No page of a link stays in the history of the tab, whoever reads it.
    ctx.inertia.clearHistory()
    const shown = await db.transaction(async (trx) => {
      // An Account writes: the SQLite write lock comes before a read can establish a stale snapshot.
      if (me !== undefined) await trx.rawQuery('UPDATE sessions SET id = id WHERE 0')
      const list = await sharedList(trx, ctx.params.token)
      if (!list) return null
      if (me === undefined) {
        const answer = await givenAnswer(ctx, trx, list, answerMargin)
        const confirmedNotRecipient = Boolean(answer?.revealed_entry)
        const entry = answer?.revealed_entry ?? null
        const page = await sharedPage(ctx, trx, list, {
          viewer: { kind: 'guest', confirmedNotRecipient },
          asked: !answer,
          entry,
          until: entry && answer ? answer.expires_at : null,
          neutral: null,
        })
        return { page, list, answer }
      }
      // Whoever signs in on this browser takes back what a Guest was shown there.
      await takeBack(ctx, trx, list)
      const own = await visibleLists(trx, me).where('lists.id', list.id).first()
      if (own) return { path: router.urlBuilder.urlFor('lists.show', { id: list.id }) }
      // Known, and not the Recipient: the question has its answer. The neutral view still hides.
      const active = isNeutral(ctx) || (await inNeutralView(ctx, trx))
      const page = await sharedPage(ctx, trx, list, {
        viewer: { kind: 'guest', confirmedNotRecipient: !active },
        asked: false,
        entry: null,
        until: null,
        neutral: { active },
      })
      return { page }
    })
    // Nothing goes with it: a cookie taken away would tell a link that died from one that never was.
    if (!shown) throw missing()
    if (shown.path) return ctx.response.redirect().withQs(false).toPath(inView(ctx, shown.path))
    if (shown.list) sendAnswer(ctx, shown.list, shown.answer)
    return ctx.inertia.render('shared/show', shown.page!)
  }

  /** Always the same empty answer: the page says what became of it. */
  async answer(ctx: HttpContext) {
    const known = await db.transaction(async (trx) => {
      // The SQLite write lock comes before a read can establish a stale snapshot.
      await trx.rawQuery('UPDATE sessions SET id = id WHERE 0')
      const list = await sharedList(trx, ctx.params.token)
      if (list && !ctx.auth.user) await keepAnswer(ctx, trx, list, ctx.request.input('answer'))
      return Boolean(list)
    })
    if (!known) throw missing()
    return ctx.response.noContent()
  }
}
