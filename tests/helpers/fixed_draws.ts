import crypto from 'node:crypto'
import { syncBuiltinESMExports } from 'node:module'
import { mock } from 'node:test'

/**
 * Gives both worlds the same identifiers, codes, tokens and markers, so that none has to be replaced
 * before the comparison. `randomUUID` stays random: the application draws nothing with it.
 *
 * A draw follows the number of answers already read, not the draws made before it: what the
 * instance writes for others in one world only does not shift the identifiers that come later.
 *
 * A fixed value hides the bounds it was drawn between. `draws` therefore lists the parameters of
 * every draw that has some, for the caller to compare as well.
 */
export async function withFixedDraws<T>(run: (answered: () => void) => Promise<T>) {
  let answers = 0
  let rank = 0
  const draws: string[] = []
  const draw = () => answers * 1000 + rank++
  const { randomBytes } = crypto
  const mocks = [
    // Later than every identifier drawn by the clock.
    mock.method(crypto, 'randomUUIDv7', () => {
      return `7fffffff-ffff-7000-8000-${String(draw()).padStart(12, '0')}`
    }),
    mock.method(crypto, 'randomInt', (...bounds: [number] | [number, number]) => {
      const [min, max] = bounds.length === 1 ? [0, bounds[0]] : bounds
      if (typeof max !== 'number') throw new Error('Only a synchronous randomInt can be fixed')
      draws.push(`after ${answers} answers: randomInt(${min}, ${max})`)
      return min + (draw() % (max - min))
    }),
    // One size only: that of the tokens of links and of markers. The others encrypt cookies.
    mock.method(
      crypto,
      'randomBytes',
      (size: number, done?: (error: Error | null, bytes: Buffer) => void) => {
        if (done) return randomBytes(size, done)
        draws.push(`after ${answers} answers: randomBytes(${size})`)
        return size === 32 ? Buffer.alloc(size, `token-${draw()}.`) : randomBytes(size)
      }
    ),
  ]
  syncBuiltinESMExports()
  try {
    const result = await run(() => {
      answers++
      rank = 0
    })
    return { result, draws }
  } finally {
    for (const { mock: method } of mocks) method.restore()
    syncBuiltinESMExports()
  }
}
