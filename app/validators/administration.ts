import vine from '@vinejs/vine'
import { avatarColors, avatarShapes } from '../../inertia/avatar_palette.js'
import { nameField } from '#validators/name'

export const createPersonValidator = vine.create({
  name: nameField(),
  groupIds: vine.array(vine.string().uuid()).distinct(),
  confirmed: vine.boolean().optional(),
})

export const renameValidator = vine.create({ name: nameField() })
export const deletePersonValidator = vine.create({ name: vine.string() })
export const appearanceValidator = vine.create({
  name: nameField(),
  color: vine.enum(avatarColors),
  shape: vine.enum(avatarShapes),
})

function membershipIds() {
  return vine.array(vine.string().uuid()).minLength(1).maxLength(100).distinct()
}

export const peopleMembershipValidator = vine.create({ personIds: membershipIds() })
export const groupMembershipValidator = vine.create({ groupIds: membershipIds() })
export const adminRightsValidator = vine.create({ isAdmin: vine.boolean() })
export const issueLinkValidator = vine.create({ kind: vine.enum(['invitation', 'recovery']) })
