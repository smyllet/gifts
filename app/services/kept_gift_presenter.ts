import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import type { Change, Description } from '#secrecy/gift_copy'
import type { KeptGift } from '#secrecy/secrecy_service'
import { imageUrl } from '#services/images'
import { bySoonest, listLabels, occasion, today } from '#services/list_presenter'
import { giversFor, type Person } from '#services/lists'
import { giftLabels, giftState } from '#services/reservation_presenter'
import { euros, shownLink, shownPrice, wishLabels } from '#services/wish_presenter'
import { avatarColors, avatarShapes } from '../../inertia/avatar_palette.js'

export type GiftsPage = Awaited<ReturnType<typeof giftsPage>>
type Shown = { text: string | null; image: string | null }
type Alert = {
  kind: 'withdrawn' | 'variant' | 'changed'
  title: string
  help: string | null
  changes: Array<{ label: string; before: Shown; after: Shown }>
  /** `null` when there is nothing to accept yet. */
  acknowledge: { text: string; body: { seen: string; keepVariant?: true } } | null
}

const labels = ['people', 'tabs', 'before', 'after', 'nothing', 'see_wish', 'see_surprise'] as const

/** What the giver no longer has to think about. A gift without a date never gets there by itself. */
function isPast({ state, acknowledged, copy }: KeptGift) {
  if (state === 'withdrawn')
    return acknowledged && copy.occasionOn !== null && copy.occasionOn < today()
  return state === 'received' || state === 'archived'
}

/** The gifts of one giver, of whom this reader is or manages. `people` never depends on them. */
export async function giftsPage(
  ctx: HttpContext,
  client: QueryClientContract,
  gifts: KeptGift[],
  people: Person[],
  { giver, past }: { giver: Person; past: boolean }
) {
  const { i18n } = ctx
  const me = ctx.auth.user!.personId
  const own = giver.id === me
  const shown = gifts.filter((gift) => isPast(gift) === past)
  const cards = await giftCards(ctx, client, shown, giver)
  const query = { ...(own ? {} : { person: giver.id }), ...(past ? { tab: 'past' } : {}) }
  const address = (changed: Record<string, string | undefined>) => {
    const qs = Object.entries({ ...query, ...changed }).filter(([, value]) => value)
    return router.urlBuilder.urlFor('gifts.index', [], { qs: Object.fromEntries(qs) })
  }
  return {
    title: i18n.t('gifts.title'),
    // An ordinary page, which the guard of the `<head>` takes away once the neutral view is open.
    neutral: { active: false },
    people: people.map(({ id, name, color, shape }) => ({
      id,
      name: id === me ? i18n.t('gifts.me') : name,
      color,
      shape,
      href: address({ person: id === me ? undefined : id }),
      current: id === giver.id,
    })),
    tabs: [
      { text: i18n.t('gifts.coming'), href: address({ tab: undefined }), current: !past },
      { text: i18n.t('gifts.past'), href: address({ tab: 'past' }), current: past },
    ],
    groups: groups(ctx, shown, cards),
    empty: shown.length
      ? null
      : {
          text: past
            ? i18n.t('gifts.empty_past')
            : i18n.t(`gifts.${own ? 'empty' : 'empty_for'}`, { name: giver.name }),
          link: past
            ? null
            : { href: router.urlBuilder.urlFor('home'), text: i18n.t('gifts.see_lists') },
        },
    ...texts(ctx),
  }
}

export async function giftPage(
  ctx: HttpContext,
  client: QueryClientContract,
  gift: KeptGift,
  giver: Person
) {
  const cards = await giftCards(ctx, client, [gift], giver)
  const { copy } = gift
  const imageId = shownImage(gift)
  const image = imageId
    ? await client.from('images').where('id', imageId).select('width', 'height').first()
    : null
  const { name, date } = moment(ctx, gift)
  return {
    neutral: { active: false },
    back: {
      href: router.urlBuilder.urlFor('gifts.index', [], {
        qs: {
          ...(giver.id === ctx.auth.user!.personId ? {} : { person: giver.id }),
          ...(isPast(gift) ? { tab: 'past' } : {}),
        },
      }),
      text: ctx.i18n.t('gifts.title'),
    },
    person: recipient([gift]),
    context: ctx.i18n.t('gifts.for', { name: recipientName(gift) }),
    moment: [name, date].join(' · '),
    gift: cards.get(gift.id)!,
    note: copy.note,
    link: shownLink(copy.variant?.url ?? copy.url),
    image: image && {
      url: imageUrl(imageId!, 1200),
      width: image.width as number,
      height: image.height as number,
    },
    ...texts(ctx),
  }
}

function texts(ctx: HttpContext) {
  return {
    labels: listLabels(ctx),
    wishLabels: wishLabels(ctx),
    giftLabels: Object.fromEntries(
      labels.map((label) => [label, ctx.i18n.t(`gifts.${label}`)])
    ) as Record<(typeof labels)[number], string>,
    secrets: { givers: [], labels: giftLabels(ctx) },
  }
}

/**
 * By Recipient. Once deleted, only the mark left on the copies tells them from a namesake. Whatever
 * is hidden from this reader is not here any more.
 */
function groups(ctx: HttpContext, gifts: KeptGift[], cards: Awaited<ReturnType<typeof giftCards>>) {
  const byRecipient = Map.groupBy(
    gifts,
    ({ id, recipient: person, copy }) => person?.id ?? copy.recipientGone ?? id
  )
  return [...byRecipient]
    .map(([id, own]) => {
      const sorted = own.toSorted((a, b) => bySoonest(day(a, '', a.id), day(b, '', b.id)))
      return { sorted, soonest: day(sorted[0]!, recipient(sorted).name, id) }
    })
    .toSorted((a, b) => bySoonest(a.soonest, b.soonest))
    .map(({ sorted }) => {
      const moments = sorted.map((gift) => moment(ctx, gift))
      const [first] = moments
      const single = moments.every(({ name, date }) => name === first!.name && date === first!.date)
      const prices = sorted.flatMap((gift) => shownCents(gift) ?? [])
      const total = prices.reduce((sum, cents) => sum + cents, 0)
      return {
        person: recipient(sorted),
        list: single ? first!.name : null,
        date: single ? first!.date : null,
        countdown: single ? first!.countdown : null,
        total: prices.length ? ctx.i18n.t('gifts.total', { price: euros(total) }) : null,
        gifts: sorted.map((gift, index) => ({
          ...cards.get(gift.id)!,
          // Said on each card when the gifts are not all for the same List.
          moment: single ? null : [moments[index]!.name, moments[index]!.date].join(' · '),
        })),
      }
    })
}

function day(gift: KeptGift, name: string, id: string) {
  const on = gift.list ? gift.list.occasion_on : gift.copy.occasionOn
  return { id, name, occasion_on: on }
}

/** The List as it is now when the reader can open it, or as it was copied. */
function moment(ctx: HttpContext, { list, copy }: KeptGift) {
  return {
    name: list ? list.name : copy.listName,
    ...occasion(ctx, list ? list.occasion_on : copy.occasionOn),
  }
}

function recipientName({ list, recipient: person, copy }: KeptGift) {
  return list && person ? person.name : copy.recipientName
}

function recipient(gifts: KeptGift[]) {
  const gift = gifts.find(({ list }) => list) ?? gifts[0]!
  const { list, recipient: person, copy } = gift
  return {
    name: recipientName(gift),
    // Without the List, an old copy that kept no look shows a neutral one, never the current one.
    color: (list && person ? person.color : copy.recipientColor) ?? avatarColors.at(-1)!,
    shape: (list && person ? person.shape : copy.recipientShape) ?? avatarShapes[0],
  }
}

/** The chosen Variant says more than the Wish. */
function shownCents({ copy }: KeptGift) {
  return copy.variant?.priceCents ?? copy.priceCents
}

function shownImage({ copy }: KeptGift) {
  return copy.variant?.imageId ?? copy.imageId
}

async function giftCards(
  ctx: HttpContext,
  client: QueryClientContract,
  gifts: KeptGift[],
  giver: Person
) {
  const me = ctx.auth.user!.personId
  const givers = new Map<string, Person[]>()
  for (const { list, now } of gifts)
    if (list && now?.variants.length && !givers.has(list.id))
      givers.set(list.id, await giversFor(client, me, list))
  return new Map(
    gifts.map((gift) => [
      gift.id,
      giftCard(ctx, gift, giver, givers.get(gift.list?.id ?? '') ?? []),
    ])
  )
}

/** A gift as its copy describes it: what changed since is only said in its alerts. */
function giftCard(ctx: HttpContext, gift: KeptGift, giver: Person, givers: Person[]) {
  const { i18n } = ctx
  const { id, copy, status, state, isSurprise, giftId } = gift
  const own = giver.id === ctx.auth.user!.personId
  const image = shownImage(gift)
  const actions = giftState(
    ctx,
    { title: copy.title },
    '',
    true,
    {
      id,
      status,
      giver,
      acted: true,
      // It goes away with a removed Variant, which a giver without access must not learn.
      variantId: gift.now ? gift.variantId : null,
      variant: copy.variant?.name ?? null,
    },
    givers,
    gift.now?.variants ?? []
  )
  const change = actions.change!
  return {
    id,
    href: router.urlBuilder.urlFor('gifts.show', { reservationId: id }),
    title: copy.title,
    price: shownPrice(ctx, shownCents(gift)),
    image: image && imageUrl(image, 400),
    received: state === 'received',
    state:
      state === 'received'
        ? i18n.t('gifts.received', { name: recipientName(gift) })
        : i18n.t(`gifts.${status}`),
    archived: state === 'archived' ? i18n.t('gifts.archived') : null,
    access:
      state === 'inaccessible'
        ? i18n.t(`gifts.${own ? 'no_access' : 'no_access_for'}`, { giver: giver.name })
        : null,
    origin: giftId
      ? {
          href: router.urlBuilder.urlFor(isSurprise ? 'surprises.show' : 'wishes.show', {
            id: giftId,
          }),
          text: i18n.t(`gifts.${isSurprise ? 'see_surprise' : 'see_wish'}`),
        }
      : null,
    acknowledgeUrl: router.urlBuilder.urlFor('gifts.acknowledge', { reservationId: id }),
    gift: {
      ...actions,
      change: {
        ...change,
        // Nothing left to buy in the past, unless the List was only put away.
        buy: isPast(gift) && state !== 'archived' ? null : change.buy,
        release:
          state === 'withdrawn'
            ? { ...change.release, help: i18n.t('gifts.release_help') }
            : change.release,
      },
    },
    alerts: alerts(ctx, gift, giver, own),
  }
}

function alerts(ctx: HttpContext, gift: KeptGift, { name: giver }: Person, own: boolean): Alert[] {
  const { i18n } = ctx
  const { copy, status, state, now, isSurprise, acknowledged } = gift
  const name = recipientName(gift)
  const kind = isSurprise ? 'surprise' : 'wish'
  const text = (key: string) => i18n.t(`gifts.${own ? key : `${key}_for`}`, { giver })
  if (state === 'withdrawn')
    return acknowledged
      ? []
      : [
          {
            kind: 'withdrawn',
            title: i18n.t(`gifts.withdrawn_${kind}`, { name }),
            help: i18n.t(`gifts.withdrawn_help_${kind}${own ? '' : '_for'}`, { name, giver }),
            changes: [],
            acknowledge: { text: text('give_anyway'), body: { seen: 'withdrawn' } },
          },
        ]
  if (!now) return []
  const { seen, changes, lostVariant } = now
  return [
    ...(lostVariant
      ? [
          {
            kind: 'variant' as const,
            title: i18n.t('gifts.lost_variant', { variant: copy.variant!.name }),
            help: i18n.t(
              `gifts.lost_variant_${now.variants.length ? 'choice' : 'alone'}_${status}`
            ),
            changes: [],
            // Only what is already bought can be kept.
            acknowledge:
              status === 'bought'
                ? { text: text('keep_variant'), body: { seen, keepVariant: true as const } }
                : null,
          },
        ]
      : []),
    ...(changes.length
      ? [
          {
            kind: 'changed' as const,
            title: i18n.t(`gifts.changed_${kind}`, { name }),
            help: null,
            changes: changes.map((change) => shownChange(ctx, change)),
            acknowledge: { text: i18n.t('gifts.seen'), body: { seen } },
          },
        ]
      : []),
  ]
}

function shownChange(ctx: HttpContext, change: Change) {
  const { i18n } = ctx
  if (change.field === 'variant') {
    const shown = (variant: Description | null): Shown => ({
      text:
        variant &&
        [variant.name, shownPrice(ctx, variant.priceCents), variant.url]
          .filter((part) => part)
          .join(', '),
      image: variant?.imageId ? imageUrl(variant.imageId, 400) : null,
    })
    return {
      label: i18n.t('gifts.field_variant'),
      before: shown(change.before),
      after: shown(change.after),
    }
  }
  const { field, variant } = change
  const part = !variant ? 'field' : variant.chosen ? 'chosen' : 'variant'
  const shown = (value: string | number | null): Shown => {
    if (value === null) return { text: null, image: null }
    if (field === 'imageId') return { text: null, image: imageUrl(String(value), 400) }
    return {
      text: field === 'priceCents' ? shownPrice(ctx, Number(value)) : `${value}`,
      image: null,
    }
  }
  return {
    label: i18n.t(`gifts.${part}_${field}`, { variant: variant?.name }),
    before: shown(change.before),
    after: shown(change.after),
  }
}
