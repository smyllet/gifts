import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

/** Draws the icons of the installed app from `assets/icon.svg`: run again when it changes. */
const root = new URL('../', import.meta.url)
const rounded = await readFile(new URL('assets/icon.svg', root), 'utf8')
// The phone cuts these itself: the color goes up to the corners, the letter stays in the middle.
const plain = rounded.replace(/ rx="\d+"/, '')
if (plain === rounded) throw new Error('assets/icon.svg has no rounded background')

const folder = new URL('public/icons/', root)
await mkdir(folder, { recursive: true })
for (const [file, size, drawing] of [
  ['192.png', 192, rounded],
  ['512.png', 512, rounded],
  ['maskable-512.png', 512, plain],
  ['apple-touch-icon.png', 180, plain],
] as const)
  await sharp(Buffer.from(drawing), { density: (72 * size) / 64 })
    .resize(size, size)
    .png()
    .toFile(fileURLToPath(new URL(file, folder)))
