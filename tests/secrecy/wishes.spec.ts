import { randomUUIDv7 } from 'node:crypto'
import { mock } from 'node:test'
import { test } from '@japa/runner'
import limiter from '@adonisjs/limiter/services/main'
import db from '@adonisjs/lucid/services/db'
import { makeGroup, makeList, makePerson } from '#tests/helpers/lists'
import { adminPerson, memberPerson, managerApi, managerSession } from '#tests/helpers/managers'
import {
  makeImage,
  makeVariants,
  makeWish,
  picture,
  sendImage,
  variantForm,
  wishForm,
} from '#tests/helpers/wishes'
import { observer, observeTwoWorlds } from './two_worlds.js'

const newIds = () => ({
  list: randomUUIDv7(),
  wish: randomUUIDv7(),
  image: randomUUIDv7(),
  variantImage: randomUUIDv7(),
})

test('Hidden Wishes and images change no Wish, order or image route for a member')
  .with([adminPerson, memberPerson])
  .run(async ({ assert, client }, reader) => {
    await limiter.clear()
    const cookies = await managerSession(client, reader)
    const send = managerApi(client, cookies)
    const recipient = await makePerson('Rosétoile')
    const shared = await makeGroup('Rives', reader.id, recipient)
    const elsewhere = await makeGroup('Ailleurs', recipient)
    const visible = await makeList(recipient, [shared], { name: 'Visible' })
    const seen = await makeWish(visible, 'Théière')
    const own = { list: randomUUIDv7(), first: randomUUIDv7(), second: randomUUIDv7() }
    const hidden = { draft: newIds(), archived: newIds(), elsewhere: newIds() }
    const pictures: string[] = []
    const hide = async (
      ids: ReturnType<typeof newIds>,
      groups: string[],
      options: { archived?: boolean } = {}
    ) => {
      await makeList(recipient, groups, { id: ids.list, name: 'CANARY-LIST', ...options })
      await makeImage(recipient, ids.image)
      await makeImage(recipient, ids.variantImage)
      await makeWish(ids.list, 'CANARY-WISH', {
        id: ids.wish,
        image_id: ids.image,
        note: 'CANARY-NOTE',
        price_cents: 12300,
        is_favorite: true,
      })
      const [variant] = await makeVariants(ids.wish, ['CANARY-ONE', 'CANARY-TWO'])
      await db.from('wish_variants').where('id', variant!).update({ image_id: ids.variantImage })
    }
    mock.timers.enable({ apis: ['Date'], now: new Date() })
    try {
      const worlds = await observeTwoWorlds(
        async (world) => {
          await makeList(reader.id, [shared], { id: own.list, name: 'À moi' })
          await makeWish(own.list, 'Premier', { id: own.first })
          await makeWish(own.list, 'Second', { id: own.second })
          if (world === 'B') {
            await hide(hidden.draft, [])
            await hide(hidden.archived, [shared], { archived: true })
            await hide(hidden.elsewhere, [elsewhere])
          }
          return async () => {
            await db.from('lists').whereNot('id', visible).delete()
            await db.from('images').delete()
            // How many pictures are left to send says what this Account sent, in both worlds.
            await limiter.clear()
          }
        },
        async () => {
          const { observations, inspect } = observer(assert)
          const read = (path: string) => client.get(path).cookies(cookies).accept('html')
          const form = wishForm({ title: 'Changé' })
          for (const page of ['/', `/lists/${visible}`, `/wishes/${seen}`])
            inspect(await read(page), 200)
          for (const { list, wish, image, variantImage } of Object.values(hidden)) {
            inspect(await read(`/wishes/${wish}`), 404)
            inspect(await send('put', `/wishes/${wish}`, form), 404)
            inspect(await send('put', `/wishes/${wish}/favorite`, { isFavorite: true }), 404)
            inspect(await send('put', `/wishes/${wish}/received`, { isReceived: true }), 404)
            inspect(await send('delete', `/wishes/${wish}`), 404)
            inspect(await read(`/lists/${list}/copy`), 404)
            inspect(
              await send('post', `/lists/${list}/copy`, { wishIds: [wish], listId: null }),
              404
            )
            for (const body of [
              { wishIds: [own.first, wish], listId: null },
              { wishIds: [own.first], listId: list },
            ])
              inspect(await send('post', `/lists/${own.list}/copy`, body), 422)
            inspect(await send('post', `/lists/${list}/wishes`, form), 404)
            inspect(await send('put', `/lists/${list}/order`, { wishIds: [wish] }), 404)
            for (const id of [image, variantImage]) {
              inspect(await read(`/images/${id}/400`), 404)
              inspect(await read(`/images/${id}/1200`), 404)
              const claim = wishForm({ imageId: id })
              inspect(await send('put', `/wishes/${own.first}`, claim), 422)
              inspect(await send('post', `/lists/${own.list}/wishes`, claim), 422)
              const claims = wishForm({
                variants: [variantForm('Bleue', { imageId: id }), variantForm('Verte')],
              })
              inspect(await send('put', `/wishes/${own.first}`, claims), 422)
            }
            const mixed = { wishIds: [own.second, own.first, wish] }
            inspect(await send('put', `/lists/${own.list}/order`, mixed), 409)
          }
          inspect(await send('put', `/wishes/${seen}`, form), 403)
          inspect(await send('put', `/wishes/${seen}/favorite`, { isFavorite: true }), 403)
          inspect(await send('put', `/wishes/${seen}/received`, { isReceived: true }), 403)
          inspect(await send('delete', `/wishes/${seen}`), 403)
          inspect(await read(`/lists/${visible}/copy`), 403)
          inspect(
            await send('post', `/lists/${visible}/copy`, { wishIds: [seen], listId: null }),
            403
          )
          inspect(await send('post', `/lists/${visible}/wishes`, form), 403)
          inspect(await send('put', `/lists/${visible}/order`, { wishIds: [seen] }), 403)
          const sent = await sendImage(client, cookies, await picture())
          const imageId = sent.body().id as string
          pictures.push(imageId)
          inspect(sent, 201, imageId)
          inspect(await read(`/images/${imageId}/400`), 200)
          inspect(await send('put', `/wishes/${own.first}`, wishForm({ imageId })), 200)
          inspect(await read(`/images/${imageId}/1200`), 200)
          inspect(await send('put', `/wishes/${own.first}/favorite`, { isFavorite: true }), 200)
          const wishIds = [own.second, own.first]
          inspect(await send('put', `/lists/${own.list}/order`, { wishIds }), 200)
          inspect(await read(`/wishes/${own.first}`), 200, imageId)
          inspect(await read(`/lists/${own.list}`), 200, imageId)
          inspect(await send('put', `/wishes/${own.first}/received`, { isReceived: true }), 200)
          inspect(await read(`/lists/${own.list}/copy`), 200, imageId)
          const copied = await send('post', `/lists/${own.list}/copy`, {
            wishIds: [own.first],
            listId: null,
          })
          const copyId = copied.body().href.split('/').at(-1) as string
          inspect(copied, 201, copyId)
          // The picture they share goes with the last of them.
          inspect(await send('delete', `/lists/${copyId}`), 200)
          inspect(await read(`/lists/${own.list}/copy`), 200, imageId)
          inspect(await send('post', `/lists/${own.list}/wishes`, form), 201)
          inspect(await send('delete', `/wishes/${own.second}`), 200)
          inspect(await send('delete', `/wishes/${own.first}`), 200)
          inspect(await read(`/images/${imageId}/400`), 404, imageId)
          inspect(await read('/'), 200)
          return observations
        }
      )
      assert.lengthOf(new Set(pictures), 2)
      assert.deepEqual(worlds.withoutSecrets, worlds.withSecrets)
    } finally {
      mock.timers.reset()
      await db.from('groups').whereIn('id', [shared, elsewhere]).delete()
      await db.from('people').where('id', recipient).delete()
    }
  })
