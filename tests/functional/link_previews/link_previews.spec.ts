import { mock } from 'node:test'
import { brotliCompressSync, deflateSync, gzipSync } from 'node:zlib'
import { test } from '@japa/runner'
import drive from '@adonisjs/drive/services/main'
import db from '@adonisjs/lucid/services/db'
import sharp from 'sharp'
import { demoPeople } from '#services/demo_account'
import { deleteUnusedImages } from '#services/images'
import { sessionCookies } from '#tests/helpers/auth'
import { enterNeutralView } from '#tests/helpers/browser'
import { makeGroup, makeList } from '#tests/helpers/lists'
import {
  clearPreviews,
  current,
  failure,
  link,
  logged,
  open,
  shop,
  signIn,
} from '#tests/helpers/link_previews'
import { productData, shopPage, siteAddress } from '#tests/helpers/link_site'
import { managerApi } from '#tests/helpers/managers'
import { imageStatus, picture, wishForm } from '#tests/helpers/wishes'
import { emptyFields, fillEmpty } from '../../../inertia/composables/wish_fields.js'

const [, lea, paul] = demoPeople
const mebibyte = 1024 * 1024

async function storedFiles() {
  const { objects } = await drive.use().listAll('images', { recursive: true })
  return [...objects].filter((object) => object.isFile).map((object) => object.name)
}

test.group('Link preview', (group) => {
  group.each.setup(() => clearPreviews())

  test('PRE-1 the structured data of a product give its title, its price in euros and its picture', async ({
    assert,
    client,
  }) => {
    await open(
      shop(
        productData({
          name: 'Théière en céramique',
          image: ['/photo.jpg'],
          offers: { '@type': 'Offer', 'price': '42.50', 'priceCurrency': 'EUR' },
        }) +
          '<meta property="og:title" content="Boutique : théière"><title>Boutique</title>' +
          '<meta property="og:image" content="/autre.jpg">',
        await picture(1600, 800)
      )
    )
    const { cookies, preview } = await signIn(client, lea)
    const response = await preview(link)
    response.assertStatus(200)
    const { image } = response.body()
    assert.deepEqual(response.body(), {
      title: 'Théière en céramique',
      price: '42,50',
      image: { id: image.id, url: `/images/${image.id}/400` },
    })
    assert.deepEqual(
      current.site!.requests.map(({ url }) => url),
      ['/theiere?ref=canary-query', '/photo.jpg']
    )
    const stored = await db.from('images').where('id', image.id).firstOrFail()
    assert.include(stored, { uploaded_by_id: lea.id, attached_at: null, width: 1200, height: 600 })
    assert.equal(await imageStatus(client, cookies, image.id), 200)
  })

  test('PRE-1 without structured data, Open Graph gives them')
    .with([
      { currency: 'EUR', price: '1299' },
      { currency: 'USD', price: '' },
    ])
    .run(async ({ assert, client }, { currency, price }) => {
      await open(
        shop(
          '<title>Boutique</title><meta property="og:title" content="Théière &amp; tasses">' +
            '<meta property="og:image" content="https://images.test/photo.jpg">' +
            '<meta property="product:price:amount" content="1299.00">' +
            `<meta property="product:price:currency" content="${currency}">`,
          await picture()
        )
      )
      const { preview } = await signIn(client, lea)
      const response = await preview(link)
      response.assertStatus(200)
      assert.include(response.body(), { title: 'Théière & tasses', price })
      assert.isString(response.body().image.id)
      assert.deepEqual(current.site!.lookups, ['boutique.test', 'images.test'])
    })

  test('PRE-1 a price of Open Graph is read with its own currency, or not at all')
    .with([
      { tags: { 'product:price:currency': 'EUR', 'og:price:amount': '12.00' }, price: '' },
      { tags: { 'og:price:currency': 'EUR', 'product:price:amount': '12.00' }, price: '' },
      {
        tags: {
          'product:price:currency': 'EUR',
          'og:price:amount': '12.00',
          'og:price:currency': 'USD',
        },
        price: '',
      },
      {
        tags: {
          'product:price:amount': '15.00',
          'product:price:currency': 'USD',
          'og:price:amount': '12.00',
          'og:price:currency': 'EUR',
        },
        price: '12',
      },
      {
        tags: {
          'og:price:amount': '12.00',
          'og:price:currency': 'EUR',
          'product:price:amount': '15.00',
          'product:price:currency': 'EUR',
        },
        price: '15',
      },
    ])
    .run(async ({ assert, client }, { tags, price }) => {
      const metas = Object.entries(tags).map(
        ([property, content]) => `<meta property="${property}" content="${content}">`
      )
      await open(shop(`<title>Théière</title>${metas.join('')}`))
      const { preview } = await signIn(client, lea)
      const response = await preview(link)
      response.assertStatus(200)
      assert.deepEqual(response.body(), { title: 'Théière', price, image: null })
    })

  test('PRE-1 a price given in several currencies is not guessed', async ({ assert, client }) => {
    const price = (amount: string, currency: string) =>
      `<meta property="product:price:amount" content="${amount}">` +
      `<meta property="product:price:currency" content="${currency}">`
    await open(shop(`<title>Théière</title>${price('15.00', 'USD')}${price('12.00', 'EUR')}`))
    const { preview } = await signIn(client, lea)
    const response = await preview(link)
    response.assertStatus(200)
    assert.equal(response.body().price, '')
  })

  test('PRE-1 a price in structured data keeps its own currency too', async ({
    assert,
    client,
  }) => {
    await open(
      shop(
        productData({
          name: 'Théière',
          offers: [
            { price: '50' },
            { priceCurrency: 'EUR', priceSpecification: { price: '45', priceCurrency: 'USD' } },
          ],
        })
      )
    )
    const { preview } = await signIn(client, lea)
    const response = await preview(link)
    response.assertStatus(200)
    assert.equal(response.body().price, '')
  })

  test('PRE-1 without either, the title of the page is all there is', async ({
    assert,
    client,
  }) => {
    await open(shop('<title>\n  Théière   bleue\n</title>'))
    const { preview } = await signIn(client, lea)
    const response = await preview('boutique.test/theiere')
    response.assertStatus(200)
    assert.deepEqual(response.body(), { title: 'Théière bleue', price: '', image: null })
  })

  test('PRE-1 a product is found in the shapes shops give it')
    .with([
      {
        shape: 'graph',
        data: {
          '@graph': [
            { '@type': 'WebSite', 'name': 'Boutique' },
            {
              '@type': ['Product', 'Thing'],
              'name': 'Théière',
              'offers': [
                { price: 50, priceCurrency: 'USD' },
                { price: 45.9, priceCurrency: 'EUR' },
              ],
            },
          ],
        },
        price: '45,90',
      },
      {
        shape: 'range',
        data: [
          {
            '@type': 'https://schema.org/Product',
            'name': 'Théière',
            'offers': { '@type': 'AggregateOffer', 'lowPrice': '30', 'priceCurrency': 'EUR' },
          },
        ],
        price: '30',
      },
      {
        shape: 'specification',
        data: {
          '@type': 'Product',
          'name': 'Théière',
          'offers': { priceSpecification: [{ price: '12.00', priceCurrency: 'EUR' }] },
        },
        price: '12',
      },
      {
        shape: 'dollars',
        data: {
          '@type': 'Product',
          'name': 'Théière',
          'offers': { price: 50, priceCurrency: 'USD' },
        },
        price: '',
      },
    ])
    .run(async ({ assert, client }, { data, price }) => {
      await open(
        shop(
          '<script type="application/ld+json">{ broken</script>' +
            `<script type="application/ld+json">${JSON.stringify(data)}</script>`
        )
      )
      const { preview } = await signIn(client, lea)
      const response = await preview(link)
      response.assertStatus(200)
      assert.deepEqual(response.body(), { title: 'Théière', price, image: null })
    })

  test('What a page says is cleaned like a typed text', async ({ assert, client }) => {
    const long = `${'é'.repeat(139)}🫖🫖`
    const read = async (head: string) => {
      await open(shop(head))
      const response = await preview(link)
      response.assertStatus(200)
      return response.body()
    }
    const { preview } = await signIn(client, lea)
    const product = await read(
      productData({
        name: '<b>Théière</b> &eacute;maill&eacute;e\n<img src=x onerror=alert(1)>',
        offers: { price: '9999999', priceCurrency: 'EUR' },
      })
    )
    assert.deepEqual(product, { title: 'Théière émaillée', price: '', image: null })
    const cut = await read(`<meta property="og:title" content="${long}">`)
    assert.equal(cut.title, `${'é'.repeat(139)}🫖`)
    // An invisible title is none: the next source gives it.
    const next = await read(productData({ name: '\u200b' }) + '<title>Théière</title>')
    assert.equal(next.title, 'Théière')
  })

  test('A page is read in its own encoding, compressed or not')
    .with([
      { encoding: 'gzip', compress: gzipSync },
      { encoding: 'br', compress: brotliCompressSync },
      { encoding: 'deflate', compress: deflateSync },
      { encoding: 'identity', compress: (content: Buffer) => content },
    ])
    .run(async ({ assert, client }, { encoding, compress }) => {
      const page = Buffer.from('<title>Théière émaillée</title>', 'latin1')
      await open((_request, response) =>
        response
          .writeHead(200, {
            'Content-Type': 'text/html; charset=ISO-8859-1',
            'Content-Encoding': encoding,
          })
          .end(compress(page))
      )
      const { preview } = await signIn(client, lea)
      const response = await preview(link)
      response.assertStatus(200)
      assert.equal(response.body().title, 'Théière émaillée')
    })

  test('A page of almost 5 MB is read', async ({ assert, client }) => {
    const padding = ' '.repeat(5 * mebibyte - 1000)
    await open(shop(`${padding}<title>Théière</title>`))
    const { preview } = await signIn(client, lea)
    const response = await preview(link)
    response.assertStatus(200)
    assert.equal(response.body().title, 'Théière')
  })

  test('PRE-2 what a link says fills the empty fields only')
    .with([
      { typed: {}, filled: ['title', 'price', 'image'] },
      { typed: { title: 'Mon titre' }, filled: ['price', 'image'] },
      { typed: { price: '12' }, filled: ['title', 'image'] },
      { typed: { image: { id: 'mine', url: '/images/mine/400' } }, filled: ['title', 'price'] },
      {
        typed: { title: 'Mon titre', price: '12', image: { id: 'mine', url: '/images/mine/400' } },
        filled: [],
      },
    ])
    .run(async ({ assert, client }, { typed, filled }) => {
      await open(
        shop(
          productData({
            name: 'Théière',
            image: '/photo.jpg',
            offers: { price: '42.50', priceCurrency: 'EUR' },
          }),
          await picture()
        )
      )
      const { preview } = await signIn(client, lea)
      const response = await preview(link)
      response.assertStatus(200)
      const found = response.body()
      const before = { title: '', ...emptyFields(), url: link, ...typed }
      const fields = { ...before }
      assert.equal(fillEmpty(fields, 'title', found, 200), filled.length > 0)
      const expected = Object.fromEntries(filled.map((name) => [name, found[name]]))
      assert.deepEqual(fields, { ...before, ...expected })
    })

  test('PRE-3 an address that is not a public site is refused before any connection')
    .with([
      'https://127.0.0.1/',
      'https://127.8.9.10/',
      'https://0.0.0.0/',
      'https://[::]/',
      'https://localhost/',
      'https://localhost./',
      'https://10.1.2.3/',
      'https://172.16.0.1/',
      'https://172.31.255.254/',
      'https://192.168.1.1/',
      'https://169.254.169.254/latest/meta-data/',
      'https://100.64.0.1/',
      'https://100.127.255.254/',
      'https://192.0.0.8/',
      'https://192.0.2.1/',
      'https://198.18.0.1/',
      'https://198.51.100.1/',
      'https://203.0.113.1/',
      'https://224.0.0.1/',
      'https://240.0.0.1/',
      'https://255.255.255.255/',
      'https://[::1]/',
      'https://[fc00::1]/',
      'https://[fdff::1]/',
      'https://[fe80::1]/',
      'https://[febf::1]/',
      'https://[ff02::1]/',
      'https://[::ffff:127.0.0.1]/',
      'https://[::ffff:7f00:1]/',
      'https://[::ffff:93.184.215.14]/',
      'https://[::127.0.0.1]/',
      'https://[64:ff9b::7f00:1]/',
      'https://[2002:7f00:1::]/',
      'https://[2001::1]/',
      'https://[2001:db8::1]/',
      'https://2130706433/',
      'https://0x7f000001/',
      'https://0x7f.1/',
      'https://0177.0.0.1/',
      'https://127.1/',
      'https://interne.test/',
      'https://melange.test/',
      'https://interne6.test/',
      'https://inclus.test/',
      'https://vide.test/',
      'https://absent.test/',
      'https://boutique.test:8443/',
      'https://boutique.test:80/',
      'boutique.test:22/',
      'http://boutique.test/',
      'http://boutique.test:443/',
      'ftp://boutique.test/',
      'file:///etc/passwd',
      'data:text/html,<title>Théière</title>',
      'https://lea@boutique.test/',
      'https://lea:secret@boutique.test/',
      'https://',
      '',
      null,
      ['https://boutique.test/'],
    ])
    .run(async ({ assert, client }, refused) => {
      await open(shop('<title>Théière</title>'), {
        hosts: {
          'localhost': () => ['127.0.0.1', '::1'],
          'localhost.': () => ['127.0.0.1', '::1'],
          'interne.test': () => ['192.168.1.20'],
          'melange.test': () => [siteAddress, '10.0.0.5'],
          'interne6.test': () => [siteAddress, 'fd00::5'],
          'inclus.test': () => ['::ffff:10.0.0.5'],
          'vide.test': () => [],
          'absent.test': async () => {
            throw new Error('ENOTFOUND')
          },
        },
      })
      const { preview } = await signIn(client, lea)
      const response = await preview(refused)
      response.assertStatus(422)
      assert.deepEqual(response.body(), failure)
      assert.deepEqual(current.site!.connections, [])
      assert.lengthOf(current.site!.requests, 0)
    })

  test('PRE-3 a name is refused as soon as one of its addresses is not public')
    .with([
      '0.0.0.0',
      '10.0.0.1',
      '100.64.0.1',
      '100.127.255.255',
      '127.0.0.1',
      '169.254.169.254',
      '172.16.0.1',
      '172.31.255.255',
      '192.0.0.8',
      '192.0.2.1',
      '192.88.99.1',
      '192.168.0.1',
      '198.18.0.1',
      '198.19.255.255',
      '198.51.100.1',
      '203.0.113.1',
      '224.0.0.1',
      '239.255.255.255',
      '240.0.0.1',
      '255.255.255.255',
      '::',
      '::1',
      '::127.0.0.1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '::ffff:93.184.215.14',
      '64:ff9b::7f00:1',
      '64:ff9b:1::1',
      '100::1',
      '2001::7f00:1',
      '2001:db8::1',
      '2002:7f00:1::',
      '3fff::1',
      '5f00::1',
      'fc00::1',
      'fdff::1',
      'fe80::1',
      'fe80::1%eth0',
      'febf::1',
      'fec0::1',
      'ff02::1',
      'not an address',
    ])
    .run(async ({ assert, client }, address) => {
      await open(shop('<title>Théière</title>'), {
        hosts: { 'double.test': () => [siteAddress, address] },
      })
      const { preview } = await signIn(client, lea)
      const response = await preview('https://double.test/')
      response.assertStatus(422)
      assert.deepEqual(response.body(), failure)
      assert.deepEqual(current.site!.lookups, ['double.test'])
      assert.deepEqual(current.site!.connections, [])
    })

  test('PRE-3 a local name is refused before it is looked up: {$self}')
    .with([
      'localhost',
      'localhost.',
      'boutique.localhost',
      'LOCALHOST',
      'routeur',
      'routeur.local',
      'routeur.lan.',
      'routeur.home.arpa',
      'metadata.google.internal',
      'intranet.corp',
      '127.0.0.1',
      '127.0.0.1.',
      '2130706433',
      '0x7f000001',
      '0177.0.0.1',
      '127.1',
      '[::1]',
      '[::ffff:127.0.0.1]',
    ])
    .run(async ({ assert, client }, name) => {
      const address = `https://${name}/photo.jpg`
      const page = shop(`<title>Théière</title><meta property="og:image" content="${address}">`)
      const { preview } = await signIn(client, lea)
      for (const from of ['typed', 'redirection', 'picture']) {
        // The resolver gives a public address for any name.
        const site = await open((request, response) => {
          if (from === 'redirection') response.writeHead(302, { Location: address }).end()
          else page(request, response)
        })
        const response = await preview(from === 'typed' ? address : link)
        assert.equal(response.status(), 422, from)
        assert.deepEqual(response.body(), failure)
        const visited = from === 'typed' ? [] : [siteAddress]
        assert.deepEqual(site.connections, visited, from)
        assert.lengthOf(site.lookups, visited.length, from)
      }
    })

  test('A public address of either family is visited, IPv4 first')
    .with([
      { addresses: ['100.128.0.1'], chosen: '100.128.0.1' },
      { addresses: ['172.32.0.1'], chosen: '172.32.0.1' },
      { addresses: ['2606:4700::1111'], chosen: '2606:4700::1111' },
      { addresses: ['2001:200::1', '9.9.9.9'], chosen: '9.9.9.9' },
    ])
    .run(async ({ assert, client }, { addresses, chosen }) => {
      await open(shop('<title>Théière</title>'), { hosts: { 'boutique.test': () => addresses } })
      const { preview } = await signIn(client, lea)
      const response = await preview(link)
      response.assertStatus(200)
      assert.deepEqual(current.site!.connections, [chosen])
    })

  test('PRE-3 the picture of a page follows the same rules')
    .with([
      'http://images.test/photo.jpg',
      'https://images.test:8443/photo.jpg',
      'https://lea@images.test/photo.jpg',
      'https://192.168.1.1/photo.jpg',
      'https://interne.test/photo.jpg',
      'data:image/png;base64,iVBORw0KGgo=',
    ])
    .run(async ({ assert, client }, image) => {
      await open(
        shop(
          `<title>Théière</title><meta property="og:image" content="${image}">`,
          await picture()
        ),
        { hosts: { 'interne.test': () => ['192.168.1.20'] } }
      )
      const { preview } = await signIn(client, lea)
      const response = await preview(link)
      response.assertStatus(422)
      assert.deepEqual(response.body(), failure)
      assert.deepEqual(current.site!.connections, [siteAddress])
      assert.lengthOf(current.site!.requests, 1)
    })

  test('PRE-4 a redirection is followed three times at most, each one checked')
    .with([
      { to: 'https://127.0.0.1/', visited: 1 },
      { to: 'https://interne.test/', visited: 1 },
      { to: 'http://boutique.test/', visited: 1 },
      { to: 'https://boutique.test:8443/', visited: 1 },
      { to: 'https://lea:secret@boutique.test/', visited: 1 },
      { to: 'https://[', visited: 1 },
      { to: '/encore', visited: 4 },
    ])
    .run(async ({ assert, client }, { to, visited }) => {
      await open((_request, response) => response.writeHead(302, { Location: to }).end(), {
        hosts: { 'interne.test': () => ['192.168.1.20'] },
      })
      const { preview } = await signIn(client, lea)
      const response = await preview(link)
      response.assertStatus(422)
      assert.deepEqual(response.body(), failure)
      assert.lengthOf(current.site!.connections, visited)
      assert.lengthOf(current.site!.requests, visited)
    })

  test('PRE-4 three redirections lead to the page, and its picture is found from there', async ({
    assert,
    client,
  }) => {
    const photo = await picture()
    await open((request, response) => {
      const next: Record<string, string> = {
        '/theiere?ref=canary-query': '/un',
        '/un': 'https://images.test/deux',
        '/deux': '/dossier/trois',
      }
      const location = next[request.url!]
      if (location)
        response.writeHead(301, { 'Location': location, 'Set-Cookie': 'visiteur=1' }).end()
      else if (request.url === '/dossier/photo.jpg') response.writeHead(200).end(photo)
      else
        response
          .writeHead(200, { 'Content-Type': 'text/html' })
          .end(shopPage('<title>Théière</title><meta property="og:image" content="photo.jpg">'))
    })
    const { preview } = await signIn(client, lea)
    const response = await preview(link)
    response.assertStatus(200)
    assert.equal(response.body().title, 'Théière')
    assert.isString(response.body().image.id)
    assert.lengthOf(current.site!.requests, 5)
    assert.equal(current.site!.requests[4]!.headers.host, 'images.test')
    assert.isTrue(current.site!.requests.every(({ headers }) => headers.cookie === undefined))
  })

  test('PRE-5 a name is resolved once, and the connection goes to the address that was checked', async ({
    assert,
    client,
  }) => {
    const answers = [[siteAddress], ['127.0.0.1']]
    await open(shop('<title>Théière</title>'), {
      hosts: { 'boutique.test': () => answers.shift() ?? ['127.0.0.1'] },
    })
    const { preview } = await signIn(client, lea)
    const response = await preview(link)
    response.assertStatus(200)
    assert.deepEqual(current.site!.connections, [siteAddress])
    assert.deepEqual(current.site!.lookups, ['boutique.test'])
    // The next visit gets the other address, and stops there.
    const again = await preview(link)
    again.assertStatus(422)
    assert.deepEqual(current.site!.connections, [siteAddress])
  })

  test('PRE-6 a page or a picture that is slow gives the general message within the time limit', async ({
    assert,
    client,
  }) => {
    const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms).unref())
    const nested = '<div>'.repeat(300_000)
    const titled = '<title>Théière</title>'
    const site = await open(
      async (request, response) => {
        const html = { 'Content-Type': 'text/html' }
        if (request.url === '/muet') return
        if (request.url === '/goutte') {
          response.writeHead(200, html)
          while (!response.destroyed) {
            response.write('<p>')
            await wait(100)
          }
        } else if (request.url === '/emboite') response.writeHead(200, html).end(nested)
        else if (request.url === '/partage') {
          // Neither the page nor the picture is slow enough alone.
          await wait(5000)
          response
            .writeHead(200, html)
            .end(shopPage(`${titled}<meta property="og:image" content="/photo-lente">`))
        } else {
          await wait(5000)
          response.writeHead(200).end(await picture())
        }
      },
      { hosts: { 'muet.test': () => new Promise(() => {}) } }
    )
    // One link is read at once for each Account: its others spend their time waiting.
    const readers = [await signIn(client, lea), await signIn(client, paul)]
    const started = performance.now()
    const visits = await Promise.all(
      [
        'https://boutique.test/partage',
        'https://boutique.test/emboite',
        'https://boutique.test/muet',
        'https://boutique.test/goutte',
        'https://muet.test/',
      ].map(async (url, index) => {
        const response = await readers[index % 2]!.preview(url)
        return { url, response, elapsed: performance.now() - started }
      })
    )
    for (const { url, response, elapsed } of visits) {
      assert.equal(response.status(), 422, url)
      assert.deepEqual(response.body(), failure)
      assert.isBelow(elapsed, 10_000, url)
    }
    const visited = site.requests.map(({ url }) => url)
    assert.includeMembers(visited, ['/partage', '/photo-lente', '/emboite'])
  })

  test('PRE-6 what is too heavy, inflated or of another type gives the general message')
    .with([
      'heavy page',
      'heavy inflated page',
      'endless inflated page',
      'damaged compression',
      'unknown compression',
      'plain text',
      'no type',
      'missing page',
      'empty page',
      'heavy picture',
      'inflated picture',
      'drawing',
      'text as a picture',
      'huge picture',
      'missing picture',
    ])
    .run(async ({ assert, client }, kind) => {
      const html = { 'Content-Type': 'text/html' }
      const titled = shopPage('<title>Théière</title>')
      const photo = await picture()
      const heavy = (content: Buffer | string, size: number) =>
        Buffer.concat([Buffer.from(content), Buffer.alloc(size, ' ')])
      let sent = 0
      const answers: Record<string, () => [number, Record<string, string>, Buffer | string]> = {
        'heavy inflated page': () => [
          200,
          { ...html, 'Content-Encoding': 'gzip' },
          gzipSync(heavy(titled, 5 * mebibyte)),
        ],
        'endless inflated page': () => [
          200,
          { ...html, 'Content-Encoding': 'br' },
          brotliCompressSync(heavy(titled, 200 * mebibyte), { params: { 1: 1 } }),
        ],
        'damaged compression': () => [200, { ...html, 'Content-Encoding': 'gzip' }, titled],
        'unknown compression': () => [200, { ...html, 'Content-Encoding': 'zstd' }, titled],
        'plain text': () => [200, { 'Content-Type': 'text/plain' }, titled],
        'no type': () => [200, {}, titled],
        'missing page': () => [404, html, titled],
        'empty page': () => [200, html, shopPage('')],
        'heavy picture': () => [200, {}, heavy(photo, 10 * mebibyte)],
        'inflated picture': () => [
          200,
          { 'Content-Encoding': 'gzip' },
          gzipSync(heavy(photo, 10 * mebibyte)),
        ],
        'drawing': () => [
          200,
          { 'Content-Type': 'image/svg+xml' },
          '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
        ],
        'text as a picture': () => [200, { 'Content-Type': 'image/jpeg' }, 'Théière'],
        'missing picture': () => [404, { 'Content-Type': 'image/jpeg' }, photo],
      }
      if (kind === 'huge picture') {
        const huge = await sharp({
          create: { width: 10_000, height: 5001, channels: 3, background: '#ff0000' },
        })
          .png()
          .toBuffer()
        answers[kind] = () => [200, { 'Content-Type': 'image/png' }, huge]
      }
      await open((request, response) => {
        if (kind === 'heavy page') {
          // Never ends: only a reading that stops lets the answer come.
          response.writeHead(200, html)
          const write = () => {
            while (!response.destroyed && response.write(Buffer.alloc(65_536, ' '))) sent += 65_536
          }
          response.on('drain', write)
          write()
          return
        }
        if (/picture|drawing/.test(kind) && request.url !== '/photo') {
          const page = `<title>Théière</title><meta property="og:image" content="/photo">`
          response.writeHead(200, html).end(shopPage(page))
          return
        }
        const [status, headers, body] = answers[kind]!()
        response.writeHead(status, headers).end(body)
      })
      const { preview } = await signIn(client, lea)
      const started = performance.now()
      const response = await preview(link)
      response.assertStatus(422)
      assert.deepEqual(response.body(), failure)
      assert.isBelow(performance.now() - started, 7000)
      assert.isBelow(sent, 20 * mebibyte)
      assert.lengthOf(await db.from('images').select('id'), 0)
    })

  test('PRE-6 a site whose certificate is not valid is not read', async ({ assert, client }) => {
    const { preview } = await signIn(client, lea)
    await open(shop('<title>Théière</title>'), { trusted: false })
    const unknown = await preview(link)
    unknown.assertStatus(422)
    assert.deepEqual(unknown.body(), failure)
    assert.lengthOf(current.site!.requests, 0)
    await open(shop('<title>Théière</title>'))
    const otherName = await preview('https://autre.test/')
    otherName.assertStatus(422)
    assert.lengthOf(current.site!.requests, 0)
    const byAddress = await preview(`https://${siteAddress}/`)
    byAddress.assertStatus(200)
    assert.lengthOf(current.site!.requests, 1)
  })

  test('PRE-7 the site learns neither who asks nor from where', async ({ assert, client }) => {
    await open(
      shop(
        '<title>Théière</title><meta property="og:image" content="https://images.test/photo.jpg">',
        await picture()
      )
    )
    const { preview } = await signIn(client, lea)
    const response = await preview(`${link}#fragment`)
    response.assertStatus(200)
    assert.deepEqual(
      current.site!.requests.map(({ method, url, headers, rawHeaders }) => ({
        method,
        url,
        host: headers.host,
        names: rawHeaders.filter((_, index) => index % 2 === 0).map((name) => name.toLowerCase()),
        agent: headers['user-agent'],
        language: headers['accept-language'],
      })),
      ['/theiere?ref=canary-query', '/photo.jpg'].map((url, index) => ({
        method: 'GET',
        url,
        host: index ? 'images.test' : 'boutique.test',
        names: ['user-agent', 'accept', 'accept-language', 'accept-encoding', 'host', 'connection'],
        agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:153.0) Gecko/20100101 Firefox/153.0',
        language: 'fr',
      }))
    )
  })

  test('PRE-8 only an Account reads a link, thirty times an hour', async ({ assert, client }) => {
    await open(shop('<title>Théière</title>'))
    const { cookies, preview } = await signIn(client, lea)
    const guest = sessionCookies(await client.get('/login'))
    const stranger = await managerApi(client, guest)('post', '/link-preview', { url: link })
    stranger.assertStatus(302)
    stranger.assertHeader('location', '/login')
    const unprotected = await client
      .post('/link-preview')
      .cookies(cookies)
      .accept('json')
      .redirects(0)
      .json({ url: link })
    unprotected.assertStatus(403)
    assert.deepEqual(current.site!.connections, [])
    // A refused link counts too: otherwise nothing would limit an exploration.
    for (let count = 0; count < 30; count++) {
      const response = await preview(count % 2 ? link : 'https://127.0.0.1/')
      response.assertStatus(count % 2 ? 200 : 422)
    }
    const limited = await preview(link)
    limited.assertStatus(429)
    assert.equal(limited.body().errors[0].message, 'Limite de 30 liens par heure atteinte.')
    assert.lengthOf(current.site!.requests, 15)
    const { preview: other } = await signIn(client, paul)
    const allowed = await other(link)
    allowed.assertStatus(200)
  })

  test('In the neutral view, no link is read and none is counted', async ({ assert, client }) => {
    await open(shop('<title>Théière</title><meta property="og:image" content="/photo.jpg">'))
    const { cookies, send, preview } = await signIn(client, lea)
    await signIn(client, paul)
    const list = await makeList(paul.id, [await makeGroup('Rives', lea.id, paul.id)])
    const neutral = await enterNeutralView(client, cookies, `/lists/${list}`)
    const reading = managerApi(client, neutral)
    // More than the limit: a refusal that counted would end in 429.
    for (let count = 0; count < 31; count++) {
      const refused = await reading('post', '/link-preview', { url: count % 2 ? link : '' })
      refused.assertStatus(409)
      assert.deepEqual(refused.body(), {
        message: 'La vue neutre est activée dans ce navigateur : rien n’a changé.',
      })
    }
    assert.deepEqual(current.site!.lookups, [])
    assert.deepEqual(current.site!.connections, [])
    assert.lengthOf(await db.from('images').select('id'), 0)
    // The rights come first, and the other browsers of the Account are not concerned.
    const guest = { ...neutral, ...sessionCookies(await client.get('/login')) }
    const stranger = await managerApi(client, guest)('post', '/link-preview', { url: link })
    stranger.assertStatus(302)
    stranger.assertHeader('location', '/login')
    await open(shop('<title>Théière</title>'))
    const { preview: elsewhere } = await signIn(client, lea)
    const read = await elsewhere(link)
    read.assertStatus(200)
    const left = await send('delete', '/neutral-view')
    assert.isBelow(left.status(), 400)
    const again = await preview(link)
    again.assertStatus(200)
  })

  test('The neutral view opened during the visit keeps no picture', async ({ assert, client }) => {
    const photo = await picture()
    await open(async (request, response) => {
      if (request.url === '/photo.jpg') {
        await db.from('sessions').update({ neutral_entry: 'entry' })
        response.writeHead(200).end(photo)
      } else
        shop('<title>Théière</title><meta property="og:image" content="/photo.jpg">')(
          request,
          response
        )
    })
    const { preview } = await signIn(client, lea)
    const files = await storedFiles()
    const response = await preview(link)
    response.assertStatus(409)
    assert.deepEqual(response.body(), {
      message: 'La vue neutre est activée dans ce navigateur : rien n’a changé.',
    })
    assert.lengthOf(await db.from('images').select('id'), 0)
    assert.deepEqual(await storedFiles(), files)
  })

  test('PRE-6 a picture that cannot be kept gives the general message: {broken}')
    .with([
      { broken: 'no room for the file', code: 'E_CANNOT_WRITE_FILE', cause: 'ENOSPC' },
      { broken: 'no room, and no way to clean', code: 'E_CANNOT_DELETE_FILE', cause: 'EACCES' },
      { broken: 'no row', code: 'SQLITE_CONSTRAINT_TRIGGER', cause: undefined },
    ])
    .run(async ({ assert, client }, { broken, code, cause }) => {
      await open(
        shop(
          '<title>Théière</title><meta property="og:image" content="/photo.jpg">',
          await picture()
        )
      )
      const { preview } = await signIn(client, lea)
      const files = await storedFiles()
      const refuse = (method: 'put' | 'delete', name: string, reason: string) =>
        mock.method(drive.use(), method, async () => {
          const failed = Object.assign(new Error('/canary/storage'), { code: reason })
          throw Object.assign(new Error('Cannot write /canary/storage', { cause: failed }), {
            code: name,
          })
        })
      if (broken === 'no row')
        await db.rawQuery(
          "CREATE TEMP TRIGGER refused BEFORE INSERT ON main.images BEGIN SELECT RAISE(ABORT, 'canary'); END"
        )
      else refuse('put', 'E_CANNOT_WRITE_FILE', 'ENOSPC')
      if (broken.includes('clean')) refuse('delete', 'E_CANNOT_DELETE_FILE', 'EACCES')
      const lines = await logged(async () => {
        const response = await preview(link)
        response.assertStatus(422)
        assert.deepEqual(response.body(), failure)
      }).finally(() => db.rawQuery('DROP TRIGGER IF EXISTS refused'))
      mock.restoreAll()
      const written = lines.filter((line) => line.includes('Unable to read a link'))
      assert.lengthOf(written, 1)
      assert.include(written[0], `"code":"${code}"`)
      if (cause) assert.include(written[0], `"cause":"${cause}"`)
      assert.notMatch(lines.join('\n'), /canary|boutique|theiere/)
      assert.lengthOf(await db.from('images').select('id'), 0)
      assert.deepEqual(await storedFiles(), files)
    })

  test('A session closed during the visit keeps no picture', async ({ assert, client }) => {
    const photo = await picture()
    await open(async (request, response) => {
      if (request.url === '/photo') {
        await db.from('sessions').delete()
        response.writeHead(200).end(photo)
      } else
        response
          .writeHead(200, { 'Content-Type': 'text/html' })
          .end(shopPage('<title>Théière</title><meta property="og:image" content="/photo">'))
    })
    const { preview } = await signIn(client, lea)
    const response = await preview(link)
    response.assertStatus(401)
    assert.lengthOf(await db.from('images').select('id'), 0)
  })

  test('A copied picture is an upload like another: its own Account attaches it, or it goes away', async ({
    assert,
    client,
  }) => {
    await open(shop('<meta property="og:image" content="/photo.jpg">', await picture()))
    const owner = await signIn(client, lea)
    const other = await signIn(client, paul)
    const [kept, left] = [await owner.preview(link), await owner.preview(link)].map(
      (response) => response.body().image.id as string
    )
    assert.equal(await imageStatus(client, other.cookies, kept!), 404)
    const list = await makeList(lea.id, [await makeGroup('Rives', lea.id, paul.id)])
    const wish = await owner.send('post', `/lists/${list}/wishes`, wishForm({ imageId: kept }))
    wish.assertStatus(201)
    assert.equal(await imageStatus(client, other.cookies, kept!), 200)
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString()
    await db.from('images').update({ created_at: old })
    await deleteUnusedImages()
    assert.deepEqual(await db.from('images').select('id'), [{ id: kept }])
    assert.equal(await imageStatus(client, owner.cookies, left!), 404)
  })

  test('The log says why a link failed, never which one', async ({ assert, client }) => {
    const lines = await logged(async () => {
      await open((_request, response) => response.writeHead(403).end())
      const { preview } = await signIn(client, lea)
      for (const url of [
        link,
        'https://canary-host.test/',
        'https://canary:canary@boutique.test/',
      ]) {
        const response = await preview(url)
        response.assertStatus(422)
      }
    })
    const written = lines.filter((line) => line.includes('Unable to read a link'))
    assert.lengthOf(written, 3)
    assert.include(written[0], '"reason":"status"')
    assert.include(written[1], '"code":"ERR_TLS_CERT_ALTNAME_INVALID"')
    assert.include(written[2], '"reason":"link"')
    assert.notMatch(lines.join('\n'), /canary|boutique|theiere/)
    assert.notInclude(lines.join('\n'), lea.id)
  })
})
