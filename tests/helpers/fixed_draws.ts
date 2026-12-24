import crypto from 'node:crypto'
import { syncBuiltinESMExports } from 'node:module'
import { mock } from 'node:test'

/**
 * Gives both worlds the same identifiers, codes and tokens, so that none has to be replaced before
 * the comparison. `randomUUID` stays random: the application draws nothing with it.
 *
 * A draw follows the number of answers already read, not the draws made before it: what the
 * instance writes for others in one world only does not shift the identifiers that come later.
 */
export async function withFixedDraws<T>(run: (answered: () => void) => Promise<T>) {
  let answers = 0
  let draws = 0
  const draw = () => answers * 1000 + draws++
  const { randomBytes } = crypto
  const mocks = [
    // Later than every identifier drawn by the clock.
    mock.method(crypto, 'randomUUIDv7', () => {
      return `7fffffff-ffff-7000-8000-${String(draw()).padStart(12, '0')}`
    }),
    mock.method(crypto, 'randomInt', (max: number) => draw() % max),
    // One size only: that of the tokens of links. The others encrypt cookies.
    mock.method(
      crypto,
      'randomBytes',
      (size: number, done?: (error: Error | null, bytes: Buffer) => void) => {
        if (done) return randomBytes(size, done)
        return size === 32 ? Buffer.alloc(size, `token-${draw()}.`) : randomBytes(size)
      }
    ),
  ]
  syncBuiltinESMExports()
  try {
    return await run(() => {
      answers++
      draws = 0
    })
  } finally {
    for (const { mock: method } of mocks) method.restore()
    syncBuiltinESMExports()
  }
}
