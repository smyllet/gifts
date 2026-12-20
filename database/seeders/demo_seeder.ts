import { randomBytes, randomUUIDv7 } from 'node:crypto'
import { BaseSeeder } from '@adonisjs/lucid/seeders'
import db from '@adonisjs/lucid/services/db'
import { demoPeople } from '#services/demo_account'
import { createInvitation } from '#services/one_time_link_service'
import router from '@adonisjs/core/services/router'
import env from '#start/env'

const demoInvitee = {
  id: '019b3f42-8500-7010-8000-000000000003',
  name: 'Célestambre',
  color: 'rose',
  shape: 'clover',
}

export default class DemoSeeder extends BaseSeeder {
  static environment = ['development']

  async run() {
    router.commit()
    const token = await db.transaction(async (trx) => {
      const adminExists = await trx.from('accounts').where('person_id', demoPeople[0].id).first()
      for (const person of demoPeople) {
        await trx.table('people').insert(person).onConflict('id').ignore()
        await trx
          .table('accounts')
          .insert({
            id: randomUUIDv7(),
            person_id: person.id,
            webauthn_user_id: randomBytes(32).toString('base64url'),
            is_admin: person === demoPeople[0],
          })
          .onConflict('person_id')
          .ignore()
      }
      if (!adminExists) {
        const demoAccount = await trx
          .from('accounts')
          .where('person_id', demoPeople[0].id)
          .select('id')
          .firstOrFail()
        for (const [index, label] of ['Tablette d’Églantelle', 'Ordinateur de démo'].entries()) {
          await trx
            .table('passkeys')
            .insert({
              id: `019b3f42-8500-7010-8000-00000000001${index}`,
              account_id: demoAccount.id,
              credential_id: Buffer.from(`demo-device-${index}`).toString('base64url'),
              public_key: Buffer.alloc(0),
              counter: 0,
              transports: '[]',
              label,
            })
            .onConflict('id')
            .ignore()
        }
      }
      const [person] = await trx.rawQuery<{ id: string }[]>(
        'INSERT INTO people (id, name, color, shape) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING RETURNING id',
        [demoInvitee.id, demoInvitee.name, demoInvitee.color, demoInvitee.shape]
      )
      const unclaimed = {
        id: '019b3f42-8500-7010-8000-000000000004',
        name: 'Saugebrume',
        color: 'sage',
        shape: 'shield',
      }
      await trx.table('people').insert(unclaimed).onConflict('id').ignore()
      const managerDemoGroup = {
        id: '019b3f42-8500-7010-8000-000000000022',
        name: 'Clairière des Aulnes',
        name_key: 'clairière des aulnes',
      }
      const groups = [
        {
          id: '019b3f42-8500-7010-8000-000000000020',
          name: 'Rives de Brume',
          name_key: 'rives de brume',
        },
        managerDemoGroup,
        {
          id: '019b3f42-8500-7010-8000-000000000021',
          name: 'Sentier des Saules',
          name_key: 'sentier des saules',
        },
      ]
      for (const group of groups) {
        const existing = await trx
          .from('groups')
          .where('id', group.id)
          .orWhere('name_key', group.name_key)
          .select('id')
          .first()
        if (existing) continue
        await trx.table('groups').insert(group)
        const members =
          group === managerDemoGroup ? [...demoPeople, unclaimed] : demoPeople.slice(0, 2)
        await trx
          .table('group_people')
          .multiInsert(members.map(({ id }) => ({ group_id: group.id, person_id: id })))
        if (group === managerDemoGroup) {
          for (const [manager, managed] of [
            [demoPeople[1], demoPeople[0]],
            [demoPeople[0], unclaimed],
          ]) {
            await trx
              .table('managers')
              .insert({
                id: randomUUIDv7(),
                manager_person_id: manager.id,
                managed_person_id: managed.id,
              })
              .onConflict(['manager_person_id', 'managed_person_id'])
              .ignore()
          }
        }
      }
      return person ? createInvitation(trx, person.id, false) : null
    })
    if (token) {
      const path = router.urlBuilder.urlFor('invitations.show', { token })
      process.stdout.write(`${new URL(path, env.get('APP_URL')).href}\n`)
    }
  }
}
