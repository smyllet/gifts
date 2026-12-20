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
  color: 'mint',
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
        'INSERT INTO people (id, name, color) VALUES (?, ?, ?) ON CONFLICT (id) DO NOTHING RETURNING id',
        [demoInvitee.id, demoInvitee.name, demoInvitee.color]
      )
      return person ? createInvitation(trx, person.id, false) : null
    })
    if (token) {
      const path = router.urlBuilder.urlFor('invitations.show', { token })
      process.stdout.write(`${new URL(path, env.get('APP_URL')).href}\n`)
    }
  }
}
