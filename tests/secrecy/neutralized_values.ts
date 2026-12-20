type Headers = Readonly<Record<string, string | readonly string[]>>

export function neutralizeHeaders(headers: Headers) {
  return Object.fromEntries(
    Object.entries(headers).map(([name, value]) => {
      switch (name.toLowerCase()) {
        case 'date':
        case 'x-request-id':
        case 'x-csrf-token':
          return [name, '<value>']
        case 'content-security-policy':
          return [name, String(value).replace(/'nonce-[A-Za-z0-9+/_=-]+'/g, "'nonce-<value>'")]
        case 'set-cookie':
          return [
            name,
            (typeof value === 'string' ? [value] : value).map((cookie) =>
              cookie.replace(/^((?:gifts-session|XSRF-TOKEN)=)[^;]+/, '$1<value>')
            ),
          ]
        default:
          return [name, value]
      }
    })
  )
}

export function neutralizeHtml(html: string) {
  return html
    .replace(/(\snonce=")[A-Za-z0-9+/_=-]+(")/g, '$1<value>$2')
    .replace(/(<input type="hidden" name="_csrf" value=")[^"]+(")/g, '$1<value>$2')
    .replace(/(<meta name="csrf-token" content=")[^"]+(")/g, '$1<value>$2')
}
