export type WishImage = { id: string; url: string }
export type WishFields = { price: string; url: string; image: WishImage | null }
/** What the page of a product says. */
export type FoundFields = { title: string; price: string; image: WishImage | null }

export const emptyFields = (): WishFields => ({ price: '', url: '', image: null })

/** What a Wish, a Variant and a Surprise send in common. */
export function sentFields({ price, url, image }: WishFields) {
  return { price: price.trim() || null, url: url.trim() || null, imageId: image?.id ?? null }
}

export type FieldName = keyof FoundFields

/** The fields a link can still fill. */
export function emptyOnes<Name extends string>(
  fields: WishFields & Record<Name, string>,
  name: Name
) {
  const empty: Record<FieldName, boolean> = {
    title: !fields[name].trim(),
    price: !fields.price.trim(),
    image: !fields.image,
  }
  return (['title', 'price', 'image'] as const).filter((field) => empty[field])
}

/** Completes a form with what its link says, whatever was typed meanwhile; `false` for nothing. */
export function fillEmpty<Name extends string>(
  fields: WishFields & Record<Name, string>,
  name: Name,
  found: FoundFields,
  maxName: number
) {
  const typed: WishFields & Record<string, string | FoundFields['image']> = fields
  const title = !fields[name].trim() && [...found.title].slice(0, maxName).join('').trim()
  const price = !fields.price.trim() && found.price
  const image = !fields.image && found.image
  if (title) typed[name] = title
  if (price) fields.price = price
  if (image) fields.image = image
  return Boolean(title || price || image)
}
