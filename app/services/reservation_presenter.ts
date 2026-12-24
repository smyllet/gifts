import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import { SecrecyService, type WishReservation } from '#secrecy/secrecy_service'
import { personViewer } from '#secrecy/viewer'
import { giversFor, type List, type Person } from '#services/lists'
import { shownPrice } from '#services/wish_presenter'
import { variantsOf, visibleWishes, type Variant, type Wish } from '#services/wishes'

export type GiftSecrets = NonNullable<Awaited<ReturnType<typeof giftSecrets>>>
export type GiftState = GiftSecrets['wishes'][string]

const labels = [
  'give',
  'which',
  'who',
  'preferred',
  'unbuy',
  'change_variant',
  'save',
  'release_submit',
] as const

/**
 * Everything a page says about Reservations, under a single `secrets` prop. It is `null` for the
 * Recipient, whether something is reserved or not.
 */
export async function giftSecrets(
  ctx: HttpContext,
  client: QueryClientContract,
  list: List,
  recipient: Person,
  wishId?: string
) {
  const { i18n } = ctx
  const me = ctx.auth.user!.personId
  const reservations = await SecrecyService.forList(client, personViewer(me), list.id)
  if (!reservations) return null
  const wishes = await visibleWishes(client, me)
    .where('wishes.list_id', list.id)
    .if(wishId, (query) => query.where('wishes.id', wishId!))
    .select('wishes.received_at')
  const variants = await variantsOf(
    client,
    wishes.map(({ id }) => id)
  )
  const account = await client
    .from('accounts')
    .where('person_id', recipient.id)
    .select('id')
    .first()
  const givers = await giversFor(client, me, list)
  return {
    notice: i18n.t(`reservations.${account ? 'notice' : 'notice_no_account'}`, {
      name: recipient.name,
    }),
    giveTitle: i18n.t('reservations.give_to', { name: recipient.name }),
    giveHelp: i18n.t('reservations.give_help', { name: recipient.name }),
    givers: givers.map(({ id, name, color, shape }) => ({
      id,
      name: id === me ? i18n.t('reservations.me') : name,
      color,
      shape,
      text: id === me ? i18n.t('reservations.give') : i18n.t('reservations.give_for', { name }),
      help: i18n.t('reservations.give_help_as', { giver: name, name: recipient.name }),
    })),
    labels: Object.fromEntries(
      labels.map((label) => [label, i18n.t(`reservations.${label}`)])
    ) as Record<(typeof labels)[number], string>,
    wishes: Object.fromEntries(
      wishes.map((wish) => {
        const closed = list.archived_at !== null || Reflect.get(wish, 'received_at') !== null
        return [
          wish.id,
          state(
            ctx,
            wish,
            closed,
            reservations.get(wish.id),
            givers,
            variants.filter(({ wish_id: id }) => id === wish.id)
          ),
        ]
      })
    ),
  }
}

function state(
  ctx: HttpContext,
  wish: Wish,
  closed: boolean,
  reservation: WishReservation | undefined,
  givers: Person[],
  variants: Variant[]
) {
  const { i18n, auth } = ctx
  const url = router.urlBuilder
  const me = auth.user!.personId
  const mine = reservation?.giver.id === me
  const bought = reservation?.status === 'bought'
  return {
    title: wish.title,
    actionsLabel: i18n.t('wishes.actions', { title: wish.title }),
    reservation: reservation
      ? {
          bought,
          mine,
          label: mine
            ? i18n.t(`reservations.${bought ? 'mine_bought' : 'mine_reserved'}`)
            : i18n.t(`reservations.${bought ? 'bought_by' : 'reserved_by'}`, {
                name: reservation.giver.name,
              }),
          variant: reservation.variant,
          giver: {
            name: reservation.giver.name,
            color: reservation.giver.color,
            shape: reservation.giver.shape,
          },
        }
      : null,
    give:
      reservation || closed
        ? null
        : {
            url: url.urlFor('wish_reservations.store', { id: wish.id }),
            ...giveTexts(ctx, givers, wish.title),
          },
    change:
      reservation && (reservation.acted || auth.user!.isAdmin)
        ? change(ctx, wish, reservation, givers)
        : null,
    variants: variants.map((variant) => ({
      id: variant.id,
      name: variant.name,
      preferred: Boolean(variant.is_preferred),
      price: shownPrice(ctx, variant.price_cents),
    })),
  }
}

/** With a single giver, nothing is asked: the button names them. */
function giveTexts({ i18n, auth }: HttpContext, givers: Person[], title: string) {
  const [only] = givers
  const named = givers.length === 1 && only!.id !== auth.user!.personId
  const name = only?.name
  return {
    text: i18n.t(`reservations.${named ? 'give_for' : 'give'}`, { name }),
    label: i18n.t(`reservations.${named ? 'give_title_for' : 'give_title'}`, { name, title }),
  }
}

/** What this reader may change. An Admin who does not act for the giver only releases. */
function change(
  { i18n, auth }: HttpContext,
  { title }: Wish,
  { id, giver, acted, variantId }: WishReservation,
  givers: Person[]
) {
  const { name } = giver
  const own = giver.id === auth.user!.personId
  return {
    url: router.urlBuilder.urlFor('reservations.update', { id }),
    buy: acted
      ? {
          text: i18n.t(`reservations.${own ? 'buy' : 'buy_for'}`, { name }),
          label: i18n.t(`reservations.${own ? 'bought_title' : 'bought_title_for'}`, {
            name,
            title,
          }),
        }
      : null,
    // The giver no longer follows a List they do not see themselves.
    variants: acted && givers.some((person) => person.id === giver.id),
    variantId,
    release: {
      text: i18n.t(`reservations.${own ? 'release' : 'release_for'}`, { name }),
      title: i18n.t(`reservations.${own ? 'release_title' : 'release_title_for'}`, { name }),
      help: i18n.t(`reservations.${acted ? 'release_help' : 'release_help_admin'}`, { title }),
    },
  }
}
