import vine from '@vinejs/vine'

export const renameDeviceValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(60),
})
