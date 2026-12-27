import { usePage } from '@inertiajs/vue3'

/** No whole answer came: the network is cut, whatever the server thinks of the request. */
export class NetworkError extends Error {}

/** What a failed action says: the cut network first, else the words of the action itself. */
export function failureText(error: unknown, otherwise: string) {
  return error instanceof NetworkError ? usePage().props.networkFailure : otherwise
}

async function send(method: string, url: string, body?: BodyInit, more: RequestInit = {}) {
  const xsrf = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/)?.[1]
  try {
    const response = await fetch(url, {
      ...more,
      method,
      headers: {
        'Accept': 'application/json',
        'X-XSRF-TOKEN': xsrf ? decodeURIComponent(xsrf) : '',
        ...more.headers,
      },
      body,
    })
    // The network can also be cut in the middle of the answer.
    await response.clone().arrayBuffer()
    return response
  } catch (error) {
    if (more.signal?.aborted) throw error
    throw new NetworkError()
  }
}

/** Before a form leaves by an ordinary navigation, which would lose what was typed. */
export async function reachServer(url: string) {
  await send('HEAD', url)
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
