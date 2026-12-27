import { randomBytes, randomUUIDv7 } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import router from '@adonisjs/core/services/router'
import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database'
import env from '#start/env'
import type { List } from '#services/lists'

export type SharedList = List & { link_id: string }

/** The List a link opens, or nothing: revoked, unknown, malformed or archived, all are alike. */
export function sharedList(client: QueryClientContract, token: string): Promise<SharedList | null> {
  return client
    .query<SharedList>()
    .from('share_links')
    .join('lists', 'lists.id', 'share_links.list_id')
    .where('share_links.token', token)
    .whereNull('lists.archived_at')
    .select(
      'lists.id',
      'lists.person_id',
      'lists.name',
      'lists.occasion_on',
      'lists.archived_at',
      'share_links.id as link_id'
    )
    .first()
}

/** The unique constraint decides between two creations: both keep the same address. */
export async function createShareLink(trx: TransactionClientContract, listId: string) {
  await trx
    .table('share_links')
    .insert({ id: randomUUIDv7(), list_id: listId, token: randomBytes(32).toString('base64url') })
    .onConflict('list_id')
    .ignore()
}

/** What the Recipient and their Managers know of the link. Nobody else learns that it exists. */
export async function shareLink(ctx: HttpContext, client: QueryClientContract, list: List) {
  const row = await client.from('share_links').where('list_id', list.id).select('token').first()
  const url = router.urlBuilder
  const text = (key: string) => ctx.i18n.t(`share.${key}`, { name: list.name })
  return {
    url: url.urlFor('share_links.store', { id: list.id }),
    link: row
      ? new URL(url.urlFor('shared_lists.show', { token: row.token }), env.get('APP_URL')).href
      : null,
    title: text('title'),
    help: text(row ? 'help_on' : 'help_off'),
    create: text('create'),
    copy: text('copy'),
    copied: text('copied'),
    revoke: text('revoke'),
    revokeTitle: text('revoke_title'),
    revokeHelp: text('revoke_help'),
  }
}
