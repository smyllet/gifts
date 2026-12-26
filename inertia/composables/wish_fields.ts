import type { WishFields } from '~/types'

export const emptyFields = (): WishFields => ({ price: '', url: '', image: null })

/** What a Wish, a Variant and a Surprise send in common. */
export function sentFields({ price, url, image }: WishFields) {
  return { price: price.trim() || null, url: url.trim() || null, imageId: image?.id ?? null }
}
