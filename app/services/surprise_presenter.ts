import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import { SecrecyService, type ReadSurprise } from '#secrecy/secrecy_service'
import { personViewer } from '#secrecy/viewer'
import { imageUrl } from '#services/images'
import { actedFor } from '#services/list_change'
import { listLabels, ofPerson } from '#services/list_presenter'
import type { List, Person } from '#services/lists'
import { giftContext, type GiftContext } from '#services/reservation_presenter'
import { fieldValues, shownLink, shownPrice, wishLabels } from '#services/wish_presenter'

export type SurpriseSecrets = NonNullable<Awaited<ReturnType<typeof surpriseSection>>>
export type SurpriseCard = SurpriseSecrets['items'][number]
export type SurpriseEdit = NonNullable<SurpriseCard['edit']>

const labels = [
  'propose',
  'edit',
  'save',
  'submit',
  'who',
  'giving',
  'remove',
  'remove_help',
] as const

export function surpriseLabels({ i18n }: HttpContext) {
  return Object.fromEntries(labels.map((label) => [label, i18n.t(`surprises.${label}`)])) as Record<
    (typeof labels)[number],
    string
  >
}

/**
 * The Surprises of a List, for a page that already holds its Secrets. `null` when there is nothing
 * to show nor to propose. The Recipient never gets here: see `giftContext`.
 */
export async function surpriseSection(
  ctx: HttpContext,
  client: QueryClientContract,
  list: List,
  recipient: Person,
  gifts: GiftContext
) {
  const { i18n } = ctx
  const viewer = personViewer(ctx.auth.user!.personId)
  const surprises = await SecrecyService.surprises(client, viewer, list.id)
  const archived = list.archived_at !== null
  if (!surprises || (archived && !surprises.length)) return null
  const { name } = recipient
  return {
    title: i18n.t('surprises.title'),
    help: i18n.t('surprises.help', { name }),
    formHelp: i18n.t('surprises.form_help', { name }),
    labels: surpriseLabels(ctx),
    propose: archived
      ? null
      : {
          url: router.urlBuilder.urlFor('surprises.store', { id: list.id }),
          authors: gifts.texts.givers.map(({ id, name: shown, color, shape }) => ({
            id,
            name: shown,
            color,
            shape,
            // Said when there is no one else to choose: useless about oneself.
            proposes:
              id === ctx.auth.user!.personId ? null : i18n.t('surprises.by', { name: shown }),
            giving:
              id === ctx.auth.user!.personId
                ? i18n.t('surprises.giving')
                : i18n.t('reservations.give_for', { name: shown }),
          })),
        },
    items: surprises.map((surprise) => ({
      id: surprise.id,
      href: router.urlBuilder.urlFor('surprises.show', { id: surprise.id }),
      title: surprise.title,
      price: shownPrice(ctx, surprise.price_cents),
      image: surprise.image_id && imageUrl(surprise.image_id, 400),
      ...surpriseState(ctx, surprise, archived, gifts),
      proposer: proposer(ctx, surprise),
    })),
  }
}

/** The page of a Surprise, or `null` for a reader who has just lost its List. */
export async function surprisePage(
  ctx: HttpContext,
  client: QueryClientContract,
  { surprise, list }: { surprise: ReadSurprise; list: List }
) {
  const { i18n } = ctx
  const person = await client
    .query<Person>()
    .from('people')
    .where('id', list.person_id)
    .select('id', 'name', 'color', 'shape')
    .firstOrFail()
  const image = surprise.image_id
    ? await client
        .from('images')
        .where('id', surprise.image_id)
        .select('width', 'height')
        .firstOrFail()
    : null
  const gifts = await giftContext(ctx, client, list, person)
  if (!gifts) return null
  const { text, ...author } = proposer(ctx, surprise)
  const { name } = person
  return {
    // An ordinary page, which the guard of the `<head>` takes away once the neutral view is open.
    neutral: { active: false },
    person: { name, color: person.color, shape: person.shape },
    manages: Boolean(await actedFor(client, ctx.auth.user!.personId, person.id)),
    list: {
      href: router.urlBuilder.urlFor('lists.show', { id: list.id }),
      name: i18n.t('wishes.list_of', { list: list.name, person: ofPerson(name) }),
    },
    context: i18n.t('surprises.for', { name }),
    id: surprise.id,
    title: surprise.title,
    note: surprise.note,
    price: shownPrice(ctx, surprise.price_cents),
    link: shownLink(surprise.url),
    image: image && {
      url: imageUrl(surprise.image_id!, 1200),
      width: image.width as number,
      height: image.height as number,
    },
    proposer: { ...author, text: `${text}. ${i18n.t('surprises.hidden', { name })}` },
    ...surpriseState(ctx, surprise, list.archived_at !== null, gifts),
    secrets: gifts.texts,
    formHelp: i18n.t('surprises.form_help', { name }),
    surpriseLabels: surpriseLabels(ctx),
    imagesUrl: router.urlBuilder.urlFor('images.store'),
    previewUrl: router.urlBuilder.urlFor('link_previews.store'),
    labels: listLabels(ctx),
    wishLabels: wishLabels(ctx),
  }
}

function proposer({ i18n, auth }: HttpContext, { author }: ReadSurprise) {
  if (!author) return { person: null, text: i18n.t('surprises.by_someone') }
  const { id, ...person } = author
  const mine = id === auth.user!.personId
  return {
    person,
    text: mine ? i18n.t('surprises.by_me') : i18n.t('surprises.by', { name: author.name }),
  }
}

/** Its Reservation, and what this reader may do with it. */
function surpriseState(
  ctx: HttpContext,
  surprise: ReadSurprise,
  archived: boolean,
  gifts: GiftContext
) {
  const { i18n, auth } = ctx
  const url = router.urlBuilder.urlFor('surprises.update', { id: surprise.id })
  const { title, note, acted } = surprise
  return {
    gift: gifts.state(
      surprise,
      router.urlBuilder.urlFor('surprise_reservations.store', { id: surprise.id }),
      archived
    ),
    edit:
      acted && !archived
        ? { url, values: { title, note: note ?? '', ...fieldValues(surprise) } }
        : null,
    removal:
      (acted || auth.user!.isAdmin) && !archived
        ? { url, title: i18n.t('surprises.remove_title', { title }) }
        : null,
  }
}
