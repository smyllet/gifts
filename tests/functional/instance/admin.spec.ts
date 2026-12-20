import { execFileSync } from 'node:child_process'
import { mock } from 'node:test'
import { test } from '@japa/runner'
import limiter from '@adonisjs/limiter/services/main'
import db from '@adonisjs/lucid/services/db'
import type { ApiClient } from '@japa/api-client'
import {
  demoSession,
  makeInvitation,
  sessionCookies,
  withSessionCookies,
} from '#tests/helpers/auth'
import AdminMiddleware from '#middleware/admin_middleware'
import { demoPeople } from '#services/demo_account'
import { avatarColors, avatarShapes } from '../../../inertia/avatar_palette.js'

function api(client: ApiClient, cookies: Record<string, string>) {
  return (method: 'get' | 'post' | 'put' | 'delete', path: string, body = {}) =>
    withSessionCookies(client[method](path), cookies)
      .header('X-CSRF-TOKEN', cookies['XSRF-TOKEN'] ?? '')
      .accept('json')
      .redirects(0)
      .json(body)
}

async function signedIn(client: ApiClient, person = demoPeople[0]) {
  const cookies = sessionCookies(await demoSession(client, person))
  return { ...cookies, ...sessionCookies(await client.get('/').cookies(cookies)) }
}

const first = demoPeople[0]
const second = demoPeople[1]

test.group('Administration', (group) => {
  group.each.setup(async () => {
    await limiter.clear()
    await db.from('people').delete()
    await db.from('sessions').delete()
    await db.from('groups').delete()
    return async () => {
      await db.from('people').delete()
      await db.from('sessions').delete()
      await db.from('groups').delete()
      await limiter.clear()
    }
  })

  test('ADM-15 assigns unused colors and shapes before reusing a combination', async ({
    client,
    assert,
  }) => {
    const admin = api(client, await signedIn(client))
    const created = await admin('post', '/admin/groups', { name: 'Rives' })
    const groupId = created.body().href.split('/').at(-1)
    for (let index = 0; index < 13; index++) {
      const result = await admin('post', '/admin/people', {
        name: `Brumétoile ${index}`,
        groupIds: [groupId],
      })
      result.assertStatus(201)
    }
    const people = await db.from('people').whereNot('id', first.id).orderBy('id')
    assert.equal(new Set(people.slice(0, 12).map(({ color }) => color)).size, 12)
    assert.equal(new Set(people.slice(0, 12).map(({ shape }) => shape)).size, 12)
    assert.equal(new Set(people.map(({ color, shape }) => `${color}/${shape}`)).size, 13)
    const defaults = { color: avatarColors[0], shape: avatarShapes[0] }
    await db.from('people').where('id', first.id).update(defaults)
    execFileSync(process.execPath, ['ace', 'admin:invite', 'Nuagétoile'])
    const invitee = await db.from('people').where('name', 'Nuagétoile').firstOrFail()
    assert.include(
      people.map(({ color }) => color),
      invitee.color
    )
    assert.include(
      people.map(({ shape }) => shape),
      invitee.shape
    )
    assert.notInclude(
      [...people, defaults].map(({ color, shape }) => `${color}/${shape}`),
      `${invitee.color}/${invitee.shape}`
    )
  })

  test('ADM-16 saves independent avatar choices with identical responses for duplicates', async ({
    client,
    assert,
  }) => {
    const admin = api(client, await signedIn(client))
    const member = api(client, await signedIn(client, second))
    const appearance = { name: 'Ondeclaire', color: 'lilac', shape: 'shield' }
    const path = '/admin/people/' + first.id
    const saved = await member('put', '/me', appearance)
    saved.assertStatus(200)
    const changed = await admin('put', path, appearance)
    changed.assertStatus(200)
    const duplicate = await member('put', '/me', { ...appearance, personId: first.id })
    duplicate.assertStatus(200)
    assert.deepEqual(duplicate.body(), saved.body())
    for (const [actor, url, field] of [
      [admin, path, 'shape'],
      [member, '/me', 'color'],
    ] as const) {
      const refused = await actor('put', url, {
        ...appearance,
        [field]: 'unknown',
        name: 'Refused',
      })
      refused.assertStatus(422)
    }
    for (const id of [first.id, second.id]) {
      assert.deepInclude(await db.from('people').where({ id }).firstOrFail(), appearance)
    }
  })

  test('ADM-17 adds memberships atomically from either side', async ({ client, assert }) => {
    const admin = api(client, await signedIn(client))
    await signedIn(client, second)
    const left = await admin('post', '/admin/groups', { name: 'Rives' })
    const right = await admin('post', '/admin/groups', { name: 'Aulnes' })
    const groups = [left, right].map((result) => result.body().href.split('/').at(-1))
    const personPath = '/admin/people/' + first.id + '/groups'
    const groupPath = left.body().href + '/people'
    const missing = '019b3f42-8500-7010-8000-000000000099'
    const before = await db.from('people').where('id', first.id).firstOrFail()
    for (const [path, field, ids] of [
      [groupPath, 'personIds', [first.id, second.id]],
      [personPath, 'groupIds', groups],
    ] as const) {
      for (const [selection, status] of [
        [[], 422],
        [[ids[0], ids[0]], 422],
        [[ids[0], missing], 404],
      ] as const) {
        const refused = await admin('post', path, { [field]: selection })
        refused.assertStatus(status)
        assert.lengthOf(await db.from('group_people').select('*'), 0)
      }
    }
    for (const [path, body] of [
      [groupPath, { personIds: [first.id, second.id] }],
      [personPath, { groupIds: groups }],
    ] as const) {
      const result = await admin('post', path, body)
      result.assertStatus(200)
    }
    assert.lengthOf(await db.from('group_people').select('*'), 3)
    assert.deepEqual(
      await db.from('people').where('id', first.id).select('color', 'shape').first(),
      { color: before.color, shape: before.shape }
    )
  })

  test('ADM-1 refuses a non-Admin on every administration route', async ({ client }) => {
    const member = api(client, await signedIn(client, second))
    const path = '/admin/people/' + first.id
    const groupPath = '/admin/groups/' + first.id
    for (const [method, url] of [
      ['get', '/admin/people'],
      ['post', '/admin/people'],
      ['get', path],
      ['put', path],
      ['delete', path],
      ['post', path + '/link'],
      ['post', path + '/groups'],
      ['delete', path + '/link'],
      ['put', path + '/admin'],
      ['get', '/admin/groups'],
      ['post', '/admin/groups'],
      ['get', groupPath],
      ['put', groupPath],
      ['delete', groupPath],
      ['post', groupPath + '/people'],
      ['delete', groupPath + '/people/' + first.id],
    ] as const) {
      const result = await member(method, url)
      result.assertStatus(403)
      const guest = api(client, sessionCookies(await client.get('/login')))
      const refused = await guest(method, url)
      refused.assertStatus(302)
      refused.assertHeader('location', '/login')
    }
  })

  test('The Person index sends Group names and access badges only to Admins', async ({
    client,
    assert,
  }) => {
    const admin = api(client, await signedIn(client))
    const { id } = await makeInvitation('Brumevive')
    const created = await admin('post', '/admin/groups', { name: 'Rives' })
    await admin('post', created.body().href + '/people', { personIds: [id] })
    const noAccount = await admin('post', '/admin/people', { name: 'Ondeclaire', groupIds: [] })
    await db.table('managers').insert({
      id: 'manager-fixture',
      managed_person_id: noAccount.body().href.split('/').at(-1),
      manager_person_id: first.id,
    })
    const index = (actor: ReturnType<typeof api>) =>
      actor('get', '/admin/people').header('X-Inertia', 'true').header('X-Inertia-Version', '1')
    const response = await index(admin)
    response.assertStatus(200)
    const people = response.body().props.people
    assert.deepInclude(people, {
      name: 'Brumevive',
      color: 'mint',
      shape: 'clover',
      href: '/admin/people/' + id,
      groups: ['Rives'],
      badges: ['pending_invitation', 'unmanaged'],
    })
    assert.deepEqual(people.find((person: { name: string }) => person.name === first.name).badges, [
      'admin_badge',
    ])
    assert.deepEqual(
      people.find((person: { name: string }) => person.name === 'Ondeclaire').badges,
      ['without_account']
    )
    const refused = await index(api(client, await signedIn(client, second)))
    refused.assertStatus(403)
    assert.notInclude(refused.text(), 'Brumevive')
    assert.notInclude(refused.text(), 'Rives')
  })

  test('R25 and R26 distinguish pending and expired Invitations for managed People', async ({
    client,
    assert,
  }) => {
    const admin = api(client, await signedIn(client))
    const { id: pending } = await makeInvitation('Briseclaire')
    const { id: expired } = await makeInvitation('Aubéline')
    await db.table('managers').multiInsert(
      [pending, expired].map((id) => ({
        id: `manager-${id}`,
        managed_person_id: id,
        manager_person_id: first.id,
      }))
    )
    await db
      .from('one_time_links')
      .where('person_id', expired)
      .update({ expires_at: Date.now() - 1 })
    const response = await admin('get', '/admin/people')
      .header('X-Inertia', 'true')
      .header('X-Inertia-Version', '1')
    response.assertStatus(200)
    const people: Array<{ href: string; badges: string[] }> = response.body().props.people
    assert.deepEqual(people.find((person) => person.href.endsWith(pending))?.badges, [
      'pending_invitation',
    ])
    assert.deepEqual(people.find((person) => person.href.endsWith(expired))?.badges, [
      'without_account',
    ])
  })

  test('ADM-2 warns before creating a Person with a similar name', async ({ client, assert }) => {
    const admin = api(client, await signedIn(client))
    const { id } = await makeInvitation('Léa')
    const body = { name: 'l e a', groupIds: [] }
    const warning = await admin('post', '/admin/people', body)
    warning.assertStatus(409)
    assert.equal(warning.body().matches[0].id, id)
    assert.isNull(await db.from('people').where('name', body.name).first())
    const created = await admin('post', '/admin/people', { ...body, confirmed: true })
    created.assertStatus(201)
    assert.exists(await db.from('people').where('name', body.name).first())
  })

  test('ADM-4 issues, replaces and cancels an Invitation', async ({ client, assert }) => {
    const admin = api(client, await signedIn(client))
    const { id } = await makeInvitation('Brumeline')
    const path = '/admin/people/' + id + '/link'
    const issue = async () => {
      const result = await admin('post', path, { kind: 'invitation' })
      result.assertStatus(201)
      assert.isString(result.body().link)
      return new URL(result.body().link).pathname
    }
    const original = await issue()
    const originalPage = await client.get(original)
    originalPage.assertStatus(200)
    const replacement = await issue()
    const invalidated = await client.get(original)
    invalidated.assertStatus(404)
    const replacementPage = await client.get(replacement)
    replacementPage.assertStatus(200)
    const cancelled = await admin('delete', path)
    cancelled.assertStatus(200)
    const cancelledPage = await client.get(replacement)
    cancelledPage.assertStatus(404)
  })

  test('ADM-5 refuses a link of the wrong kind for the Person', async ({ client }) => {
    const admin = api(client, await signedIn(client))
    await signedIn(client, second)
    const { id } = await makeInvitation('Rosélive')
    const invitation = await admin('post', '/admin/people/' + second.id + '/link', {
      kind: 'invitation',
    })
    invitation.assertStatus(409)
    const recovery = await admin('post', '/admin/people/' + id + '/link', { kind: 'recovery' })
    recovery.assertStatus(409)
  })

  test('ADM-6 preserves sessions until the recovery link is used', async ({ client, assert }) => {
    const admin = api(client, await signedIn(client))
    const member = api(client, await signedIn(client, second))
    const response = await admin('post', '/admin/people/' + second.id + '/link', {
      kind: 'recovery',
    })
    response.assertStatus(201)
    assert.include(response.body().link, '/recovery/')
    const accountPage = await member('get', '/me')
    accountPage.assertStatus(200)
    assert.include(accountPage.text(), second.name)
  })

  test('ADM-7 prevents self-removal and serializes simultaneous demotions', async ({
    client,
    assert,
  }) => {
    const admin = api(client, await signedIn(client))
    const own = '/admin/people/' + first.id
    const selfDemotion = await admin('put', own + '/admin', { isAdmin: false })
    selfDemotion.assertStatus(403)
    const selfDeletion = await admin('delete', own, { name: first.name })
    selfDeletion.assertStatus(403)
    const other = api(client, await signedIn(client, second))
    await db.from('accounts').where('person_id', second.id).update({ is_admin: true })
    const bothAuthorized = Promise.withResolvers<void>()
    let authorized = 0
    const authorizedAtContinuation: number[] = []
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
          // Only the real middleware's successful continuation can reach this barrier.
          if (++authorized === 2) bothAuthorized.resolve()
          await bothAuthorized.promise
          authorizedAtContinuation.push(authorized)
          return next()
        })
      }
    )
    try {
      const results = await Promise.all([
        Promise.resolve(
          admin('put', '/admin/people/' + second.id + '/admin', { isAdmin: false })
        ).finally(bothAuthorized.resolve),
        Promise.resolve(other('put', own + '/admin', { isAdmin: false })).finally(
          bothAuthorized.resolve
        ),
      ])
      assert.deepEqual(authorizedAtContinuation, [2, 2])
      assert.deepEqual(results.map((result) => result.status()).sort(), [200, 403])
      assert.lengthOf(await db.from('accounts').where('is_admin', true), 1)
    } finally {
      pause.mock.restore()
    }
  })

  test('ADM-13 enforces case-insensitive Group names', async ({ client }) => {
    const admin = api(client, await signedIn(client))
    const created = await admin('post', '/admin/groups', { name: 'Noël' })
    created.assertStatus(201)
    const duplicate = await admin('post', '/admin/groups', { name: 'NOËL' })
    duplicate.assertStatus(409)
  })

  test('ADM-13 refuses renaming a Group to an existing name with uppercase accents', async ({
    client,
  }) => {
    const admin = api(client, await signedIn(client))
    const existing = await admin('post', '/admin/groups', { name: 'Noël' })
    existing.assertStatus(201)
    const renamedGroup = await admin('post', '/admin/groups', { name: 'Rives' })
    renamedGroup.assertStatus(201)
    const refused = await admin('put', renamedGroup.body().href, { name: 'NOËL' })
    refused.assertStatus(409)
    refused.assertBody({ message: 'Un Groupe porte déjà ce nom.' })
  })

  test('Moi reports that the Person’s name was saved', async ({ client }) => {
    const member = api(client, await signedIn(client, second))
    const renamed = await member('put', '/me', {
      name: 'Lumélande',
      color: second.color,
      shape: second.shape,
    })
    renamed.assertStatus(200)
    renamed.assertBody({ message: 'Nom et avatar enregistrés.' })
  })

  test('Administration removes membership, a Group, and a Person with their Account and sessions', async ({
    client,
    assert,
  }) => {
    const actor = api(client, await signedIn(client))
    const memberCookies = await signedIn(client, second)
    const member = api(client, memberCookies)
    const createdGroup = await actor('post', '/admin/groups', { name: 'Rives fonctionnelles' })
    createdGroup.assertStatus(201)
    const href = createdGroup.body().href
    const add = await actor('post', href + '/people', { personIds: [second.id] })
    add.assertStatus(200)
    const membership = href + '/people/' + second.id
    const removed = await actor('delete', membership)
    removed.assertStatus(200)
    const missing = await actor('delete', membership)
    missing.assertStatus(404)
    const addedAgain = await actor('post', href + '/people', { personIds: [second.id] })
    addedAgain.assertStatus(200)
    const deletedGroup = await actor('delete', href)
    deletedGroup.assertStatus(200)
    const goneGroup = await actor('get', href)
    goneGroup.assertStatus(404)
    const person = '/admin/people/' + second.id
    const wrongName = await actor('delete', person, { name: second.name.toUpperCase() })
    wrongName.assertStatus(409)
    const stillSignedIn = await member('get', '/me')
    stillSignedIn.assertStatus(200)
    const deletedPerson = await actor('delete', person, { name: second.name })
    deletedPerson.assertStatus(200)
    const gonePerson = await actor('get', person)
    gonePerson.assertStatus(404)
    const expired = await member('get', '/me')
    expired.assertHeader('location', '/login')
    assert.isNull(await db.from('sessions').where('id', memberCookies['gifts-session']).first())
    assert.isNull(await db.from('accounts').where('person_id', second.id).first())
  })
})
