import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { SecrecyService } from '#secrecy/secrecy_service'
import { imageUrl } from '#services/images'
import { actedFor, changeList, changeListOfWish, formRefusals } from '#services/list_change'
import { listLabels, ofPerson } from '#services/list_presenter'
import { visibleLists, type Person } from '#services/lists'
import { inView, neutralView, readPage, strays, toNeutral } from '#services/neutral_view'
import { pageShell } from '#services/page_shell'
import { giftContext, giftSecrets } from '#services/reservation_presenter'
import { createOnce } from '#services/sent_forms'
import {
  priceRange,
  shownLink,
  shownPrice,
  wishEdit,
  wishLabels,
  wishWarning,
} from '#services/wish_presenter'
import { addWish, changeWish, variantsOf, visibleWishes, type WishInput } from '#services/wishes'
import {
  createWishValidator,
  favoriteValidator,
  priceCents,
  receivedValidator,
  updateWishValidator,
} from '#validators/wish'

type Typed<T> = Omit<T, 'priceCents' | 'variants'> & { price: string | null }

export default class WishesController {
  async show(ctx: HttpContext) {
    const page = await readPage(ctx, (trx) => this.page(ctx, trx))
    return page && ctx.inertia.render('wishes/show', { ...pageShell(ctx), ...page })
  }

  /** Nothing but a redirection for a browser in the neutral view that asks for the ordinary page. */
  private async page(ctx: HttpContext, trx: TransactionClientContract) {
    const { i18n } = ctx
    const me = ctx.auth.user!.personId
    const wish = await visibleWishes(trx, me).where('wishes.id', ctx.params.id).firstOrFail()
    const list = await visibleLists(trx, me).where('lists.id', wish.list_id).firstOrFail()
    const person = await trx
      .query<Person>()
      .from('people')
      .where('id', list.person_id)
      .select('id', 'name', 'color', 'shape')
      .firstOrFail()
    const path = router.urlBuilder.urlFor('wishes.show', { id: wish.id })
    if (await strays(ctx, trx, person)) return toNeutral(ctx, path)
    const variants = await variantsOf(trx, [wish.id])
    const neutral = await neutralView(ctx, trx, person, path)
    const manages = Boolean(await actedFor(trx, me, person.id))
    const editable = manages && !neutral?.active && !list.archived_at
    const gifts = neutral?.active ? null : await giftContext(ctx, trx, list, person)
    const image = wish.image_id
      ? await trx.from('images').where('id', wish.image_id).select('width', 'height').firstOrFail()
      : null
    return {
      person: { name: person.name, color: person.color, shape: person.shape },
      manages,
      list: {
        href: inView(ctx, router.urlBuilder.urlFor('lists.show', { id: list.id })),
        name:
          person.id === me
            ? list.name
            : i18n.t('wishes.list_of', { list: list.name, person: ofPerson(person.name) }),
      },
      id: wish.id,
      title: wish.title,
      note: wish.note,
      favorite: Boolean(wish.is_favorite),
      received: wish.received_at !== null,
      price: priceRange(ctx, wish, variants),
      link: shownLink(wish.url),
      image: image && {
        url: imageUrl(wish.image_id!, 1200),
        width: image.width as number,
        height: image.height as number,
      },
      variants: variants.map((variant) => ({
        name: variant.name,
        preferred: Boolean(variant.is_preferred),
        price: shownPrice(ctx, variant.price_cents),
        link: shownLink(variant.url),
        image: variant.image_id && imageUrl(variant.image_id, 400),
      })),
      edit: editable ? wishEdit(ctx, wish, variants) : null,
      warning: editable ? await wishWarning(ctx, trx, person) : null,
      neutral,
      secrets: gifts && (await giftSecrets(ctx, trx, list, gifts, wish.id)),
      imagesUrl: router.urlBuilder.urlFor('images.store'),
      previewUrl: router.urlBuilder.urlFor('link_previews.store'),
      labels: listLabels(ctx),
      wishLabels: wishLabels(ctx),
    }
  }

  async store(ctx: HttpContext) {
    const { price, note, url, imageId, isFavorite, variants, title, sendId } =
      await createWishValidator.validate(ctx.request.body(), this.messages(ctx))
    const input = this.input({
      title,
      note: note ?? null,
      url: url ?? null,
      price: price ?? null,
      imageId: imageId ?? null,
      isFavorite: isFavorite ?? false,
      variants: variants ?? [],
    })
    return formRefusals(ctx, () =>
      changeList(ctx, async (trx, list, me) => {
        await createOnce(trx, ctx.auth.user!.id, sendId, async () => {
          await addWish(trx, me, list.id, input)
        })
        return ctx.response.created({ message: ctx.i18n.t('wishes.added') })
      })
    )
  }

  async update(ctx: HttpContext) {
    const typed = await updateWishValidator.validate(ctx.request.body(), this.messages(ctx))
    return formRefusals(ctx, () =>
      changeListOfWish(ctx, async (trx, wish, me) => {
        await SecrecyService.changingWish(trx, me, wish.id, () =>
          changeWish(trx, me, wish, this.input(typed))
        )
        return { message: ctx.i18n.t('wishes.saved') }
      })
    )
  }

  destroy(ctx: HttpContext) {
    return changeListOfWish(ctx, async (trx, wish, me) => {
      await SecrecyService.withdrawWish(trx, wish.id, me)
      await trx.from('wishes').where('id', wish.id).delete()
      return {
        href: router.urlBuilder.urlFor('lists.show', { id: wish.list_id }),
        message: ctx.i18n.t('wishes.removed'),
      }
    })
  }

  async favorite(ctx: HttpContext) {
    const { isFavorite } = await favoriteValidator.validate(ctx.request.body(), this.messages(ctx))
    return changeListOfWish(ctx, async (trx, wish) => {
      await trx
        .from('wishes')
        .where('id', wish.id)
        .update({ is_favorite: isFavorite, updated_at: new Date().toISOString() })
      return { message: ctx.i18n.t(isFavorite ? 'wishes.favored' : 'wishes.unfavored') }
    })
  }

  async received(ctx: HttpContext) {
    const { isReceived } = await receivedValidator.validate(ctx.request.body(), this.messages(ctx))
    return changeListOfWish(ctx, async (trx, wish, me) => {
      await SecrecyService.receiveWish(trx, wish.id, isReceived, me)
      return { message: ctx.i18n.t(isReceived ? 'wishes.noted_received' : 'wishes.not_received') }
    })
  }

  private input(
    typed: Typed<WishInput> & { variants: Array<Typed<WishInput['variants'][number]>> }
  ): WishInput {
    const cents = (price: string | null) => (price === null ? null : priceCents(price))
    return {
      ...typed,
      note: typed.note || null,
      priceCents: cents(typed.price),
      variants: typed.variants.map((variant) => ({ ...variant, priceCents: cents(variant.price) })),
    }
  }

  private messages({ i18n }: HttpContext) {
    return { messagesProvider: i18n.createMessagesProvider('wish_validation') }
  }
}
