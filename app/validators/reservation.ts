import vine from '@vinejs/vine'

export const createReservationValidator = vine.create({
  giverId: vine.string().uuid().optional(),
  variantId: vine.string().uuid().nullable().optional(),
})

export const updateReservationValidator = vine.create({
  status: vine.enum(['reserved', 'bought']).optional().requiredIfMissing('variantId'),
  variantId: vine.string().uuid().optional(),
})
