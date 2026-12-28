import type { FieldName } from './wish_fields.js'

const list = new Intl.ListFormat('fr')

/** Says which fields took something, and for which ones the page had nothing. */
export function fillReport(
  before: FieldName[],
  after: FieldName[],
  title: string,
  labels: Record<string, string>
) {
  const names = { title, price: labels.fill_price!, image: labels.fill_image! }
  const say = (fields: FieldName[], text: string) => {
    if (!fields.length) return []
    const said = list.format(fields.map((field) => names[field])).toLowerCase()
    const agreed = fields.length > 1 ? 'many' : fields[0] === 'image' ? 'image' : 'one'
    const sentence = labels[`${text}_${agreed}`]!.replace('{fields}', said)
    return sentence.charAt(0).toUpperCase() + sentence.slice(1)
  }
  const added = before.filter((field) => !after.includes(field))
  return (
    [say(added, 'fill_added'), say(after, 'fill_missing')].flat().join(' ') || labels.fill_nothing!
  )
}
