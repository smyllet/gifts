import { randomBytes } from 'node:crypto'
import db from '@adonisjs/lucid/services/db'
import Account from '#models/account'
import { tokenDigest } from '#services/one_time_link_service'

export const demoPeople = [
  {
    id: '019b3f42-8500-7010-8000-000000000001',
    name: 'Églantelle',
    color: 'lavender',
    shape: 'flower',
  },
  { id: '019b3f42-8500-7010-8000-000000000002', name: 'Orcelin', color: 'sky', shape: 'arch' },
  {
    id: '019b3f42-8500-7010-8000-000000000005',
    name: 'Brumétoile',
    color: 'apricot',
    shape: 'diamond',
  },
  {
    id: '019b3f42-8500-7010-8000-000000000006',
    name: 'Ondéliane',
    color: 'turquoise',
    shape: 'capsule',
  },
]

export async function createDemoLogin(name: string) {
  const person = demoPeople.find((entry) => entry.name === name)
  if (!person) return null
  const account = await Account.findBy('personId', person.id)
  if (!account) return null
  const token = randomBytes(32).toString('base64url')
  await db.table('dev_login_links').insert({
    token_hash: tokenDigest(token),
    account_id: account.id,
    expires_at: Date.now() + 10 * 60 * 1000,
  })
  return token
}
