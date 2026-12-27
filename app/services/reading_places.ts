import type { ServerResponse } from 'node:http'

interface Waiting {
  accountId: string
  enter: () => void
}

/**
 * What is under way in this process and takes a lot of memory or time: a few at once, and one for
 * each Account. Whoever ends a reading goes behind the others who wait, so that an
 * Account with many links delays nobody by more than one of them.
 */
export class ReadingPlaces {
  #reading = new Set<string>()
  #waiting: Waiting[] = []

  constructor(readonly size: number) {}

  /** Runs `read` once there is a place, which is given back when `read` has really ended. */
  async hold<T>(accountId: string, signal: AbortSignal, read: () => Promise<T>) {
    await this.#enter(accountId, signal)
    try {
      return await read()
    } finally {
      this.#leave(accountId)
    }
  }

  #enter(accountId: string, signal: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
      signal.throwIfAborted()
      const giveUp = () => {
        this.#waiting = this.#waiting.filter((other) => other !== waiting)
        reject(signal.reason)
      }
      const waiting = {
        accountId,
        enter: () => {
          signal.removeEventListener('abort', giveUp)
          resolve()
        },
      }
      signal.addEventListener('abort', giveUp, { once: true })
      this.#waiting.push(waiting)
      this.#admit()
    })
  }

  #leave(accountId: string) {
    this.#reading.delete(accountId)
    const isOwn = (waiting: Waiting) => waiting.accountId === accountId
    this.#waiting = [
      ...this.#waiting.filter((waiting) => !isOwn(waiting)),
      ...this.#waiting.filter(isOwn),
    ]
    this.#admit()
  }

  /** At most one enters: a place is given back, or asked for, one at a time. */
  #admit() {
    if (this.#reading.size >= this.size) return
    const next = this.#waiting.find(({ accountId }) => !this.#reading.has(accountId))
    if (!next) return
    this.#waiting = this.#waiting.filter((other) => other !== next)
    this.#reading.add(next.accountId)
    next.enter()
  }
}

/**
 * Shared by the links read and the pictures sent: a page or a picture can take almost 600 MiB, and
 * more at once would stop an instance of 2 GiB.
 */
export const picturePlaces = new ReadingPlaces(2)

const accounts: string[] = []

/**
 * Runs `receive` with room for a picture sent, which stays whole in memory from its first bytes until
 * it is converted: up to 15 MiB each, so 8 in all, and 3 for an Account. Nothing beyond.
 */
export async function withPictureRoom<T>(accountId: string, receive: () => Promise<T>) {
  if (accounts.length >= 8 || accounts.filter((id) => id === accountId).length >= 3) return 'full'
  accounts.push(accountId)
  try {
    return await receive()
  } finally {
    accounts.splice(accounts.indexOf(accountId), 1)
  }
}

/** Aborted once nobody waits for this answer any more, which may already be the case. */
export function abandonment(response: ServerResponse) {
  const abandoned = new AbortController()
  if (response.destroyed) abandoned.abort()
  else response.once('close', () => abandoned.abort())
  return abandoned.signal
}
