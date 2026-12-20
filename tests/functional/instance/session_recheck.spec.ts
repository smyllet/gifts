import { randomBytes } from 'node:crypto'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import type { HttpContext } from '@adonisjs/core/http'
import AccountMiddleware from '#middleware/account_middleware'
import { acceptLink, createLink, findLink } from '#services/one_time_link_service'
import { demoPeople } from '#services/demo_account'
import { demoSession, sessionCookies } from '#tests/helpers/auth'

test.group('Session rechecks', (group) => {
  group.each.setup(async () => {
    await db.from('people').delete()
    await db.from('sessions').delete()
  })

  test('R7 a stale authenticated middleware snapshot cannot update last seen')
    .with(['deleted', 'expired'])
    .run(async ({ assert, client }, reason) => {
      const sessionId = sessionCookies(await demoSession(client))['gifts-session']
      const account = await db.from('accounts').where('person_id', demoPeople[0].id).firstOrFail()
      await db.from('accounts').where('id', account.id).update({ last_seen_at: null })
      const session = db.from('sessions').where('id', sessionId)
      if (reason === 'deleted') await session.delete()
      else await session.update({ expires_at: new Date(0) })
      const ctx = {
        auth: { check: async () => true, user: { id: account.id } },
        session: { sessionId },
      } as unknown as HttpContext
      await new AccountMiddleware().handle(ctx, async () => {})
      const unchanged = await db.from('accounts').where('id', account.id).firstOrFail()
      assert.isNull(unchanged.last_seen_at)
    })

  test('R7 accepting a link with a stale authenticated snapshot leaves it intact')
    .with(['deleted', 'expired'])
    .run(async ({ assert, client }, reason) => {
      const sessionId = sessionCookies(await demoSession(client))['gifts-session']
      const account = await db.from('accounts').where('person_id', demoPeople[0].id).firstOrFail()
      const code = await db.transaction((trx) => createLink(trx, 'device', account.person_id))
      const link = await findLink('device', code)
      assert.exists(link)
      const session = db.from('sessions').where('id', sessionId)
      if (reason === 'deleted') await session.delete()
      else await session.update({ expires_at: new Date(0) })
      const result = await acceptLink(
        'device',
        link!.id,
        account.id,
        { id: randomBytes(32).toString('base64url'), publicKey: new Uint8Array([1]), counter: 0 },
        account.webauthn_user_id,
        'Appareil de démo',
        { sessionId, accountId: account.id }
      )
      assert.equal(result, 'revoked')
      assert.exists(await findLink('device', code))
      assert.lengthOf(await db.from('passkeys').where('account_id', account.id), 0)
    })
})

test('A90 acquires the SQLite write lock before reading the session', async ({
  assert,
  client,
}) => {
  const { default: emitter } = await import('@adonisjs/core/services/emitter')
  const sessionId = sessionCookies(await demoSession(client))['gifts-session']
  const account = await db.from('accounts').where('person_id', demoPeople[0].id).firstOrFail()
  const config = db.getRawConnection('sqlite')!.connection!.config
  const originalDebug = config.debug
  const statements: string[] = []
  const capture = ({ sql }: { sql: string }) => {
    statements.push(sql)
  }
  config.debug = true
  const unsubscribe = emitter.on('db:query', capture)
  try {
    const ctx = {
      auth: { check: async () => true, user: { id: account.id } },
      session: { sessionId },
    } as unknown as HttpContext
    await new AccountMiddleware().handle(ctx, async () => {})
  } finally {
    unsubscribe()
    config.debug = originalDebug
  }
  assert.match(statements[0] ?? '', /^update\b/i)
  assert.match(statements[1] ?? '', /^select .*from .sessions./i)
})
