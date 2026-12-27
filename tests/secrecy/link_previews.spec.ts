import crypto from 'node:crypto'
import { syncBuiltinESMExports } from 'node:module'
import { mock } from 'node:test'
import { test } from '@japa/runner'
import limiter from '@adonisjs/limiter/services/main'
import db from '@adonisjs/lucid/services/db'
import { demoPeople } from '#services/demo_account'
import { openLinkSite, productData, shopPage } from '#tests/helpers/link_site'
import { makeGroup, makeList } from '#tests/helpers/lists'
import { adminPerson, managerApi, managerSession, memberPerson } from '#tests/helpers/managers'
import { surpriseForm } from '#tests/helpers/surprises'
import { picture, wishForm } from '#tests/helpers/wishes'
import { observer, observeTwoWorlds, withFrozenClock } from './two_worlds.js'

const author = demoPeople[2]
const link = 'https://boutique.test/theiere'
const secretLink = 'https://boutique.test/CANARY-LINK'
// The recipient asks for the same address in both worlds: only one holds a picture.
const secretImage = '019b3f42-8500-7010-8000-00000000dead'

/** Gives `secretImage` to the picture stored while `run` lasts. */
async function drawingSecretImage<T>(run: () => Promise<T>) {
  const { mock: drawn } = mock.method(crypto, 'randomUUIDv7', () => secretImage)
  syncBuiltinESMExports()
  try {
    return await run()
  } finally {
    drawn.restore()
    syncBuiltinESMExports()
  }
}

test('The links read for a Surprise tell its recipient nothing, whatever they read themselves')
  .with([adminPerson, memberPerson])
  .run(async ({ assert, client }, recipient) => {
    await limiter.clear()
    const cookies = await managerSession(client, recipient)
    const send = managerApi(client, cookies)
    const propose = managerApi(client, await managerSession(client, author))
    const group = await makeGroup('Rives', recipient.id, author.id)
    const list = await makeList(recipient.id, [group], { name: 'Solstice' })
    const photo = await picture()
    const site = await openLinkSite((request, response) => {
      if (request.url === '/photo.jpg') response.end(photo)
      else if (request.url === '/absent') response.writeHead(404).end()
      else {
        const name = request.url === '/theiere' ? 'Théière' : 'CANARY-SURPRISE'
        const offers = { price: '24.50', priceCurrency: 'EUR' }
        response
          .writeHead(200, { 'Content-Type': 'text/html' })
          .end(shopPage(productData({ name, offers, image: '/photo.jpg' })))
      }
    })
    try {
      const worlds = await withFrozenClock(() =>
        observeTwoWorlds(
          async (world) => {
            if (world === 'B') {
              const read = await drawingSecretImage(async () =>
                propose('post', '/link-preview', { url: secretLink })
              )
              read.assertStatus(200)
              const { title, price, image } = read.body()
              assert.equal(image.id, secretImage)
              const form = surpriseForm({ title, price, url: secretLink, imageId: secretImage })
              const proposed = await propose('post', `/lists/${list}/surprises`, {
                ...form,
                authorId: author.id,
                isMine: false,
              })
              proposed.assertStatus(201)
              // The author has no link left to read: the recipient still has all theirs.
              for (let count = 1; count < 30; count++)
                await propose('post', '/link-preview', { url: '' })
              const refused = await propose('post', '/link-preview', { url: link })
              refused.assertStatus(429)
            }
            return async () => {
              await db.from('surprises').delete()
              await db.from('wishes').delete()
              await db.from('images').delete()
              await limiter.clear()
            }
          },
          async (answered) => {
            const { observations, inspect: observe } = observer(assert)
            const inspect = (response: Parameters<typeof observe>[0], expected: number) => {
              observe(response, expected)
              answered()
            }
            const read = (path: string) => client.get(path).cookies(cookies).accept('html')
            const found = await send('post', '/link-preview', { url: link })
            const imageId = found.body().image.id as string
            inspect(found, 200)
            inspect(
              await send('post', '/link-preview', { url: 'https://boutique.test/absent' }),
              422
            )
            for (const size of [400, 1200])
              inspect(await read(`/images/${secretImage}/${size}`), 404)
            const claim = wishForm({ imageId: secretImage })
            inspect(await send('post', `/lists/${list}/wishes`, claim), 422)
            inspect(await send('post', `/lists/${list}/wishes`, wishForm({ imageId })), 201)
            const [{ id: wish }] = await db.from('wishes').select('id')
            inspect(await read('/'), 200)
            inspect(await read(`/lists/${list}`), 200)
            inspect(await read(`/wishes/${wish}`), 200)
            inspect(await read(`/images/${imageId}/400`), 200)
            for (let count = 2; count < 30; count++)
              inspect(await send('post', '/link-preview', { url: '' }), 422)
            inspect(await send('post', '/link-preview', { url: link }), 429)
            return observations
          },
          { fixedDraws: true }
        )
      )
      assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
    } finally {
      await site.close()
      await db.from('groups').where('id', group).delete()
      await db.from('lists').where('id', list).delete()
    }
  })
