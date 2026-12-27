import vine from '@vinejs/vine'
import { nameField } from '#validators/name'

const maxLink = 2000

/** A price typed in euros, in cents. */
export function priceCents(typed: string) {
  const [, euros, cents = ''] =
    /^(\d{1,6})(?:[.,](\d{1,2}))?$/.exec(typed.replaceAll(/[\s€]/gu, '')) ?? []
  if (!euros) return null
  const total = Number(euros) * 100 + Number(cents.padEnd(2, '0'))
  return total <= 10_000_000 ? total : null
}

/** A typed link as it is saved, or what is wrong with it. */
export function readLink(
  typed: string
): { url: string } | { issue: 'https' | 'link' | 'maxLength' } {
  const text = typed.trim()
  if (/[\s\p{Cc}]/u.test(text)) return { issue: 'link' }
  const host = '[^/?#:@]+\\.[^/?#:@]+'
  const hasProtocol =
    /^[a-z][a-z\d+.-]*:/i.test(text) && !new RegExp(`^${host}:\\d+(?:[/?#]|$)`, 'u').test(text)
  if (hasProtocol && !/^https:\/\//i.test(text)) return { issue: 'https' }
  const url = URL.parse(hasProtocol ? text : `https://${text}`)
  if (!url || url.username || url.password || !url.hostname.includes('.')) return { issue: 'link' }
  return text.length > maxLink || url.href.length > maxLink
    ? { issue: 'maxLength' }
    : { url: url.href }
}

const price = vine.createRule((value: unknown, _options, field) => {
  if (typeof value === 'string' && priceCents(value) === null)
    field.report('Enter a price from 0 to 100 000 euros.', 'price', field)
})

const link = vine.createRule((value: unknown, _options, field) => {
  if (typeof value !== 'string') return
  const result = readLink(value)
  if ('issue' in result) field.report('Enter an https link.', result.issue, field)
  else field.mutate(result.url, field)
})

const note = vine.createRule((value: unknown, _options, field) => {
  if (typeof value !== 'string') return
  const text = value.replaceAll(/\r\n?/g, '\n').trim().normalize('NFC')
  if (/[^\P{Cc}\n\t]|\p{Cs}/u.test(text)) field.report('Enter a readable note.', 'note', field)
  else if ([...text].length > 1000) field.report('Enter a shorter note.', 'maxLength', field)
  else field.mutate(text, field)
})

/** None, or from two to ten, with one preferred at most. */
const variantCount = vine.createRule((value: unknown, _options, field) => {
  if (!Array.isArray(value)) return
  if (value.length === 1 || value.length > 10)
    field.report('Send no Variant, or from 2 to 10.', 'count', field)
  else if (value.filter((variant) => variant?.isPreferred === true).length > 1)
    field.report('Prefer one Variant at most.', 'preferred', field)
})

const noteField = () => vine.string().use(note())
const linkField = () => vine.string().use(link())
const priceField = () => vine.string().use(price())
const imageField = () => vine.string().uuid()
/** The same for each sending of one form: see `createOnce`. */
const sendField = () => vine.string().uuid().optional()

const variantFields = () =>
  vine
    .array(
      vine.object({
        id: vine.string().uuid().optional(),
        name: nameField(80),
        price: priceField().nullable(),
        url: linkField().nullable(),
        imageId: imageField().nullable(),
        isPreferred: vine.boolean({ strict: true }),
      })
    )
    .use(variantCount())

export const createWishValidator = vine.create({
  title: nameField(140),
  note: noteField().nullable().optional(),
  url: linkField().nullable().optional(),
  price: priceField().nullable().optional(),
  imageId: imageField().nullable().optional(),
  isFavorite: vine.boolean({ strict: true }).optional(),
  variants: variantFields().optional(),
  sendId: sendField(),
})

// Everything is always sent: leaving a field out must not silently erase it.
export const updateWishValidator = vine.create({
  title: nameField(140),
  note: noteField().nullable(),
  url: linkField().nullable(),
  price: priceField().nullable(),
  imageId: imageField().nullable(),
  isFavorite: vine.boolean({ strict: true }),
  variants: variantFields(),
})

const surpriseFields = {
  title: nameField(140),
  note: noteField().nullable(),
  url: linkField().nullable(),
  price: priceField().nullable(),
  imageId: imageField().nullable(),
}

export const createSurpriseValidator = vine.create({
  title: nameField(140),
  note: surpriseFields.note.optional(),
  url: surpriseFields.url.optional(),
  price: surpriseFields.price.optional(),
  imageId: surpriseFields.imageId.optional(),
  authorId: vine.string().uuid().optional(),
  giving: vine.boolean({ strict: true }).optional(),
  sendId: sendField(),
})
export const updateSurpriseValidator = vine.create(surpriseFields)

export const favoriteValidator = vine.create({ isFavorite: vine.boolean({ strict: true }) })
export const receivedValidator = vine.create({ isReceived: vine.boolean({ strict: true }) })
export const orderValidator = vine.create({ wishIds: vine.array(vine.string()) })
