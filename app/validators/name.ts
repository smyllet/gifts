import vine from '@vinejs/vine'

// Keep joiners, variation selectors and emoji tag sequences used in visible names.
const forbidden =
  /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]|[\p{Default_Ignorable_Code_Point}--[\p{Join_Control}\p{Variation_Selector}\u{E0020}-\u{E007F}]]/v
const visible = /[[\p{L}\p{N}\p{P}\p{S}]--[\p{Default_Ignorable_Code_Point}\u2800]]/v

export function normalizeName(value: string) {
  return value.trim().normalize('NFC')
}

export function nameIssue(value: string) {
  const name = normalizeName(value)
  if (forbidden.test(value) || !visible.test(name)) return 'visibleName'
  if ([...name].length > 60) return 'maxLength'
}

const validateName = vine.createRule((value: unknown, _options, field) => {
  if (typeof value !== 'string') return
  const issue = nameIssue(value)
  if (issue) field.report('Enter a visible name of 1 to 60 characters.', issue, field)
  else field.mutate(normalizeName(value), field)
})

export const nameField = () => vine.string().use(validateName())
