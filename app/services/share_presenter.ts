import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { SecrecyService } from '#secrecy/secrecy_service'
import type { Viewer } from '#secrecy/viewer'
import type { ImageSize } from '#services/images'
import { instanceBrand } from '#services/instance_brand'
import { occasion, ofPerson } from '#services/list_presenter'
import type { Person } from '#services/lists'
import { answerMargin } from '#services/share_answers'
import type { SharedList } from '#services/share_links'
import { priceRange, shownLink, shownPrice } from '#services/wish_presenter'
import { variantsOf, type Wish } from '#services/wishes'

type Reader = {
  viewer: Extract<Viewer, { kind: 'guest' }>
  /** Whether « C'est toi ? » is still to be answered. */
  asked: boolean
  /** What the guard of the `<head>` checks before it leaves the page on screen. */
  entry: string | null
  /** When what it opened is over, for the server. */
  until: number | null
  neutral: { active: boolean } | null
}

/**
 * The page of a sharing link. It names nobody but the Recipient, and tells of no Group, no other
 * List and no Surprise. Whatever speaks of Reservations only comes along with the Secrets.
 */
export async function sharedPage(
  ctx: HttpContext,
  trx: TransactionClientContract,
  list: SharedList,
  { viewer, asked, entry, until, neutral }: Reader
) {
  const text = (key: string, values = {}) => ctx.i18n.t(`share.${key}`, values)
  const { token } = ctx.params
  const url = router.urlBuilder
  const person = await trx
    .query<Person>()
    .from('people')
    .where('id', list.person_id)
    .select('name', 'color', 'shape')
    .firstOrFail()
  const wishes = await trx
    .query<Wish>()
    .from('wishes')
    .where('list_id', list.id)
    .orderBy(['position', 'id'])
    .select('id', 'title', 'note', 'url', 'price_cents', 'image_id', 'is_favorite', 'received_at')
  const variants = await variantsOf(
    trx,
    wishes.map(({ id }) => id)
  )
  const taken = await SecrecyService.takenWishes(trx, viewer, list.id)
  const image = (id: string | null, size: ImageSize) =>
    id && url.urlFor('shared_images.show', { token, id, size })
  return {
    ...instanceBrand(),
    person: { name: person.name, color: person.color, shape: person.shape },
    name: list.name,
    pageTitle: `${list.name} ${ofPerson(person.name)}`,
    owner: ctx.i18n.t('lists.owner', { person: ofPerson(person.name) }),
    ...occasion(ctx, list.occasion_on),
    wishes: wishes.map((wish) => {
      const own = variants.filter(({ wish_id: id }) => id === wish.id)
      return {
        id: wish.id,
        title: wish.title,
        price: priceRange(ctx, wish, own),
        favorite: Boolean(wish.is_favorite),
        received: wish.received_at !== null,
        image: image(wish.image_id, 400),
        largeImage: image(wish.image_id, 1200),
        note: wish.note,
        link: shownLink(wish.url),
        variants: own.map((variant) => ({
          name: variant.name,
          preferred: Boolean(variant.is_preferred),
          price: shownPrice(ctx, variant.price_cents),
          link: shownLink(variant.url),
          image: image(variant.image_id, 400),
        })),
      }
    }),
    question: asked
      ? {
          text: text('question', { name: person.name }),
          yes: text('yes'),
          no: text('no'),
          close: text('close'),
        }
      : null,
    answerUrl: url.urlFor('shared_lists.answer', { token }),
    secrets: taken && { taken },
    notice: taken && {
      taken: text('taken'),
      help: text('taken_help'),
      hide: entry ? text('hide') : null,
    },
    revealed: entry,
    /** Counted from the request: an answer that travels for long has less time left. */
    revealedFor: until && until - answerMargin - Date.now(),
    neutral,
    labels: {
      wishes: ctx.i18n.t('lists.wishes'),
      empty: ctx.i18n.t('lists.no_wishes'),
      close: ctx.i18n.t('lists.close'),
      failure: ctx.i18n.t('lists.failure'),
    },
    wishLabels: {
      favorite: ctx.i18n.t('wishes.favorite'),
      received: ctx.i18n.t('wishes.received'),
      choice: ctx.i18n.t('wishes.choice'),
      preferred: ctx.i18n.t('wishes.variant_preferred'),
      visit: ctx.i18n.t('wishes.visit'),
      new_tab: ctx.i18n.t('wishes.new_tab'),
    },
  }
}
