import vine from '@vinejs/vine'
import { nameField } from '#validators/name'

export const renameDeviceValidator = vine.create({
  name: nameField(),
})
