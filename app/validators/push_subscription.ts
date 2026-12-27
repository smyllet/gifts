import { ECDH } from 'node:crypto'
import vine from '@vinejs/vine'

/** Nothing can be encrypted for a key that is not a point of the curve every browser uses. */
const browserKey = vine.createRule((value: unknown, _options, field) => {
  try {
    ECDH.convertKey(String(value), 'prime256v1', 'base64url')
  } catch {
    field.report('Enter the key of a browser.', 'browserKey', field)
  }
})

/** The address is checked by `LinkReader`, as for any link the server follows. */
export const pushSubscriptionValidator = vine.create({
  endpoint: vine.string().maxLength(2000),
  keys: vine.object({
    p256dh: vine
      .string()
      .regex(/^[\w-]{87}$/)
      .use(browserKey()),
    auth: vine.string().regex(/^[\w-]{22}$/),
  }),
})
