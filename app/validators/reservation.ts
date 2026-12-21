import vine from '@vinejs/vine'

export const createReservationValidator = vine.create({
  variantId: vine.string().uuid().nullable().optional(),
})

export const updateReservationValidator = vine.create({
  status: vine.enum(['reserved', 'bought']).optional().requiredIfMissing('variantId'),
  variantId: vine.string().uuid().optional(),
})
