export async function jsonRequest(method: string, url: string, body: unknown = {}) {
  const xsrf = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/)?.[1]
  return fetch(url, {
    method,
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      'X-XSRF-TOKEN': xsrf ? decodeURIComponent(xsrf) : '',
    },
    body: JSON.stringify(body),
  })
}
