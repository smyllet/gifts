import vine from '@vinejs/vine'
import { nameField } from '#validators/name'

const calendarDay = vine.createRule((value: unknown, _options, field) => {
  if (typeof value !== 'string') return
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(value) : null
  // JavaScript rolls some impossible days over to the next month.
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value)
    field.report('Enter a real day.', 'calendarDay', field)
})

// The date and the Groups are always sent: leaving one out must not silently erase it.
const list = () => ({
  name: nameField(80),
  occasionOn: vine.string().use(calendarDay()).nullable(),
  groupIds: vine.array(vine.string().uuid()).distinct(),
})

export const archiveListValidator = vine.create({ isArchived: vine.boolean({ strict: true }) })
/** Without `listId`, the copy makes a new List. It is always sent, so that it is never a surprise. */
export const copyListValidator = vine.create({
  wishIds: vine.array(vine.string().uuid()).minLength(1).distinct(),
  listId: vine.string().uuid().nullable(),
})
export const createListValidator = vine.create({ personId: vine.string().uuid(), ...list() })
export const updateListValidator = vine.create(list())
