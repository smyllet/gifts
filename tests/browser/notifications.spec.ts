/// <reference lib="dom" />
import type { Assert } from '@japa/assert'
import { createECDH, randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as pause } from 'node:timers/promises'
import { test } from '@japa/runner'
import type { BrowserContext, Page } from 'playwright'
import { production } from '../bootstrap.js'
import {
  card,
  focused,
  member,
  phone,
  seriousViolations,
  shareList,
  signOut,
  tabTo,
  walkBack,
} from './gifts.js'

const at = (path: string) => production.httpsUrl + path
const center = () => at('/notifications')
const nothing = 'Rien de nouveau pour l’instant.'
const bell = (page: Page) => page.locator('.topbar-bell')
const news = (page: Page) => page.locator('.news-row')
const banner = (page: Page) => page.locator('.secrecy-banner.is-neutral')

/** « Lanterne » reserved by a giver, whose page is open, on the List of someone else. */
async function givenGift(assert: Assert, context: BrowserContext, key: string) {
  const ownerName = `Olivette-${key}`
  const giverName = `Tancrède-${key}`
  const owner = await member(assert, context, ownerName)
  await signOut(owner.page)
  const { page, errors } = await member(assert, context, giverName)
  const urls = shareList(key, ownerName, [giverName])
  await page.goto(urls.list)
  await page.getByRole('button', { name: 'Je l’offre : Lanterne' }).click()
  await card(page, 'Lanterne').getByText('Tu l’offres · Réservé').waitFor()
  return { page, errors, ownerName, giverName, ...urls }
}

/** Unread notifications about the gift of `name`, all of the same kind. */
function notify(name: string, count = 1, author = 'Olivette') {
  using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  const insert = fixture.prepare(
    `INSERT INTO notifications (id, account_id, type, about_person_id, reservation_id, recipient_person_id, list_id, data)
     SELECT ?, accounts.id, 'wish_changed', NULL, reservations.id, reservations.recipient_person_id, reservations.list_id, ?
     FROM accounts JOIN people ON people.id = accounts.person_id
     JOIN reservations ON reservations.giver_person_id = people.id WHERE people.name = ?`
  )
  for (let rank = 0; rank < count; rank++) {
    const id = `019b3f42-8500-7010-9000-${randomBytes(6).toString('hex')}`
    const { changes } = insert.run(id, JSON.stringify({ author, title: 'Lanterne' }), name)
    if (changes !== 1) throw new Error(`${name} gives ${changes} gifts`)
  }
}

test('NTF-11 Léa changes a Wish: the bell of Paul leads to the comparison, and hers stays empty', async ({
  assert,
  browserContext,
}) => {
  await using paulContext = await browserContext.browser()!.newContext(phone)
  const lea = await member(assert, browserContext, 'Léonie-7b01')
  const paul = await member(assert, paulContext, 'Paulin-7b01')
  const { list } = shareList('7b01', 'Léonie-7b01', ['Paulin-7b01'])
  await paul.page.goto(list)
  await paul.page.getByRole('button', { name: 'Je l’offre : Lanterne' }).click()
  await card(paul.page, 'Lanterne').getByText('Tu l’offres · Réservé').waitFor()
  await bell(paul.page).waitFor()
  assert.equal(await bell(paul.page).innerText(), '')
  assert.equal(await bell(paul.page).getAttribute('aria-label'), 'Notifications')

  const answers = production.recordAnswers()
  await lea.page.goto(list)
  await lea.page.getByRole('button', { name: 'Actions pour Lanterne' }).click()
  await lea.page.getByRole('menuitem', { name: 'Modifier', exact: true }).click()
  await lea.page.getByRole('dialog').getByLabel('Titre').fill('Grande lanterne')
  await lea.page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click()
  await lea.page.getByRole('link', { name: 'Grande lanterne', exact: true }).waitFor()
  assert.equal(await bell(lea.page).innerText(), '')
  await bell(lea.page).click()
  await lea.page.waitForURL(center())
  await lea.page.getByText(nothing).waitFor()
  assert.equal(await news(lea.page).count(), 0)
  assert.equal(await lea.page.getByRole('button', { name: 'Tout marquer comme lu' }).count(), 0)
  await lea.page.waitForLoadState('networkidle')
  assert.isAbove(answers.length, 3)
  assert.deepEqual(
    answers.filter((answer) => /Paulin|"unread"|"isNew"/.test(answer)),
    []
  )

  await paul.page.reload()
  assert.equal(await bell(paul.page).innerText(), '1')
  assert.equal(await bell(paul.page).getAttribute('aria-label'), 'Notifications, 1 nouvelle')
  await bell(paul.page).click()
  const row = news(paul.page)
  await row.waitFor()
  assert.match(await row.innerText(), /Léonie-7b01 a modifié «\sLanterne\s»[\s\S]*Nouveau/)
  await row.click()
  await paul.page.waitForURL(/\/gifts\/[\w-]+$/)
  const gift = paul.page.locator('.detail')
  await gift.getByText('Léonie-7b01 a modifié ce souhait').waitFor()
  assert.equal(await gift.locator('.diff-list ins').innerText(), 'Grande lanterne')
  assert.equal(await bell(paul.page).innerText(), '')
  await paul.page.goBack()
  await row.waitFor()
  await paul.page.reload()
  assert.notInclude(await row.innerText(), 'Nouveau')
  assert.deepEqual([...lea.errors, ...paul.errors], [])
})

test('The center is read and emptied from the keyboard, thirty at a time', async ({
  assert,
  browserContext,
}) => {
  const { page, errors, giverName } = await givenGift(assert, browserContext, '7b02')
  notify(giverName, 31)
  await page.goto(center())
  await page.getByRole('heading', { level: 1, name: 'Notifications' }).waitFor()
  assert.equal(await news(page).count(), 30)
  assert.deepEqual(await seriousViolations(page), [])

  const pages = page.getByRole('navigation', { name: 'Pages' })
  await tabTo(page.getByRole('button', { name: 'Tout marquer comme lu' }))
  await tabTo(news(page).first())
  await pages.getByRole('link', { name: 'Plus anciennes' }).click()
  await page.waitForURL(`${center()}?page=2`)
  await pages.getByRole('link', { name: 'Plus récentes' }).waitFor()
  assert.equal(await news(page).count(), 1)
  assert.equal(await pages.getByRole('link', { name: 'Plus anciennes' }).count(), 0)

  await tabTo(page.getByRole('button', { name: 'Tout marquer comme lu' }))
  await page.keyboard.press('Enter')
  await page.locator('[role=status]').getByText('Tout est marqué comme lu.').waitFor()
  await page.getByRole('button', { name: 'Tout marquer comme lu' }).waitFor({ state: 'detached' })
  // The button is gone: what follows it takes the focus, not the top of the page.
  assert.isTrue(await page.evaluate(() => document.activeElement?.id === 'main-content'))
  assert.notInclude(await page.locator('.news-list').innerText(), 'Nouveau')
  await tabTo(news(page).first())
  await page.keyboard.press('Enter')
  await page.waitForURL(/\/gifts\/[\w-]+$/)
  assert.deepEqual(errors, [])
})

test('The bell and its number stay readable at {width}px, at {zoom} times the size')
  .with([
    { width: 360, height: 640, zoom: 1 },
    { width: 360, height: 640, zoom: 2 },
    { width: 1280, height: 860, zoom: 1 },
    { width: 1280, height: 860, zoom: 2 },
  ])
  .run(async ({ assert, browserContext }, { width, height, zoom }) => {
    const key = `e1${width === 360 ? 0 : 1}${zoom}`
    const { page, errors, giverName, list } = await givenGift(assert, browserContext, key)
    notify(giverName, 12, 'Oursonnette-aux-très-longues-pattes-sans-espace')
    await page.setViewportSize({ width, height })
    const isPhone = width < 768
    for (const address of [at('/'), list, center(), at('/me')]) {
      await page.goto(address)
      await page.evaluate(
        (size) => (document.documentElement.style.fontSize = size),
        `${16 * zoom}px`
      )
      const link = page.locator('.app-sidebar').getByRole('link', { name: 'Notifications' })
      // On a phone, the center needs no way to itself.
      assert.equal(await bell(page).isVisible(), isPhone && address !== center(), address)
      assert.equal(await link.isVisible(), !isPhone, address)
      if (!isPhone) assert.match(await link.innerText(), /^Notifications\s+12/)
      else if (address !== center()) assert.equal(await bell(page).innerText(), '12')
      if (!isPhone && address === center())
        assert.equal(await link.getAttribute('aria-current'), 'page')
      assert.isAtMost(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        0,
        address
      )
    }
    if (zoom === 1) {
      await page.goto(center())
      assert.deepEqual(await seriousViolations(page), [])
    }
    assert.deepEqual(errors, [])
  })

test('The bell of a phone stays whole next to a large number, and answers like the other buttons', async ({
  assert,
  browserContext,
}) => {
  const { page, errors, giverName, list } = await givenGift(assert, browserContext, '7b0a')
  notify(giverName, 105)
  for (const width of [360, 390])
    for (const zoom of [1, 2])
      for (const address of [at('/'), list, at('/me')]) {
        await page.setViewportSize({ width, height: 800 })
        await page.goto(address)
        await page.evaluate(
          (size) => (document.documentElement.style.fontSize = size),
          `${16 * zoom}px`
        )
        const where = `${address} ${width}px x${zoom}`
        assert.equal(await bell(page).innerText(), '99+', where)
        assert.equal(
          await bell(page).getAttribute('aria-label'),
          'Notifications, 105 nouvelles',
          where
        )
        const { button, icon, count, scrolls } = await bell(page).evaluate((link) => {
          const box = (element: Element) => {
            const { left, right, top, bottom } = element.getBoundingClientRect()
            return { left, right, top, bottom }
          }
          return {
            button: box(link),
            icon: box(link.querySelector('svg')!),
            count: box(link.querySelector('.news-count')!),
            scrolls: document.documentElement.scrollWidth - innerWidth,
          }
        })
        // Three quarters of the bell at least are always seen.
        assert.isAtLeast(count.left, icon.left + (icon.right - icon.left) * 0.75, where)
        assert.isAtMost(count.right, button.right, where)
        assert.isAtLeast(count.top, button.top, where)
        assert.isAtMost(count.bottom, button.bottom, where)
        assert.isAtMost(button.right, width, where)
        assert.isAtLeast(button.right - button.left, 48, where)
        assert.isAtMost(scrolls, 0, where)
      }

  await page.goto(at('/'), { waitUntil: 'networkidle' })
  const painted = (color: string) =>
    page.waitForFunction(
      (expected) =>
        getComputedStyle(document.querySelector('.topbar-bell')!).backgroundColor === expected,
      color
    )
  await painted('rgba(0, 0, 0, 0)')
  await bell(page).hover()
  await painted('rgb(239, 246, 255)')
  await page.mouse.down()
  const accent = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'))
    probe.style.background = 'var(--color-accent)'
    const { backgroundColor } = getComputedStyle(probe)
    probe.remove()
    return backgroundColor
  })
  assert.notEqual(accent, 'rgb(239, 246, 255)')
  await painted(accent)
  await page.mouse.move(5, 400)
  await page.mouse.up()
  assert.equal(
    await page
      .locator('.topbar-bell .news-count')
      .evaluate((el) => getComputedStyle(el).userSelect),
    'none'
  )
  assert.deepEqual(errors, [])
})

test('A page without news that offers the push, left open, is asked again in the neutral view', async ({
  assert,
  browserContext,
}) => {
  await subscribeLocally(browserContext, '7b09')
  const { page, errors, list } = await givenGift(assert, browserContext, '7b09')
  const tabs = await Promise.all(
    [at('/me'), center()].map(async (address) => {
      const tab = await browserContext.newPage()
      tab.setDefaultTimeout(8000)
      await tab.goto(address)
      await tab.getByRole('button', { name: 'Activer', exact: true }).waitFor()
      assert.equal(await tab.locator('.news-count').count(), 0)
      return tab
    })
  )
  await page.goto(list)
  await page.getByRole('button', { name: 'Actions de la liste' }).click()
  await page.getByRole('menuitem', { name: 'Vue neutre' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Vue neutre', exact: true }).click()
  await banner(page).waitFor()
  for (const tab of tabs) {
    await tab.evaluate(() => dispatchEvent(new Event('focus')))
    await tab.getByRole('button', { name: 'Activer', exact: true }).waitFor({ state: 'detached' })
    await tab.locator('.topbar').first().waitFor()
    assert.isFalse(await tab.evaluate(() => document.documentElement.hidden))
  }
  assert.deepEqual(errors, [])
})

test('The neutral view shows no news on any page, nor on those left before it', async ({
  assert,
  browserContext,
}) => {
  const { page, errors, giverName, list } = await givenGift(assert, browserContext, '7b03')
  notify(giverName, 7)
  const elsewhere = await Promise.all(
    [at('/'), at('/me'), center()].map(async (address) => {
      const tab = await browserContext.newPage()
      tab.setDefaultTimeout(8000)
      await tab.goto(address)
      await tab
        .locator('.news-count')
        .filter({ hasText: '7' })
        .first()
        .waitFor({ state: 'attached' })
      return tab
    })
  )
  await page.goto(at('/my-lists'))
  await page.goto(at('/'))
  await page.locator('.news-count').first().waitFor({ state: 'attached' })
  await page.goto(list)
  await page.getByRole('button', { name: 'Actions de la liste' }).click()
  await page.getByRole('menuitem', { name: 'Vue neutre' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Vue neutre', exact: true }).click()
  await banner(page).waitFor()
  await page.waitForLoadState('networkidle')

  const answers = production.recordAnswers()
  const isSilent = async (tab: Page) => {
    await tab.locator('.topbar-bell, .is-neutral').first().waitFor({ state: 'attached' })
    assert.equal(await tab.locator('.news-count, .news-row').count(), 0, tab.url())
    assert.notMatch(await tab.locator('body').innerText(), /nouvelle|Nouveau|Olivette a/)
  }
  for (const tab of elsewhere) {
    await tab.evaluate(() => dispatchEvent(new Event('focus')))
    await tab.waitForURL(/[?&]view=neutral|\/me$|\/$/)
    await tab.waitForFunction(
      () => !document.documentElement.hidden && !document.querySelector('.news-count, .news-row')
    )
    await tab.waitForLoadState('networkidle')
    await isSilent(tab)
  }
  await isSilent(page)
  await bell(page).click()
  await page.getByRole('heading', { level: 1, name: 'Notifications' }).waitFor()
  await banner(page).waitFor()
  await isSilent(page)
  assert.equal(await page.getByText(nothing).count(), 0)
  assert.deepEqual(await seriousViolations(page), [])
  for (const address of [at('/'), at('/my-lists'), at('/gifts'), at('/me'), list, center()]) {
    await page.goto(address)
    await isSilent(page)
  }
  await walkBack(page, () => isSilent(page))
  assert.deepEqual(
    answers.filter((answer) => /"unread"|"isNew"|"push":\{/.test(answer)),
    []
  )

  // « Quitter » brings the news back on the same page.
  await page.goto(center())
  await banner(page).getByRole('button').click()
  await page.getByRole('dialog').locator('button[type=submit]').click()
  await banner(page).waitFor({ state: 'detached' })
  await news(page).first().waitFor()
  assert.equal(await news(page).count(), 7)
  assert.deepEqual(errors, [])
})

test('A page with news made before the neutral view never shows after it, even without its scripts', async ({
  assert,
  browserContext,
}) => {
  const { page, giverName, list } = await givenGift(assert, browserContext, '7b08')
  notify(giverName, 7)
  const late = await browserContext.newPage()
  late.setDefaultTimeout(8000)
  // Nothing but the `<head>` of the page can then take the news away. The service worker would
  // bring the scripts all the same.
  const network = await browserContext.newCDPSession(late)
  await network.send('Network.enable')
  await network.send('Network.setBypassServiceWorker', { bypass: true })
  let lost = 0
  await late.route(/\/assets\/.*\.js$/, (route) => {
    lost++
    return route.abort()
  })
  for (const path of ['/', '/me', '/notifications']) {
    const answer = production.holdAnswer(path)
    const asked = late.goto(at(path)).catch(() => null)
    assert.include(await answer.prepared, 'news-count')
    await page.goto(list)
    await page.getByRole('button', { name: 'Actions de la liste' }).click()
    await page.getByRole('menuitem', { name: 'Vue neutre' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Vue neutre', exact: true }).click()
    await banner(page).waitFor()
    answer.release()
    await asked
    await late.waitForFunction(
      () =>
        document.querySelector('.topbar') &&
        !document.documentElement.hidden &&
        !document.querySelector('.news-count, .news-row')
    )
    assert.isAbove(lost, 0)
    lost = 0
    await banner(page).getByRole('button').click()
    await page.getByRole('dialog').locator('button[type=submit]').click()
    await banner(page).waitFor({ state: 'detached' })
  }
})

test('PWA-5 offline, a notification that does not open says so once, and stays unread', async ({
  assert,
  browserContext,
}) => {
  const { page, giverName } = await givenGift(assert, browserContext, '7b04')
  notify(giverName)
  await page.goto(center(), { waitUntil: 'networkidle' })
  const failure = 'Pas de connexion. Réessaie dans un instant'
  for (const action of [news(page), page.getByRole('button', { name: 'Tout marquer comme lu' })]) {
    await browserContext.setOffline(true)
    await action.click()
    await page.locator('[role=status]').getByText(failure, { exact: true }).waitFor()
    assert.equal(await page.getByText(failure).count(), 1)
    assert.equal(page.url(), center())
    await browserContext.setOffline(false)
    await page.reload({ waitUntil: 'networkidle' })
    assert.include(await news(page).innerText(), 'Nouveau')
  }
})

/** What the browser would ask its push service: no test contacts a real one. */
async function subscribeLocally(context: BrowserContext, path: string) {
  const device = createECDH('prime256v1')
  await context.addInitScript(
    ({ endpoint, p256dh, auth }) => {
      const seen = window as unknown as { asked: string[]; granted: NotificationPermission }
      seen.asked = []
      // This Chromium answers « denied » to everything, whatever it is granted.
      Object.defineProperty(Notification, 'permission', { get: () => seen.granted ?? 'granted' })
      // As the browser would, it outlives the page.
      const subscription = {
        endpoint,
        toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh, auth } }),
        unsubscribe: async () => {
          seen.asked.push('unsubscribe')
          sessionStorage.removeItem('subscribed')
          return true
        },
      } as unknown as PushSubscription
      Notification.requestPermission = async () => {
        seen.asked.push('permission')
        return seen.granted ?? 'granted'
      }
      PushManager.prototype.getSubscription = async () =>
        sessionStorage.getItem('subscribed') ? subscription : null
      PushManager.prototype.subscribe = async (options) => {
        seen.asked.push(`subscribe ${options!.userVisibleOnly} ${options!.applicationServerKey}`)
        sessionStorage.setItem('subscribed', '1')
        return subscription
      }
    },
    {
      endpoint: `https://boutique.test/push/${path}`,
      p256dh: device.generateKeys('base64url', 'uncompressed'),
      auth: randomBytes(16).toString('base64url'),
    }
  )
}

const asked = (page: Page) => page.evaluate(() => (window as unknown as { asked: string[] }).asked)

test('A device is only told after a gesture, by a message that never changes, until it says no', async ({
  assert,
  browserContext,
}) => {
  await using ownerContext = await browserContext.browser()!.newContext(phone)
  await using giverContext = await browserContext.browser()!.newContext(phone)
  await subscribeLocally(giverContext, '7b05')
  const received: Array<{ url: string; headers: Record<string, unknown>; size: number }> = []
  const arrived = Promise.withResolvers<void>()
  production.answerLinks((incoming, outgoing) => {
    let size = 0
    incoming.on('data', (chunk: Buffer) => (size += chunk.length))
    incoming.on('end', () => {
      received.push({ url: incoming.url!, headers: incoming.headers, size })
      outgoing.writeHead(201).end()
      arrived.resolve()
    })
  })
  const owner = await member(assert, ownerContext, 'Olivette-7b05')
  const { page, errors } = await member(assert, giverContext, 'Tancrède-7b05')
  const { list } = shareList('7b05', 'Olivette-7b05', ['Tancrède-7b05'])
  await page.goto(list)
  await page.getByRole('button', { name: 'Je l’offre : Lanterne' }).click()
  await card(page, 'Lanterne').getByText('Tu l’offres · Réservé').waitFor()

  await page.goto(center())
  const enable = page.getByRole('button', { name: 'Activer', exact: true })
  await enable.waitFor()
  await page.waitForLoadState('networkidle')
  assert.deepEqual(await asked(page), [])
  await enable.press('Enter')
  await page.locator('[role=status]').getByText('Cet appareil sera prévenu.').waitFor()
  const disable = page.getByRole('button', { name: 'Désactiver', exact: true })
  await focused(disable)
  const [permission, subscription, ...others] = await asked(page)
  assert.equal(permission, 'permission')
  assert.match(subscription!, /^subscribe true [\w-]{87}$/)
  assert.deepEqual(others, [])
  assert.deepEqual(await seriousViolations(page), [])

  // The same choice is on the page of the Account.
  await page.goto(at('/me'))
  await disable.waitFor()

  await owner.page.goto(list)
  await owner.page.getByRole('button', { name: 'Actions pour Lanterne' }).click()
  await owner.page.getByRole('menuitem', { name: 'Modifier', exact: true }).click()
  await owner.page.getByRole('dialog').getByLabel('Titre').fill('Grande lanterne')
  await owner.page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click()
  await owner.page.getByRole('link', { name: 'Grande lanterne', exact: true }).waitFor()
  await Promise.race([
    arrived.promise,
    pause(8000).then(() => Promise.reject(new Error('No push arrived'))),
  ])
  assert.equal(received[0]!.url, '/push/7b05')
  assert.equal(received[0]!.headers['content-encoding'], 'aes128gcm')
  assert.isAbove(received[0]!.size, 0)

  await disable.press('Enter')
  await page.locator('[role=status]').getByText('Cet appareil ne sera plus prévenu.').waitFor()
  await focused(enable)
  assert.deepEqual(await asked(page), ['unsubscribe'])
  using fixture = new DatabaseSync(production.databasePath, { readOnly: true, timeout: 5000 })
  const left = fixture
    .prepare("SELECT count(*) AS count FROM push_subscriptions WHERE endpoint LIKE '%7b05'")
    .get()
  assert.equal(left!.count, 0)
  assert.deepEqual([...errors, ...owner.errors], [])
})

test('A browser that refuses, or an address that is not one, says so and keeps the button', async ({
  assert,
  browserContext,
}) => {
  await subscribeLocally(browserContext, '7b06')
  const { page, errors } = await member(assert, browserContext, 'Tancrède-7b06')
  await page.goto(at('/me'), { waitUntil: 'networkidle' })
  const enable = page.getByRole('button', { name: 'Activer', exact: true })
  await page.evaluate(() => {
    ;(window as unknown as { granted: string }).granted = 'denied'
  })
  await enable.press('Enter')
  await page
    .locator('[role=status]')
    .getByText('Ton navigateur bloque les notifications.')
    .waitFor()
  assert.deepEqual(await asked(page), ['permission'])
  await focused(enable)

  // Refused by the server: the browser forgets the subscription it had just made.
  await page.evaluate(() => {
    ;(window as unknown as { granted: string }).granted = 'granted'
  })
  await page.route('**/push-subscriptions', (route) =>
    route.fulfill({ status: 422, json: { message: 'Cet appareil ne peut pas être prévenu.' } })
  )
  await enable.press('Enter')
  await page.getByText('Cet appareil ne peut pas être prévenu.').waitFor()
  const calls = await asked(page)
  assert.equal(calls.at(-1), 'unsubscribe')
  await page.unrouteAll()

  await browserContext.setOffline(true)
  await enable.press('Enter')
  await page.getByText('Pas de connexion. Réessaie dans un instant').waitFor()
  await browserContext.setOffline(false)
  await enable.press('Enter')
  await page.getByText('Cet appareil sera prévenu.').waitFor()
  assert.deepEqual(
    errors.filter((error) => !/ERR_INTERNET_DISCONNECTED|status of 422/.test(error)),
    []
  )
})

test('NTF-5 the worker shows the same message whatever it receives, and opens the center: {what}')
  .with([
    { what: 'a readable content', data: '{"title":"CANARY-TITLE","url":"/gifts/CANARY"}' },
    { what: 'an unreadable content', data: '\u0000{CANARY' },
    { what: 'no content', data: '' },
  ])
  .run(async ({ assert, browserContext }, { what, data }) => {
    const name = `Tancrède-7b07-${what.length}`
    const { page, errors } = await member(assert, browserContext, name)
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
    const [worker] = browserContext.serviceWorkers()
    // This browser never shows any: what the worker asks it to show is all there is to read.
    await worker!.evaluate(() => {
      const scope = self as unknown as {
        shown: unknown[]
        registration: { showNotification: (...message: unknown[]) => Promise<void> }
      }
      scope.shown = []
      scope.registration.showNotification = async (...message) => void scope.shown.push(message)
    })
    const cdp = await browserContext.newCDPSession(page)
    const registered = new Promise<string>((resolve) =>
      cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
        const own = registrations.find(({ scopeURL }) => scopeURL === at('/'))
        if (own) resolve(own.registrationId)
      })
    )
    await cdp.send('ServiceWorker.enable')
    await cdp.send('ServiceWorker.deliverPushMessage', {
      origin: production.httpsUrl,
      registrationId: await registered,
      data,
    })
    const shown = await worker!.evaluate(async () => {
      const scope = self as unknown as { shown: unknown[] }
      for (let attempt = 0; attempt < 50 && !scope.shown.length; attempt++)
        await new Promise((resolve) => setTimeout(resolve, 100))
      return scope.shown
    })
    assert.deepEqual(shown, [
      ['Gifts : tu as du nouveau', { icon: '/icons/192.png', tag: 'gifts-news' }],
    ])
    const icon = await page.request.get(at('/icons/192.png'))
    assert.equal(icon.status(), 200)

    const opened = await worker!.evaluate(async () => {
      const scope = self as unknown as { clients: object; ExtendableEvent: typeof Event }
      const seen: unknown[] = []
      const waited: Array<Promise<unknown>> = []
      Object.defineProperty(scope.clients, 'openWindow', {
        configurable: true,
        value: async (address: unknown) => (seen.push(address), null),
      })
      const notification = { close: () => seen.push('closed'), data: { url: '/gifts/CANARY' } }
      const event = Object.assign(new scope.ExtendableEvent('notificationclick'), {
        notification,
        waitUntil: (work: Promise<unknown>) => void waited.push(work),
      })
      dispatchEvent(event)
      await Promise.all(waited)
      return seen
    })
    assert.deepEqual(opened, ['closed', '/notifications'])
    assert.deepEqual(errors, [])
  })
