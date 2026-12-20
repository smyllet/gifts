import { randomBytes, randomUUIDv7 } from 'node:crypto'
import { mock } from 'node:test'
import AccountMiddleware from '#middleware/account_middleware'
import AdminMiddleware from '#middleware/admin_middleware'
import { test } from '@japa/runner'
import type { ApiRequest } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import {
  makeInvitation,
  postWithSession,
  registration,
  requestOptions,
  sessionCookies,
} from '#tests/helpers/auth'
import {
  adminPerson,
  memberPerson,
  managerApi,
  managerGroup,
  managerRows,
  managerSession,
} from '#tests/helpers/managers'

async function expectStatus(request: ApiRequest, status: number) {
  const result = await request
  result.assertStatus(status)
}

async function expectLogin(request: ApiRequest) {
  const result = await request
  result.assertStatus(302)
  result.assertHeader('location', '/login')
}

async function pageProps(request: ApiRequest) {
  const page = await request
  page.assertStatus(200)
  return page.body().props
}

async function managerIds(personId: string) {
  const rows = await managerRows(personId)
  return rows.map((row) => row.manager_person_id)
}

async function createAccount(personId: string) {
  await db.table('accounts').insert({
    id: randomUUIDv7(),
    person_id: personId,
    webauthn_user_id: randomBytes(32).toString('base64url'),
  })
}

test.group('Managers', (group) => {
  group.each.setup(async () => {
    await limiter.clear()
    await db.from('people').delete()
    await db.from('groups').delete()
    await db.from('sessions').delete()
    return async () => {
      await db.from('people').delete()
      await db.from('groups').delete()
      await db.from('sessions').delete()
      await limiter.clear()
    }
  })

  test('MGR-11 appoints all Managers or returns the highest-priority refusal without writing', async ({
    assert,
    client,
  }) => {
    const admin = managerApi(client, await managerSession(client))
    const member = managerApi(client, await managerSession(client, memberPerson))
    const eligible = await makeInvitation('Solébrume')
    await createAccount(eligible.id)
    const outside = await makeInvitation('Étolune')
    await createAccount(outside.id)
    const without = await makeInvitation('Ombrétoile')
    await managerGroup(memberPerson.id, adminPerson.id, eligible.id, without.id)
    for (const [actor, path, unknown] of [
      [admin, `/admin/people/${memberPerson.id}/managers`, randomUUIDv7()],
      [member, '/me/managers', outside.id],
    ] as const) {
      await expectStatus(actor('post', path, { personIds: [] }), 422)
      await expectStatus(actor('post', path, { personIds: [adminPerson.id, without.id] }), 409)
      await expectStatus(
        actor('post', path, { personIds: [adminPerson.id, without.id, unknown] }),
        404
      )
      assert.deepEqual(await managerIds(memberPerson.id), [])
      await expectStatus(actor('post', path, { personIds: [adminPerson.id, eligible.id] }), 200)
      assert.sameMembers(await managerIds(memberPerson.id), [adminPerson.id, eligible.id])
      await managerRows(memberPerson.id).delete()
    }
  })

  test('MGR-1 only an Admin can appoint for someone else, and invalid appointments are refused', async ({
    assert,
    client,
  }) => {
    const admin = managerApi(client, await managerSession(client))
    const member = managerApi(client, await managerSession(client, memberPerson))
    const guest = managerApi(client, sessionCookies(await client.get('/login')))
    const target = await makeInvitation()
    const withoutAccount = await makeInvitation('Rosétoile')
    await managerGroup(adminPerson.id, memberPerson.id, target.id)
    const path = `/admin/people/${target.id}/managers`
    const choice = { personIds: [memberPerson.id] }
    await expectLogin(guest('post', path, choice))
    await expectStatus(member('post', path, choice), 403)
    const noAccount = await admin('post', path, { personIds: [withoutAccount.id] })
    noAccount.assertStatus(409)
    noAccount.assertBodyContains({ message: 'Cette Personne doit avoir un Compte.' })
    assert.lengthOf(await managerRows(target.id), 0)
    const self = await admin('post', `/admin/people/${adminPerson.id}/managers`, {
      personIds: [adminPerson.id],
    })
    self.assertStatus(409)
    self.assertBodyContains({ message: 'Tu ne peux pas être ton propre Manager.' })
    assert.lengthOf(await managerRows(adminPerson.id), 0)
    await expectStatus(admin('post', path, choice), 200)
    await expectStatus(admin('post', path, choice), 409)
    await expectStatus(member('post', path, { personIds: [adminPerson.id] }), 403)
    await expectLogin(guest('post', '/me/managers', choice))
    await expectStatus(member('post', '/me/managers', choice), 409)
    await expectStatus(
      member('post', '/me/managers', { personIds: [adminPerson.id], managedPersonId: target.id }),
      200
    )
    assert.deepEqual(await managerIds(target.id), [memberPerson.id])
    assert.deepEqual(await managerIds(memberPerson.id), [adminPerson.id])
  })

  test('MGR-4 Moi shows the current Managers and updates after adding and removing one', async ({
    assert,
    client,
  }) => {
    await managerSession(client)
    const cookies = await managerSession(client, memberPerson)
    const member = managerApi(client, cookies)
    await managerGroup(adminPerson.id, memberPerson.id)
    const moi = () =>
      client
        .get('/me')
        .cookies(cookies)
        .header('X-Inertia', 'true')
        .header('X-Inertia-Version', '1')
    await expectStatus(member('post', '/me/managers', { personIds: [adminPerson.id] }), 200)
    const current = await pageProps(moi())
    assert.deepEqual(
      current.managers.map((row: { name: string }) => row.name),
      [adminPerson.name]
    )
    await expectStatus(member('delete', `/me/managers/${adminPerson.id}`), 200)
    const afterRemoval = await pageProps(moi())
    assert.deepEqual(afterRemoval.managers, [])
  })

  test('MGR-6 accepting an Invitation preserves the Managers and shows them in Moi', async ({
    assert,
    client,
  }) => {
    const admin = managerApi(client, await managerSession(client))
    const target = await makeInvitation()
    await expectStatus(
      admin('post', `/admin/people/${target.id}/managers`, { personIds: [adminPerson.id] }),
      200
    )
    const cookies = sessionCookies(await client.get(`/invitation/${target.token}`))
    const path = `/link/invitation/${target.token}`
    const options = await requestOptions(client, path, cookies)
    options.assertStatus(200)
    const accepted = await postWithSession(
      client,
      path,
      cookies,
      registration(options.body().challenge)
    )
    accepted.assertStatus(200)
    const page = await client
      .get('/me')
      .cookies(sessionCookies(accepted))
      .header('X-Inertia', 'true')
      .header('X-Inertia-Version', '1')
    assert.deepEqual(
      page.body().props.managers.map((row: { name: string }) => row.name),
      [adminPerson.name]
    )
    assert.lengthOf(await managerRows(target.id), 1)
  })

  test('MGR-7 a Manager can resign only their own relationship', async ({ assert, client }) => {
    const admin = managerApi(client, await managerSession(client))
    const cookies = await managerSession(client, memberPerson)
    const member = managerApi(client, cookies)
    const guest = managerApi(client, sessionCookies(await client.get('/login')))
    const target = await makeInvitation()
    const path = `/admin/people/${target.id}/managers`
    for (const personId of [adminPerson.id, memberPerson.id]) {
      await expectStatus(admin('post', path, { personIds: [personId] }), 200)
    }
    const moi = await client
      .get('/me')
      .cookies(cookies)
      .header('X-Inertia', 'true')
      .header('X-Inertia-Version', '1')
    assert.deepEqual(
      moi.body().props.managedPeople.map((row: { name: string }) => row.name),
      ['Azélune']
    )
    await expectLogin(guest('delete', `/me/managed/${target.id}`))
    await expectLogin(guest('delete', `/me/managers/${adminPerson.id}`))
    await expectLogin(guest('delete', `${path}/${adminPerson.id}`))
    await expectStatus(member('delete', `${path}/${adminPerson.id}`), 403)
    await expectStatus(member('delete', `/me/managers/${adminPerson.id}`), 404)
    await expectStatus(admin('delete', `/me/managers/${memberPerson.id}`), 404)
    await expectStatus(
      member('delete', `/me/managed/${target.id}`, { managerId: adminPerson.id }),
      200
    )
    await expectStatus(member('delete', `/me/managed/${target.id}`), 404)
    assert.deepEqual(await managerIds(target.id), [adminPerson.id])
    await expectStatus(admin('delete', `${path}/${adminPerson.id}`), 200)
    assert.lengthOf(await managerRows(target.id), 0)
  })

  test('MGR-8 deleting a Manager leaves the managed Person intact', async ({ assert, client }) => {
    const admin = managerApi(client, await managerSession(client))
    await managerSession(client, memberPerson)
    const target = await makeInvitation()
    await expectStatus(
      admin('post', `/admin/people/${target.id}/managers`, { personIds: [memberPerson.id] }),
      200
    )
    const before = await db.from('people').where('id', target.id).firstOrFail()
    await expectStatus(
      admin('delete', `/admin/people/${memberPerson.id}`, { name: memberPerson.name }),
      200
    )
    assert.deepEqual(await db.from('people').where('id', target.id).first(), before)
    assert.lengthOf(await managerRows(target.id), 0)
  })

  test('MGR-9 Moi offers only eligible people and conceals people outside common Groups', async ({
    assert,
    client,
  }) => {
    await managerSession(client)
    const cookies = await managerSession(client, memberPerson)
    const member = managerApi(client, cookies)
    const target = await makeInvitation()
    const outsider = { id: randomUUIDv7(), name: 'Rosétoile', color: 'mint' }
    await db.table('people').insert(outsider)
    await createAccount(outsider.id)
    await managerGroup(adminPerson.id, memberPerson.id, target.id)
    await managerGroup(outsider.id)
    const moi = () =>
      client
        .get('/me')
        .cookies(cookies)
        .header('X-Inertia', 'true')
        .header('X-Inertia-Version', '1')
    const { managerChoices: choices, managerLabels } = await pageProps(moi())
    assert.deepEqual(
      choices.map((row: { id: string }) => row.id),
      [adminPerson.id]
    )
    assert.equal(
      managerLabels.add_help,
      'Un Manager peut modifier tes listes, voir les listes que tu vois et ce que tu offres, et réserver en ton nom.'
    )
    const unknown = await member('post', '/me/managers', { personIds: [randomUUIDv7()] })
    const outside = await member('post', '/me/managers', { personIds: [outsider.id] })
    outside.assertStatus(404)
    unknown.assertStatus(404)
    assert.deepEqual(outside.body(), unknown.body())
    await expectStatus(member('post', '/me/managers', { personIds: [target.id] }), 409)
    await expectStatus(member('post', '/me/managers', { personIds: [adminPerson.id] }), 200)
    const afterAppointment = await pageProps(moi())
    assert.deepEqual(afterAppointment.managerChoices, [])
  })

  test('Simultaneous appointments leave one relationship and refuse one request', async ({
    assert,
    client,
  }) => {
    const admin = managerApi(client, await managerSession(client))
    const other = managerApi(client, await managerSession(client))
    await managerSession(client, memberPerson)
    const target = await makeInvitation()
    const path = `/admin/people/${target.id}/managers`
    const body = { personIds: [memberPerson.id] }
    const bothAuthorized = Promise.withResolvers<void>()
    let authorized = 0
    const handle = AdminMiddleware.prototype.handle
    const pause = mock.method(
      AdminMiddleware.prototype,
      'handle',
      function (
        this: AdminMiddleware,
        ctx: Parameters<AdminMiddleware['handle']>[0],
        next: Parameters<AdminMiddleware['handle']>[1]
      ) {
        return handle.call(this, ctx, async () => {
          if (++authorized === 2) bothAuthorized.resolve()
          await bothAuthorized.promise
          return next()
        })
      }
    )
    try {
      const results = await Promise.all([
        Promise.resolve(admin('post', path, body)).finally(bothAuthorized.resolve),
        Promise.resolve(other('post', path, body)).finally(bothAuthorized.resolve),
      ])
      assert.equal(authorized, 2)
      assert.sameMembers(
        results.map((result) => result.status()),
        [200, 409]
      )
    } finally {
      pause.mock.restore()
    }
    assert.lengthOf(await managerRows(target.id), 1)
    await assert.rejects(
      () =>
        db.table('managers').insert({
          id: randomUUIDv7(),
          managed_person_id: target.id,
          manager_person_id: memberPerson.id,
        }),
      /UNIQUE constraint failed/
    )
  })

  test('Appointment revalidates the Admin after middleware authorization', async ({
    assert,
    client,
  }) => {
    const admin = managerApi(client, await managerSession(client))
    await managerSession(client, memberPerson)
    const target = await makeInvitation()
    const handle = AdminMiddleware.prototype.handle
    const demote = mock.method(
      AdminMiddleware.prototype,
      'handle',
      function (
        this: AdminMiddleware,
        ctx: Parameters<AdminMiddleware['handle']>[0],
        next: Parameters<AdminMiddleware['handle']>[1]
      ) {
        return handle.call(this, ctx, async () => {
          await db.from('accounts').where('person_id', adminPerson.id).update({ is_admin: false })
          return next()
        })
      }
    )
    try {
      const refused = await admin('post', `/admin/people/${target.id}/managers`, {
        personIds: [memberPerson.id],
      })
      refused.assertStatus(403)
    } finally {
      demote.mock.restore()
    }
    assert.lengthOf(await managerRows(target.id), 0)
  })

  test('Appointment revalidates the session and the candidate after authentication')
    .with(['session', 'group', 'account'])
    .run(async ({ assert, client }, reason) => {
      await managerSession(client)
      const cookies = await managerSession(client, memberPerson)
      const member = managerApi(client, cookies)
      const groupId = await managerGroup(adminPerson.id, memberPerson.id)
      const handle = AccountMiddleware.prototype.handle
      const revoke = mock.method(
        AccountMiddleware.prototype,
        'handle',
        function (
          this: AccountMiddleware,
          ctx: Parameters<AccountMiddleware['handle']>[0],
          next: Parameters<AccountMiddleware['handle']>[1]
        ) {
          return handle.call(this, ctx, async () => {
            if (reason === 'session')
              await db.from('sessions').where('id', ctx.session.sessionId).delete()
            if (reason === 'group')
              await db
                .from('group_people')
                .where({ group_id: groupId, person_id: adminPerson.id })
                .delete()
            if (reason === 'account')
              await db.from('accounts').where('person_id', adminPerson.id).delete()
            return next()
          })
        }
      )
      try {
        const refused = await member('post', '/me/managers', { personIds: [adminPerson.id] })
        refused.assertStatus({ session: 401, group: 404, account: 409 }[reason]!)
      } finally {
        revoke.mock.restore()
      }
      assert.lengthOf(await managerRows(memberPerson.id), 0)
    })

  test('The administration warning depends on the number of Managers and the presence of an Account', async ({
    assert,
    client,
  }) => {
    const cookies = await managerSession(client)
    const admin = managerApi(client, cookies)
    await managerSession(client, memberPerson)
    const target = await makeInvitation()
    const page = () =>
      client
        .get(`/admin/people/${target.id}`)
        .cookies(cookies)
        .header('X-Inertia', 'true')
        .header('X-Inertia-Version', '1')
    const path = `/admin/people/${target.id}/managers`
    const initial = await pageProps(page())
    assert.deepEqual(initial.badges, ['pending_invitation', 'unmanaged'])
    await expectStatus(admin('post', path, { personIds: [adminPerson.id] }), 200)
    const single = await pageProps(page())
    assert.deepEqual(single.badges, ['pending_invitation'])
    assert.equal(
      single.managerWarning,
      "Tu gères Azélune sans personne d'autre. Si Azélune veut t'offrir quelque chose, personne ne pourra l'enregistrer. Demande à un admin d'ajouter quelqu'un."
    )
    await expectStatus(admin('post', path, { personIds: [memberPerson.id] }), 200)
    const twoManagers = await pageProps(page())
    assert.isNull(twoManagers.managerWarning)
    await expectStatus(admin('delete', `${path}/${memberPerson.id}`), 200)
    await createAccount(target.id)
    const withAccount = await pageProps(page())
    assert.isNull(withAccount.managerWarning)
  })
})
