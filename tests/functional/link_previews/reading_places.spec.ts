import { once } from 'node:events'
import type { RequestListener, ServerResponse } from 'node:http'
import { mock } from 'node:test'
import { setTimeout as pause } from 'node:timers/promises'
import { Worker } from 'node:worker_threads'
import drive from '@adonisjs/drive/services/main'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'
import sharp, { type Sharp } from 'sharp'
import AccountMiddleware from '#middleware/account_middleware'
import { demoPeople } from '#services/demo_account'
import {
  clearPreviews,
  current,
  disconnected,
  failure,
  holdDeadlines,
  link,
  logged,
  open,
  shop,
  signIn,
} from '#tests/helpers/link_previews'
import { shopPage } from '#tests/helpers/link_site'
import { beginImage, followPicture, onPictures, picture, sendImage } from '#tests/helpers/wishes'

const [admin, lea, paul, zoe, noe] = demoPeople
const html = { 'Content-Type': 'text/html' }
const illustrated = '<title>Théière</title><meta property="og:image" content="/photo.jpg">'

/** What would stop the server: nobody listens to these errors. */
function lateErrors() {
  const errors: unknown[] = []
  const note = (error: unknown) => errors.push(error)
  const events = ['unhandledRejection', 'uncaughtException']
  for (const event of events) process.on(event, note)
  return {
    errors,
    /** Node reports an unhandled rejection after the promises, a thrown error at once. */
    async stop() {
      for (let turn = 0; turn < 5; turn++) await new Promise((done) => setImmediate(done))
      for (const event of events) process.off(event, note)
    },
  }
}

/** Keeps what cannot be interrupted from ending, until `release`. */
function holdEnd(work: 'analysis' | 'conversion') {
  const started = Promise.withResolvers<void>()
  const gate = Promise.withResolvers<void>()
  if (work === 'analysis') {
    const { terminate } = Worker.prototype
    process.once('worker', () => started.resolve())
    mock.method(Worker.prototype, 'terminate', async function (this: Worker) {
      await gate.promise
      return terminate.call(this)
    })
  } else {
    const { toBuffer } = sharp.prototype
    mock.method(sharp.prototype, 'toBuffer', async function (this: Sharp, options: object) {
      started.resolve()
      await gate.promise
      return Reflect.apply(toBuffer, this, [options])
    })
  }
  return { started: started.promise, release: gate.resolve }
}

/** Runs `act` for the next request of an Account, once it is known and before its controller. */
function beforeController(act: (response: ServerResponse) => Promise<unknown>) {
  const ended = Promise.withResolvers<void>()
  const { handle } = AccountMiddleware.prototype
  const { mock: hold } = mock.method(
    AccountMiddleware.prototype,
    'handle',
    function (
      this: AccountMiddleware,
      ctx: Parameters<typeof handle>[0],
      next: Parameters<typeof handle>[1]
    ) {
      hold.restore()
      return handle.call(this, ctx, async () => {
        await act(ctx.response.response)
        try {
          return await next()
        } finally {
          ended.resolve()
        }
      })
    }
  )
  return ended.promise
}

test.group('Reading places', (group) => {
  group.each.setup(() => clearPreviews())

  test('PRE-6 eight seconds cover the whole reading, whatever is slow: {slow}')
    .with([
      { slow: 'the name' },
      { slow: 'the name of the picture' },
      { slow: 'the site' },
      { slow: 'the page' },
      { slow: 'the analysis' },
      { slow: 'the picture' },
      { slow: 'informational answers' },
      { slow: 'the encrypted connection' },
    ])
    .run(async ({ assert, client }, { slow }) => {
      const reached = Promise.withResolvers<void>()
      const never = () => {
        reached.resolve()
        return new Promise<string[]>(() => {})
      }
      const drip = (response: ServerResponse, write: () => void) => {
        const dripping = setInterval(write, 5)
        response.on('close', () => clearInterval(dripping))
        setImmediate(reached.resolve)
      }
      const nested = '<div>'.repeat(300_000)
      const answer: RequestListener = (request, response) => {
        if (request.url === '/photo.jpg') {
          response.writeHead(200)
          drip(response, () => response.write('image'))
        } else if (slow === 'the site') reached.resolve()
        else if (slow === 'the page') {
          response.writeHead(200, html)
          drip(response, () => response.write('<p>'))
        } else if (slow === 'informational answers')
          drip(response, () => response.writeProcessing())
        else if (slow === 'the analysis') {
          process.once('worker', () => reached.resolve())
          response.writeHead(200, html).end(nested)
        } else if (slow === 'the name of the picture')
          response
            .writeHead(200, html)
            .end(shopPage('<meta property="og:image" content="https://muet.test/photo.jpg">'))
        else response.writeHead(200, html).end(shopPage(illustrated))
      }
      const site = await open(answer, { hosts: { 'muet.test': never } })
      if (slow === 'the encrypted connection') {
        site.server.removeAllListeners('connection')
        site.server.on('connection', (socket) => {
          site.sockets.add(socket)
          reached.resolve()
        })
      }
      const { preview } = await signIn(client, lea)
      const deadlines = holdDeadlines()
      const reading = preview(slow === 'the name' ? 'https://muet.test/' : link).then(
        (response) => response
      )
      await reached.promise
      deadlines.expire()
      const response = await reading
      response.assertStatus(422)
      assert.deepEqual(response.body(), failure)
      assert.deepEqual(deadlines.durations, [8000])
      await disconnected(site)
    })

  test('PRE-6 an answer that is not one is refused at once, and its connection closed: {answer}')
    .with([
      {
        answer: 'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: other\r\n\r\n',
      },
      { answer: 'HTTP/1.1 101 Switching Protocols\r\n\r\n' },
      { answer: 'Not an answer\r\n\r\n' },
      { answer: '' },
    ])
    .run(async ({ assert, client }, { answer }) => {
      const site = await open((request) => {
        if (answer) request.socket.write(answer)
        else request.socket.end()
      })
      const { preview } = await signIn(client, lea)
      const { durations } = holdDeadlines()
      const late = lateErrors()
      const response = await preview(link)
      response.assertStatus(422)
      assert.deepEqual(response.body(), failure)
      assert.deepEqual(durations, [8000])
      await disconnected(site)
      await late.stop()
      assert.deepEqual(late.errors, [])
    })

  test('A reading leaves no connection open', async ({ assert, client }) => {
    const site = await open(shop(illustrated, await picture()))
    const { preview } = await signIn(client, lea)
    const response = await preview(link)
    response.assertStatus(200)
    await disconnected(site)
    assert.lengthOf(site.connections, 2)
  })

  test('PRE-6 the end of the time limit stops nothing but the reading, whenever it comes: {when}')
    .with([
      { when: 'the thread stops' },
      { when: 'the thread fails late' },
      { when: 'the thread fails after its answer' },
      { when: 'the picture is converted' },
    ])
    .run(async ({ assert, client }, { when }) => {
      const nested = '<div>'.repeat(300_000)
      const slow = when === 'the thread fails late'
      await open(shop(slow ? nested : illustrated, await picture()))
      const { preview } = await signIn(client, lea)
      const deadlines = holdDeadlines()
      const late = lateErrors()
      const { terminate } = Worker.prototype
      const failed = Promise.withResolvers<void>()
      if (when === 'the picture is converted') {
        const { toBuffer } = sharp.prototype
        mock.method(sharp.prototype, 'toBuffer', async function (this: Sharp) {
          await Reflect.apply(toBuffer, this, [])
          deadlines.expire()
          setImmediate(failed.resolve)
          throw new Error('Late failure of the conversion')
        })
      } else
        mock.method(Worker.prototype, 'terminate', function (this: Worker) {
          if (!slow) deadlines.expire()
          if (when === 'the thread stops') failed.resolve()
          else
            // Before its end, that nothing follows: Node drops the listeners there.
            process.nextTick(() => {
              failed.resolve()
              this.emit('error', new Error('Late failure of the thread'))
            })
          return terminate.call(this)
        })
      if (slow) process.once('worker', () => setImmediate(deadlines.expire))
      const response = await preview(link)
      response.assertStatus(422)
      assert.deepEqual(response.body(), failure)
      await failed.promise
      await late.stop()
      assert.deepEqual(late.errors, [])
    })

  test('At most two links are read at once, one for each Account, and each Account has its turn', async ({
    assert,
    client,
  }) => {
    const held = new Map<string, ServerResponse>()
    const arrivals: string[] = []
    const awaited: { count: number; reached: () => void } = { count: 0, reached: () => {} }
    const arrived = (count: number) =>
      new Promise<void>((resolve) => {
        Object.assign(awaited, { count, reached: resolve })
        if (arrivals.length >= count) resolve()
      })
    const { lookups } = await open((request, response) => {
      const name = request.url!.slice(1)
      arrivals.push(name)
      held.set(name, response)
      if (arrivals.length >= awaited.count) awaited.reached()
    })
    const { durations } = holdDeadlines()
    const asked: Promise<{ status(): number }>[] = []
    // Asks one after the other: a reading takes its turn when its time limit starts.
    const ask = async (person: (typeof demoPeople)[number], ...names: string[]) => {
      const { preview } = await signIn(client, person)
      for (const name of names) {
        asked.push(preview(`https://boutique.test/${name}`).then((response) => response))
        while (durations.length < asked.length) await new Promise((done) => setImmediate(done))
      }
    }
    const finish = (name: string) =>
      held.get(name)!.writeHead(200, html).end(shopPage('<title>Théière</title>'))
    await ask(lea, 'lea-1', 'lea-2', 'lea-3')
    await ask(paul, 'paul-1', 'paul-2')
    await ask(zoe, 'zoe-1')
    await ask(noe, 'noe-1')
    await arrived(2)
    // A reading looks its site up as soon as it has a place, long before it reaches it.
    assert.lengthOf(lookups, 2)
    assert.sameMembers(arrivals, ['lea-1', 'paul-1'])
    // Those who are reading nothing come before the next links of the others.
    const turns = [
      ['lea-1', 'zoe-1'],
      ['paul-1', 'noe-1'],
      ['zoe-1', 'lea-2'],
      ['noe-1', 'paul-2'],
      ['lea-2', 'lea-3'],
    ]
    for (const [index, [ended, next]] of turns.entries()) {
      finish(ended!)
      await arrived(3 + index)
      assert.equal(arrivals.at(-1), next)
      assert.lengthOf(lookups, 3 + index)
    }
    for (const name of ['paul-2', 'lea-3']) finish(name)
    const answers = await Promise.all(asked)
    assert.deepEqual(
      answers.map((response) => response.status()),
      asked.map(() => 200)
    )
  })

  test('PRE-6 waiting for a place counts in the time limit', async ({ assert, client }) => {
    const reached = Promise.withResolvers<ServerResponse>()
    await open((_request, response) => reached.resolve(response))
    const { preview } = await signIn(client, lea)
    const deadlines = holdDeadlines()
    const first = preview(link).then((response) => response)
    const response = await reached.promise
    const second = preview(link).then((answer) => answer)
    while (deadlines.durations.length < 2) await new Promise((done) => setImmediate(done))
    deadlines.expire(1)
    const late = await second
    late.assertStatus(422)
    assert.deepEqual(late.body(), failure)
    assert.deepEqual(deadlines.durations, [8000, 8000])
    response.writeHead(200, html).end(shopPage('<title>Théière</title>'))
    const read = await first
    read.assertStatus(200)
    assert.deepEqual(current.site!.lookups, ['boutique.test'])
  })

  test('PRE-6 the answer does not wait for the end of the {work}, and the place does')
    .with([{ work: 'analysis' as const }, { work: 'conversion' as const }])
    .run(async ({ assert, client }, { work }) => {
      const page = shop(illustrated, await picture())
      const site = await open((request, response) => {
        if (work === 'analysis' && request.url!.startsWith('/theiere'))
          response.writeHead(200, html).end('<div>'.repeat(300_000))
        else page(request, response)
      })
      const { preview } = await signIn(client, lea)
      const deadlines = holdDeadlines()
      const { started, release } = holdEnd(work)
      const first = preview(link).then((response) => response)
      await started
      deadlines.expire()
      const response = await first
      response.assertStatus(422)
      assert.deepEqual(response.body(), failure)
      const visited = site.requests.length
      const second = preview('https://boutique.test/encore').then((answer) => answer)
      while (deadlines.durations.length < 2) await new Promise((done) => setImmediate(done))
      for (let turn = 0; turn < 20; turn++) await new Promise((done) => setImmediate(done))
      assert.lengthOf(site.requests, visited)
      release()
      const read = await second
      read.assertStatus(200)
    })

  test('A place is given back after {end}')
    .with([
      { end: 'a success' },
      { end: 'a refused address' },
      { end: 'a refused picture' },
      { end: 'the time limit' },
      { end: 'a reading given up' },
      { end: 'a wait given up' },
      { end: 'a thread that stops' },
      { end: 'a thread out of memory' },
    ])
    .run(async ({ assert, client }, { end }) => {
      const photo = await picture()
      const reached = Promise.withResolvers<ServerResponse>()
      const silent = ['the time limit', 'a reading given up', 'a wait given up'].includes(end)
      const site = await open((request, response) => {
        if (request.url !== '/encore' && silent) reached.resolve(response)
        else if (end === 'a thread out of memory' && request.url !== '/encore')
          response.writeHead(200, html).end('<br>'.repeat(500_000))
        else if (end === 'a refused picture' && request.url === '/photo.jpg') response.end('Texte')
        else
          shop(request.url === '/encore' ? '<title>Théière</title>' : illustrated, photo)(
            request,
            response
          )
      })
      const { preview } = await signIn(client, lea)
      const deadlines = holdDeadlines()
      const ask = (url = link) => {
        const request = preview(url)
        const answer = request.then(
          (response) => response.status(),
          () => 'given up'
        )
        return { request, answer }
      }
      if (end === 'a thread that stops') process.once('worker', (worker) => void worker.terminate())
      const { request, answer } = ask(end === 'a refused address' ? 'https://127.0.0.1/' : link)
      if (silent) {
        const response = await reached.promise
        if (end === 'the time limit') deadlines.expire()
        else if (end === 'a reading given up') {
          const closed = once(response, 'close')
          request.request.abort()
          await closed
        } else {
          const waiting = ask('https://boutique.test/attente')
          while (deadlines.durations.length < 2) await new Promise((done) => setImmediate(done))
          waiting.request.request.abort()
          assert.equal(await waiting.answer, 'given up')
          response.writeHead(200, html).end(shopPage('<title>Théière</title>'))
        }
      }
      const statuses: Record<string, unknown> = {
        'a success': 200,
        'a wait given up': 200,
        'a reading given up': 'given up',
      }
      assert.equal(await answer, statuses[end] ?? 422)
      // The place of the Account, then those of the instance.
      const again = await preview('https://boutique.test/encore')
      again.assertStatus(200)
      const others = await Promise.all(
        [paul, zoe, noe].map(async (person) => {
          const other = await signIn(client, person)
          const read = await other.preview('https://boutique.test/encore')
          return read.status()
        })
      )
      assert.deepEqual(others, [200, 200, 200])
      assert.isFalse(site.requests.some(({ url }) => url === '/attente'))
    })

  test('A reading given up before its controller never starts, and holds no place', async ({
    assert,
    client,
  }) => {
    const site = await open((_request, response) =>
      response.writeHead(200, html).end(shopPage('<title>Théière</title>'))
    )
    const { preview } = await signIn(client, lea)
    const { durations } = holdDeadlines()
    const request = preview(link)
    const ended = beforeController(async (response) => {
      const closed = once(response, 'close')
      request.request.abort()
      await closed
    })
    const answer = request.then(
      () => 'answered',
      () => 'given up'
    )
    assert.equal(await answer, 'given up')
    await ended
    assert.deepEqual(site.lookups, [])
    assert.deepEqual(site.connections, [])
    assert.deepEqual(durations, [])
  })

  test('A picture sent waits for the same places as the readings of links', async ({
    assert,
    client,
  }) => {
    const held: ServerResponse[] = []
    const both = Promise.withResolvers<void>()
    await open((_request, response) => {
      if (held.push(response) === 2) both.resolve()
    })
    const readings = []
    for (const person of [lea, paul]) {
      const { preview } = await signIn(client, person)
      readings.push(preview(link).then((response) => response.status()))
    }
    await both.promise
    const { cookies } = await signIn(client, zoe)
    let sent = false
    const content = await picture()
    const sending = sendImage(client, cookies, content).then((response) => {
      sent = true
      return response.status()
    })
    await pause(300)
    assert.isFalse(sent)
    assert.lengthOf(await db.from('images'), 0)
    held[0]!.writeHead(200, html).end(shopPage('<title>Théière</title>'))
    assert.equal(await sending, 201)
    held[1]!.writeHead(200, html).end(shopPage('<title>Théière</title>'))
    assert.deepEqual(await Promise.all(readings), [200, 200])
  })

  test('A picture given up while it waits is never converted, and leaves its turn', async ({
    assert,
    client,
  }) => {
    const { cookies } = await signIn(client, lea)
    const { cookies: other } = await signIn(client, paul)
    const [content, small] = [await picture(), await picture(20, 20)]
    const { started, release } = holdEnd('conversion')
    const first = sendImage(client, cookies, content).then((response) => response.status())
    await started
    let left: Promise<unknown> | undefined
    const ended = beforeController(async (response) => {
      left = once(response, 'close')
    })
    const received = Promise.withResolvers<void>()
    const stop = onPictures((ctx) => {
      stop()
      void followPicture(ctx).whole.then(received.resolve)
    })
    const second = sendImage(client, cookies, content)
    const given = second.then(
      () => 'answered',
      () => 'given up'
    )
    // Whole on the server, it waits for the place of its Account.
    await received.promise
    second.request.abort()
    await left
    const late = lateErrors()
    const lines = await logged(async () => {
      release()
      await ended
    })
    assert.equal(await given, 'given up')
    assert.equal(await first, 201)
    assert.notInclude(lines.join('\n'), 'AbortError')
    assert.equal(await sendImage(client, other, small).then((response) => response.status()), 201)
    await late.stop()
    assert.deepEqual(late.errors, [])
    assert.lengthOf(await db.from('images'), 2)
  })

  test(
    'Pictures received or waiting are few in memory, and the next one is refused at once: {full}'
  )
    .with([
      { full: 'the share of the Account', senders: [lea], next: lea },
      { full: 'the instance', senders: [lea, paul, zoe], next: admin },
    ])
    .run(async ({ assert, client }, { senders, next }) => {
      const signed = new Map<string, Record<string, string>>()
      for (const person of [admin, lea, paul, zoe]) {
        const { cookies } = await signIn(client, person)
        signed.set(person.id, cookies)
      }
      const content = await picture()
      const { started, release } = holdEnd('conversion')
      const statuses: number[] = []
      const sendings: Promise<unknown>[] = []
      const received: Promise<void>[] = []
      const allReceived = Promise.withResolvers<void>()
      const stop = onPictures((ctx) => {
        if (received.push(followPicture(ctx).whole) === held.length) allReceived.resolve()
      })
      const held = senders.flatMap((person) => [person, person, person]).slice(0, 8)
      for (const { id } of held)
        sendings.push(
          sendImage(client, signed.get(id)!, content).then((response) =>
            statuses.push(response.status())
          )
        )
      await Promise.all([started, allReceived.promise])
      stop()
      await Promise.all(received)
      assert.deepEqual(statuses, [])
      // A picture wrongly let in would wait for the end of the others.
      const refused = await Promise.race([
        sendImage(client, signed.get(next.id)!, content),
        pause(3000).then(release),
      ])
      assert.exists(refused, 'the next picture waits instead of being refused')
      refused!.assertStatus(429)
      refused!.assertBody({
        message: 'Trop de photos arrivent en même temps. Réessaie dans un instant.',
      })
      release()
      await Promise.all(sendings)
      assert.deepEqual(
        statuses,
        Array.from({ length: held.length }, () => 201)
      )
      const later = await sendImage(client, signed.get(next.id)!, content)
      later.assertStatus(201)
    })

  test('A picture that never ends arriving takes a share of the memory, until it is given up', async ({
    assert,
    client,
  }) => {
    const { cookies } = await signIn(client, lea)
    const content = await picture()
    const uploads: Awaited<ReturnType<typeof beginImage>>[] = []
    try {
      for (let count = 0; count < 3; count++) uploads.push(await beginImage(cookies, content))
      for (const upload of uploads) assert.isUndefined(upload.refusal())
      const refused = await sendImage(client, cookies, content)
      refused.assertStatus(429)
    } finally {
      for (const upload of uploads) await upload.giveUp()
    }
    const later = await sendImage(client, cookies, content)
    later.assertStatus(201)
  })

  test('A picture that cannot be stored says nothing of the server, nor does the log: {broken}')
    .with([{ broken: 'write' as const }, { broken: 'clean' as const }])
    .run(async ({ assert, client }, { broken }) => {
      const { cookies } = await signIn(client, lea)
      const content = await picture()
      const refuse = (method: 'put' | 'delete', code: string, reason: string) =>
        mock.method(drive.use(), method, async () => {
          const cause = Object.assign(new Error('/canary/storage'), { code: reason })
          throw Object.assign(new Error('Cannot write /canary/storage', { cause }), { code })
        })
      refuse('put', 'E_CANNOT_WRITE_FILE', 'ENOSPC')
      if (broken === 'clean') refuse('delete', 'E_CANNOT_DELETE_FILE', 'EACCES')
      const lines = await logged(async () => {
        const response = await sendImage(client, cookies, content)
        response.assertStatus(500)
        assert.deepEqual(response.body(), { message: 'Un problème est survenu' })
      })
      mock.restoreAll()
      assert.match(lines.join('\n'), broken === 'clean' ? /EACCES/ : /ENOSPC/)
      assert.notInclude(lines.join('\n'), 'canary')
      assert.lengthOf(await db.from('images'), 0)
      assert.equal(
        await sendImage(client, cookies, content).then((response) => response.status()),
        201
      )
    })
})
