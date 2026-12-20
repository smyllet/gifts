import { randomInt } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { avatarColors, avatarShapes, type Avatar } from '../../inertia/avatar_palette.js'

const combinations = avatarColors.flatMap((color) =>
  avatarShapes.map((shape) => ({ color, shape }))
)

export async function assignAvatar(trx: TransactionClientContract, groupIds: string[] = []) {
  const people = trx.query<Avatar>().from('people').select('color', 'shape')
  if (groupIds.length) {
    people.whereIn('id', trx.from('group_people').whereIn('group_id', groupIds).select('person_id'))
  }
  const colors = new Map(avatarColors.map((color) => [color, 0]))
  const shapes = new Map(avatarShapes.map((shape) => [shape, 0]))
  const occupied = new Set<string>()
  for (const { color, shape } of await people) {
    colors.set(color, colors.get(color)! + 1)
    shapes.set(shape, shapes.get(shape)! + 1)
    occupied.add(`${color}/${shape}`)
  }
  const unused = combinations.filter(({ color, shape }) => !occupied.has(`${color}/${shape}`))
  const candidates = unused.length ? unused : combinations
  const score = ({ color, shape }: Avatar) => {
    const colorUses = colors.get(color)!
    const shapeUses = shapes.get(shape)!
    // Prefer unused values on either axis before comparing the total use.
    return (
      (Number(colorUses > 0) + Number(shapeUses > 0)) * (2 * occupiedPeople + 1) +
      colorUses +
      shapeUses
    )
  }
  const occupiedPeople = [...colors.values()].reduce((total, count) => total + count, 0)
  const minimum = Math.min(...candidates.map(score))
  const best = candidates.filter((candidate) => score(candidate) === minimum)
  return best[randomInt(best.length)]!
}

export function avatarLabels({ i18n }: HttpContext) {
  return {
    color: i18n.t('avatar.color'),
    shape: i18n.t('avatar.shape'),
    colors: Object.fromEntries(avatarColors.map((key) => [key, i18n.t(`avatar.colors.${key}`)])),
    shapes: Object.fromEntries(avatarShapes.map((key) => [key, i18n.t(`avatar.shapes.${key}`)])),
  }
}
