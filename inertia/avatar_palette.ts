export const avatarColors = [
  'rose',
  'apricot',
  'yellow',
  'lime',
  'sage',
  'mint',
  'turquoise',
  'sky',
  'periwinkle',
  'lavender',
  'lilac',
  'mist',
] as const

export const avatarShapes = [
  'clover',
  'square',
  'arch',
  'medallion',
  'flower',
  'circle',
  'diamond',
  'hexagon',
  'pill',
  'pentagon',
  'capsule',
  'shield',
] as const

export type AvatarColor = (typeof avatarColors)[number]
export type AvatarShape = (typeof avatarShapes)[number]
export type Avatar = { color: AvatarColor; shape: AvatarShape }
