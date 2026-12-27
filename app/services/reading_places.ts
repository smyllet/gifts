interface Waiting {
  accountId: string
  enter: () => void
}

/**
 * The readings of links under way in this process, which each take a lot of memory: a few at once,
 * and one for each Account. Whoever ends a reading goes behind the others who wait, so that an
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
