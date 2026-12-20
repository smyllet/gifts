import vine from '@vinejs/vine'
import { nameField } from '#validators/name'

export const createPersonValidator = vine.create({
  name: nameField(),
  groupIds: vine.array(vine.string().uuid()).distinct(),
  confirmed: vine.boolean().optional(),
})

export const renameValidator = vine.create({ name: nameField() })
export const deletePersonValidator = vine.create({ name: vine.string() })
export const membershipValidator = vine.create({ personId: vine.string().uuid() })
export const adminRightsValidator = vine.create({ isAdmin: vine.boolean() })
export const issueLinkValidator = vine.create({ kind: vine.enum(['invitation', 'recovery']) })
