import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import { imageUrl } from '#services/images'
import type { Person } from '#services/lists'
import { inView } from '#services/neutral_view'
import { variantsOf, visibleWishes, type Variant, type Wish } from '#services/wishes'

export type WishCard = Awaited<ReturnType<typeof wishCards>>[number]
export type WishEdit = ReturnType<typeof wishEdit>

export function euros(cents: number) {
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(cents / 100)
}

export function shownPrice({ i18n }: HttpContext, cents: number | null) {
  return cents === null ? null : i18n.t('wishes.price', { price: euros(cents) })
}

/** The prices of the Variants replace the price of the Wish. */
export function priceRange(ctx: HttpContext, wish: Wish, variants: Variant[]) {
  const prices = variants.flatMap(({ price_cents: cents }) => cents ?? [])
  if (!prices.length) return shownPrice(ctx, wish.price_cents)
  const [min, max] = [Math.min(...prices), Math.max(...prices)]
  if (min === max) return shownPrice(ctx, min)
  return ctx.i18n.t('wishes.price_range', { min: euros(min), max: euros(max) })
}

export function shownLink(url: string | null) {
  return url === null ? null : { url, domain: new URL(url).hostname.replace(/^www\./, '') }
}

/** What the fields shared by a Wish, a Variant and a Surprise start from. */
export function fieldValues(row: Pick<Wish, 'price_cents' | 'url' | 'image_id'>) {
  return {
    price: row.price_cents === null ? '' : euros(row.price_cents).replaceAll(/\s/g, ''),
    url: row.url ?? '',
    image: row.image_id ? { id: row.image_id, url: imageUrl(row.image_id, 400) } : null,
  }
}

/** What the form of a Wish starts from. */
export function wishEdit({ i18n }: HttpContext, wish: Wish, variants: Variant[]) {
  const url = router.urlBuilder
  return {
    url: url.urlFor('wishes.update', { id: wish.id }),
    favoriteUrl: url.urlFor('wishes.favorite', { id: wish.id }),
    receivedUrl: url.urlFor('wishes.received', { id: wish.id }),
    removalTitle: i18n.t('wishes.remove_title', { title: wish.title }),
    actionsLabel: i18n.t('wishes.actions', { title: wish.title }),
    values: {
      title: wish.title,
      note: wish.note ?? '',
      isFavorite: Boolean(wish.is_favorite),
      ...fieldValues(wish),
      variants: variants.map((variant) => ({
        id: variant.id,
        name: variant.name,
        isPreferred: Boolean(variant.is_preferred),
        ...fieldValues(variant),
      })),
    },
  }
}

export async function wishCards(
  ctx: HttpContext,
  client: QueryClientContract,
  listId: string,
  editable: boolean
) {
  const wishes = await visibleWishes(client, ctx.auth.user!.personId)
    .where('wishes.list_id', listId)
    .orderBy(['wishes.position', 'wishes.id'])
  const variants = await variantsOf(
    client,
    wishes.map(({ id }) => id)
  )
  return wishes.map((wish) => {
    const own = variants.filter(({ wish_id: id }) => id === wish.id)
    return {
      id: wish.id,
      href: inView(ctx, router.urlBuilder.urlFor('wishes.show', { id: wish.id })),
      title: wish.title,
      price: priceRange(ctx, wish, own),
      favorite: Boolean(wish.is_favorite),
      received: wish.received_at !== null,
      image: wish.image_id && imageUrl(wish.image_id, 400),
      edit: editable ? wishEdit(ctx, wish, own) : null,
    }
  })
}

/** Someone who manages a Person with an Account must know that this Person reads the Wish. */
export async function wishWarning(ctx: HttpContext, client: QueryClientContract, person: Person) {
  if (person.id === ctx.auth.user!.personId) return null
  const account = await client.from('accounts').where('person_id', person.id).select('id').first()
  return account ? ctx.i18n.t('wishes.warning', { name: person.name }) : null
}

const labels = [
  'add',
  'add_short',
  'edit',
  'save',
  'title',
  'price_field',
  'link',
  'link_placeholder',
  'note',
  'favorite',
  'favorite_add',
  'favorite_remove',
  'received',
  'received_add',
  'received_remove',
  'photo_add',
  'photo_change',
  'photo_remove',
  'photo_busy',
  'photo_failure',
  'fill',
  'fill_busy',
  'fill_price',
  'fill_image',
  'fill_added_one',
  'fill_added_image',
  'fill_added_many',
  'fill_missing_one',
  'fill_missing_image',
  'fill_missing_many',
  'fill_nothing',
  'fill_from_link',
  'fill_unreadable',
  'variants',
  'variants_help',
  'variant',
  'variant_name',
  'variant_preferred',
  'variant_add',
  'variant_remove',
  'choice',
  'visit',
  'new_tab',
  'remove',
  'remove_help',
  'order',
  'order_help',
  'move_up',
  'move_down',
  'order_position',
] as const

export function wishLabels({ i18n }: HttpContext) {
  return Object.fromEntries(
    // The browser says which fields.
    labels.map((label) => [label, i18n.t(`wishes.${label}`, { fields: '{fields}' })])
  ) as Record<(typeof labels)[number], string>
}
