function send(method: string, url: string, body: BodyInit, more: RequestInit = {}) {
  const xsrf = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/)?.[1]
  return fetch(url, {
    ...more,
    method,
    headers: {
      'Accept': 'application/json',
      'X-XSRF-TOKEN': xsrf ? decodeURIComponent(xsrf) : '',
      ...more.headers,
    },
    body,
  })
}

export async function jsonRequest(method: string, url: string, body: unknown = {}) {
  return send(method, url, JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json' },
  })
}

export async function imageRequest(url: string, image: File, signal: AbortSignal) {
  const body = new FormData()
  body.append('image', image)
  return send('POST', url, body, { signal })
}
