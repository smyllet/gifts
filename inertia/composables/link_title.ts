const extension = /\.(html?|php\d?|aspx?|jsp|cfm|prd)$/i
const language = /^[a-z]{2}[-_][a-z]{2}$/i
const uuid = /[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}/gi
const technical = /^(fiches?|nos|our|all|les|tous)-(les-)?(produits?|products?|articles?)$/i
/** A long number, a letter or two before one, or a code such as those of Amazon. */
const identifier = /^(\p{L}{0,2}\d{6,}|(?=.*\d)[A-Z\d]{10,}|(?=(.*\d){4})[a-z\d]{12,})$/u
const word = /^[\p{L}'’]{2,}$/u

function decoded(segment: string) {
  try {
    return decodeURIComponent(segment)
  } catch {
    return ''
  }
}

function readTitle(segment: string) {
  const name = decoded(segment).replace(extension, '')
  if (/[\p{C}=]/u.test(name) || [language, technical].some((shape) => shape.test(name))) return ''
  // Kept in one piece, to go as any other identifier.
  const parts = name
    .replaceAll(uuid, ' 000000 ')
    .split(/[-_+,\s]+/)
    .filter(Boolean)
  const kept = parts.filter((part) => !identifier.test(part))
  // What announced the identifier goes with it, as in `lamp-p-1234567`.
  if (kept.length < parts.length && /^[a-z]$/i.test(kept.at(-1) ?? '')) kept.pop()
  if (kept.filter((part) => word.test(part)).length < 2) return ''
  const title = kept.join(' ')
  return title.charAt(0).toLocaleUpperCase('fr') + title.slice(1)
}

/**
 * The title an address holds, or nothing: the last part of its path that reads like one. Only what
 * was typed is looked at, so that it says nothing of why the page could not be read.
 */
export function titleOfLink(link: string) {
  const text = link.trim()
  const url = URL.parse(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`)
  return url?.pathname.split('/').map(readTitle).findLast(Boolean) ?? ''
}
