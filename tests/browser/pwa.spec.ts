/// <reference lib="dom" />
import type { Assert } from '@japa/assert'
import { test } from '@japa/runner'
import type { BrowserContext, Locator, Page } from 'playwright'
import sharp from 'sharp'
import { production } from '../bootstrap.js'
import { preparePasskey } from './enroll.js'
import {
  card,
  member,
  phone,
  seriousViolations,
  shareList,
  sharedBrowser,
  signIn,
  signOut,
  tabTo,
} from './gifts.js'

const failure = 'Pas de connexion. Réessaie dans un instant'

/** Its scripts are there too: a page cut before that is another story. */
const whole = { waitUntil: 'networkidle' } as const

/** Waits for the service worker to answer this page. */
const controlled = (page: Page) =>
  page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')

const photo = async (name = 'photo.png') => ({
  name,
  mimeType: 'image/png',
  buffer: await sharp({ create: { width: 40, height: 30, channels: 3, background: '#c33' } })
    .png()
    .toBuffer(),
})

const cached = (page: Page) =>
  page.evaluate(async () => {
    const names = await caches.keys()
    const stores = await Promise.all(names.map((name) => caches.open(name)))
    const requests = await Promise.all(stores.map((store) => store.keys()))
    return { names, urls: requests.flat().map(({ url }) => url.replace(location.origin, '')) }
  })

/** What the console says of a cut network or of an awaited refusal is not a defect. */
const defects = (errors: string[]) =>
  errors.filter((error) => !/ERR_INTERNET_DISCONNECTED|status of (404|500)/.test(error))

/** One List of « Clairon » open on a browser where the worker answers. */
async function givenList(assert: Assert, context: BrowserContext, key: string) {
  await using ownerContext = await context.browser()!.newContext(phone)
  await member(assert, ownerContext, `Clairon-${key}`)
  const { page, errors } = await member(assert, context, `Doriane-${key}`)
  await controlled(page)
  return { page, errors, ...shareList(key, `Clairon-${key}`, [`Doriane-${key}`]) }
}

test('PWA-4 after the home, a List and a Wish, the browser keeps only /assets/* and /offline', async ({
  assert,
  browserContext,
}) => {
  const { page, errors, list, lantern } = await givenList(assert, browserContext, 'aa01')
  // Wide enough for the links of every page to be there.
  await page.setViewportSize({ width: 1280, height: 800 })
  const heading = page.getByRole('heading', { level: 1 })
  // By a whole page, then by the links of the application.
  for (const url of [`${production.httpsUrl}/`, list, lantern]) {
    const answer = await page.goto(url)
    assert.isTrue(answer!.fromServiceWorker())
    assert.equal(answer!.headers()['cache-control'], 'private, no-store')
  }
  await page.getByRole('link', { name: 'Accueil' }).click()
  await page.getByRole('link', { name: 'Solstice' }).click()
  await page.getByRole('link', { name: 'Lanterne', exact: true }).click()
  await heading.filter({ hasText: 'Lanterne' }).waitFor()

  // Everything else a page could ask for goes by, answered or refused.
  const style = await page.locator('link[rel=stylesheet]').first().getAttribute('href')
  assert.isString(style)
  const statuses = await page.evaluate(
    async (paths) => {
      const answers = await Promise.all(paths.map((path) => fetch(path)))
      return answers.map(({ status }) => status)
    },
    [
      '/manifest.webmanifest',
      '/icons/192.png',
      '/me',
      '/images/019b3f42-8500-7010-8000-000000000060/480',
      '/invitation/unknown',
      '/assets/missing.js',
      '/assets/../me',
      `${style}?from=/link/recovery/secret`,
    ]
  )
  assert.deepEqual(statuses, [200, 200, 200, 404, 404, 404, 200, 200])

  const { names, urls } = await cached(page)
  assert.lengthOf(names, 1)
  assert.include(urls, '/offline')
  assert.include(urls, style!)
  assert.notInclude(urls, '/assets/missing.js')
  assert.isAbove(urls.filter((url) => /^\/assets\/.*\.js$/.test(url)).length, 3)
  assert.deepEqual(
    urls.filter((url) => url !== '/offline' && !/^\/assets\/[\w./-]+\.(js|css|woff2)$/.test(url)),
    []
  )
  assert.deepEqual(defects(errors), [])
})

test('PWA-4 a new version takes the place of the former one, and leaves the open page alone', async ({
  assert,
  browserContext,
}) => {
  const { page, errors, list } = await givenList(assert, browserContext, 'aa02')
  await page.goto(list)
  await page.evaluate(async () => {
    Reflect.set(window, 'kept', true)
    const other = await caches.open('another-application')
    await other.put('/assets/other.js', new Response(''))
  })
  const before = await cached(page)
  const former = before.names.find((name) => name.startsWith('gifts-'))
  let loads = 0
  page.on('load', () => loads++)
  production.rewriteAnswer('/sw.js', (script) => script.replace(former!, 'gifts-next'))
  await page.evaluate(async () => {
    const taken = new Promise((done) =>
      navigator.serviceWorker.addEventListener('controllerchange', done, { once: true })
    )
    const registration = await navigator.serviceWorker.getRegistration()
    await registration!.update()
    await taken
  })
  await controlled(page)
  const { names } = await cached(page)
  assert.sameMembers(names, ['another-application', 'gifts-next'])

  // The page made by the former version still works, without any reload.
  await page.getByRole('button', { name: 'Je l’offre : Lanterne' }).click()
  await card(page, 'Lanterne').getByText('Tu l’offres · Réservé').waitFor()
  assert.isTrue(await page.evaluate(() => Reflect.get(window, 'kept')))
  assert.equal(loads, 0)
  assert.deepEqual(defects(errors), [])
})

test('A link followed from another site opens the page of the Account through the worker', async ({
  assert,
  browserContext,
}) => {
  const { page, list } = await givenList(assert, browserContext, 'aa0b')
  // The same server, but another site: the browser decides which cookies go along.
  await page.goto(`${production.httpsUrl.replace('localhost', '127.0.0.1')}/offline`)
  await page.evaluate((url) => location.assign(url), list)
  await page.getByRole('heading', { name: 'Solstice', level: 1 }).waitFor()
  assert.equal(page.url(), list)
  await controlled(page)
})

test('PWA-5 offline, a reload shows the offline page, and « Réessayer » comes back at {width}px')
  .with([
    { key: 'aa03', width: 390, height: 844, zoom: 1 },
    { key: 'aa04', width: 1280, height: 800, zoom: 1 },
    { key: 'aa05', width: 360, height: 640, zoom: 2 },
  ])
  .run(async ({ assert, browserContext }, { key, width, height, zoom }) => {
    const { page, errors, list } = await givenList(assert, browserContext, key)
    await page.setViewportSize({ width, height })
    await page.goto(list, whole)
    await browserContext.setOffline(true)
    const asked: string[] = []
    page.on('request', (request) => asked.push(request.url()))
    await page.reload()
    await page.getByRole('heading', { name: 'Pas de connexion', level: 1 }).waitFor()
    assert.equal(page.url(), list)
    assert.deepEqual(asked, [list])
    assert.notInclude(await page.content(), 'Solstice')
    assert.deepEqual(await seriousViolations(page), [])

    await page.evaluate((size) => (document.documentElement.style.fontSize = size), `${zoom}00%`)
    const retry = page.getByRole('button', { name: 'Réessayer' })
    const measured = await retry.evaluate((button) => {
      const { left, right, bottom, height: tall } = button.getBoundingClientRect()
      return {
        tall,
        size: Number.parseFloat(getComputedStyle(button).fontSize),
        visible: left >= 0 && right <= innerWidth && bottom <= innerHeight,
        fits: document.documentElement.scrollWidth <= innerWidth,
      }
    })
    assert.isAtLeast(measured.tall, 48)
    assert.isAtLeast(measured.size, 18 * zoom)
    assert.isTrue(measured.visible && measured.fits)

    // Still cut: the same page. Back: the List, at the same address.
    await tabTo(retry)
    await Promise.all([page.waitForEvent('load'), page.keyboard.press('Enter')])
    await page.getByRole('heading', { name: 'Pas de connexion' }).waitFor()
    await browserContext.setOffline(false)
    await tabTo(retry)
    await page.keyboard.press('Enter')
    await page.getByRole('heading', { name: 'Solstice', level: 1 }).waitFor()
    assert.equal(page.url(), list)
    assert.deepEqual(defects(errors), [])
  })

test('PWA-5 offline, nothing of the former Account comes back', async ({
  assert,
  browserContext,
}) => {
  const browser = await sharedBrowser(assert, browserContext, 'aa06')
  const tab = await browserContext.newPage()
  await tab.goto(browser.list)
  await tab.getByRole('link', { name: 'Lanterne', exact: true }).click()
  await tab.waitForURL(browser.lantern)
  await tab.getByText('Tu l’offres · Réservé').waitFor()
  await controlled(tab)
  await signOut(browser.giver)
  await signIn(browser.owner, browser.ownerName)
  await browserContext.setOffline(true)
  const offline = tab.getByRole('heading', { name: 'Pas de connexion' })
  for (const move of [
    () => tab.evaluate(() => dispatchEvent(new Event('focus'))),
    () => tab.goBack(),
    () => tab.reload(),
    () => tab.goForward(),
  ]) {
    await move()
    await offline.waitFor()
    assert.notInclude(await tab.content(), 'Tu l’offres')
  }
})

test('PWA-5 offline, a form says so and keeps what was typed', async ({
  assert,
  browserContext,
}) => {
  const { page, errors } = await member(assert, browserContext, 'Doriane-aa07')
  await controlled(page)
  await page.goto(`${production.httpsUrl}/my-lists`, whole)
  await page.getByRole('button', { name: 'Créer une liste', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nom', { exact: true }).fill('Solstice')
  await browserContext.setOffline(true)
  await page.keyboard.press('Enter')
  await dialog.getByRole('alert').getByText(failure, { exact: true }).waitFor()
  assert.equal(await page.getByText(failure).count(), 1)
  assert.equal(await dialog.getByLabel('Nom', { exact: true }).inputValue(), 'Solstice')

  await browserContext.setOffline(false)
  await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: 'Solstice', level: 1 }).waitFor()

  // A Wish and its photo, in the other kind of panel.
  await page.getByRole('button', { name: 'Ajouter un souhait', exact: true }).click()
  await dialog.getByLabel('Titre').fill('Lanterne')
  await browserContext.setOffline(true)
  await dialog
    .locator('input[type=file]')
    .first()
    .setInputFiles(await photo())
  const refusals = dialog.getByRole('alert').getByText(failure, { exact: true })
  await refusals.waitFor()
  assert.equal(await page.getByText(failure).count(), 1)
  await dialog.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await dialog.locator('input[type=file]:focus').waitFor()
  await refusals.waitFor()
  assert.equal(await page.getByText(failure).count(), 1)
  assert.equal(await dialog.getByLabel('Titre').inputValue(), 'Lanterne')

  // The server is there but fails: its own message, not the one of a cut network.
  await browserContext.setOffline(false)
  await page.route('**/images', (route) => route.fulfill({ status: 500, json: {} }))
  await dialog
    .locator('input[type=file]')
    .first()
    .setInputFiles(await photo())
  await dialog.getByText('La photo n’est pas partie. Réessaie.').waitFor()
  assert.equal(await refusals.count(), 0)
  await dialog.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await page.getByRole('heading', { name: 'Lanterne', level: 3 }).waitFor()
  assert.deepEqual(defects(errors), [])
})

test('PWA-5 offline, « Saisir un code » says so in the form and keeps the code', async ({
  assert,
  browserContext,
}) => {
  const page = await browserContext.newPage()
  page.setDefaultTimeout(8000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`${production.httpsUrl}/device`, whole)
  await controlled(page)
  const code = page.getByLabel('Code d’appareil')
  await code.fill('ABCDE FGHJK')
  await browserContext.setOffline(true)
  await page.keyboard.press('Enter')
  await page.locator('form').getByRole('alert').getByText(failure, { exact: true }).waitFor()
  assert.equal(await page.getByText(failure).count(), 1)
  assert.equal(await code.inputValue(), 'ABCDE FGHJK')

  await browserContext.setOffline(false)
  await page.getByRole('button', { name: 'Continuer', exact: true }).click()
  await page.waitForURL('**/device/ABCDEFGHJK')
  assert.deepEqual(errors, [])
})

/** « Saisir un code », ready, with every address the page takes and every request that carries a code. */
async function codeForm(context: BrowserContext) {
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  const errors: string[] = []
  const addresses: string[] = []
  const lookups: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('framenavigated', (frame) => addresses.push(frame.url()))
  context.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (/^\/device\/./.test(pathname)) lookups.push(pathname)
  })
  await page.goto(`${production.httpsUrl}/device`, whole)
  await controlled(page)
  return {
    page,
    errors,
    addresses,
    lookups,
    code: page.getByLabel('Code d’appareil'),
    submit: page.getByRole('button', { name: 'Continuer', exact: true }),
    alert: page.locator('form').getByRole('alert'),
  }
}

const carriesCode = (url: URL) => url.searchParams.has('code')

test('PWA-5 « Saisir un code » keeps the code when the very request that carries it is cut', async ({
  assert,
  browserContext,
}) => {
  const { page, errors, addresses, lookups, code, submit, alert } = await codeForm(browserContext)
  await code.fill('ABCDE FGHJK')
  let cuts = 0
  await browserContext.route(carriesCode, (route) => {
    cuts++
    return route.abort('internetdisconnected')
  })
  await submit.click()
  await alert.getByText(failure, { exact: true }).waitFor()
  await page.assertVisible(alert.and(page.locator(':focus')))
  assert.equal(cuts, 1)
  assert.equal(await page.getByText(failure).count(), 1)
  assert.equal(await code.inputValue(), 'ABCDE FGHJK')
  assert.equal(new URL(page.url()).pathname, '/device')

  // A refused code: the page of a refused link, asked once, at the address without the form's query.
  await browserContext.unroute(carriesCode)
  await submit.click()
  await page.getByRole('heading', { name: 'Ce lien n’est plus valable', level: 1 }).waitFor()
  assert.equal(await page.title(), 'Ce lien n’est plus valable - Gifts')
  await page.getByText('Pour un lien d’appareil, crée un autre code depuis ton Compte.').waitFor()
  assert.equal(new URL(page.url()).pathname, '/device/ABCDEFGHJK')
  assert.deepEqual(lookups, ['/device/ABCDEFGHJK'])
  assert.deepEqual(
    addresses.filter((address) => address.includes('?')),
    []
  )
  await page.getByRole('link', { name: 'Se connecter' }).click()
  await page.waitForURL('**/login')
  assert.deepEqual(errors, [])
})

test('PWA-5 « Saisir un code » keeps the code when the page that follows cannot load', async ({
  assert,
  browserContext,
}) => {
  const { page: owner } = await member(assert, browserContext, 'Ondine-aa13')
  await owner.goto(`${production.httpsUrl}/me`)
  await owner.getByRole('button', { name: 'Ajouter un appareil' }).click()
  const valid = await owner.locator('#device-dialog code').innerText()

  await using guest = await browserContext.browser()!.newContext({ ignoreHTTPSErrors: true })
  const { page, errors, addresses, lookups, code, submit, alert } = await codeForm(guest)
  await code.fill(valid)
  const script = /\/assets\/invitation-[^/]+\.js$/
  await guest.route(script, (route) => route.abort('internetdisconnected'))
  await submit.click()
  await alert.getByText(failure, { exact: true }).waitFor()
  assert.equal(await code.inputValue(), valid)
  assert.equal(new URL(page.url()).pathname, '/device')

  await guest.unroute(script)
  lookups.length = 0
  await submit.click()
  await page.getByRole('button', { name: 'Ajouter cet appareil' }).waitFor()
  assert.equal(new URL(page.url()).pathname, `/device/${valid}`)
  assert.deepEqual(lookups, [`/device/${valid}`])
  assert.deepEqual(
    addresses.filter((address) => address.includes('?')),
    []
  )
  assert.deepEqual(errors, [])
})

test('AUTH-13 « Saisir un code » keeps the code when too many were tried', async ({
  assert,
  browserContext,
}) => {
  const { page, errors, code, submit, alert } = await codeForm(browserContext)
  await code.fill('ABCDE FGHJK')
  // The other tests share this address, hence its limit: the answer is the one of devices.spec.ts.
  await browserContext.route(carriesCode, (route) =>
    route.fulfill({
      status: 429,
      json: { message: 'Trop de tentatives. Réessaie dans un instant.' },
    })
  )
  await submit.click()
  await alert.getByText('Trop de tentatives. Réessaie dans un instant.', { exact: true }).waitFor()
  await page.assertVisible(alert.and(page.locator(':focus')))
  assert.equal(await code.inputValue(), 'ABCDE FGHJK')
  assert.equal(new URL(page.url()).pathname, '/device')
  assert.deepEqual(errors, [])
})

test('PWA-5 « Saisir un code » does not call an error of the server a cut network', async ({
  assert,
  browserContext,
}) => {
  const { page, errors, code, submit, alert } = await codeForm(browserContext)
  await code.fill('ABCDE FGHJK')
  // What a proxy answers when the application behind it does not.
  await browserContext.route(carriesCode, (route) =>
    route.fulfill({ status: 502, contentType: 'text/html', body: '<h1>502 Bad Gateway</h1>' })
  )
  await submit.click()
  await alert.getByText('Un problème est survenu', { exact: true }).waitFor()
  await page.assertVisible(alert.and(page.locator(':focus')))
  assert.equal(await page.getByText('Pas de connexion').count(), 0)
  assert.equal(await page.getByText('Bad Gateway').count(), 0)
  assert.equal(await code.inputValue(), 'ABCDE FGHJK')
  assert.equal(new URL(page.url()).pathname, '/device')
  assert.deepEqual(errors, [])
})

test('AUTH-10 a code typed while connected to another Account offers to sign out', async ({
  assert,
  browserContext,
}) => {
  const { page: owner } = await member(assert, browserContext, 'Ondine-aa14')
  await owner.goto(`${production.httpsUrl}/me`)
  await owner.getByRole('button', { name: 'Ajouter un appareil' }).click()
  const valid = await owner.locator('#device-dialog code').innerText()

  await using other = await browserContext.browser()!.newContext({ ignoreHTTPSErrors: true })
  await member(assert, other, 'Pastel-aa14')
  const { page, errors, code, submit } = await codeForm(other)
  await code.fill(valid)
  await submit.click()
  await page
    .getByRole('heading', { name: 'Session ouverte au nom de Pastel-aa14', level: 1 })
    .waitFor()
  assert.equal(await page.title(), 'Session déjà ouverte - Gifts')
  assert.equal(await page.getByText('Ondine-aa14').count(), 0)
  await page.getByRole('button', { name: 'Se déconnecter' }).click()
  await page.waitForURL('**/login')
  assert.deepEqual(errors, [])
})

/** The form of a new Wish, in a new List: the network can be cut. */
async function wishForm(assert: Assert, context: BrowserContext, name: string) {
  const { page, errors } = await member(assert, context, name)
  await controlled(page)
  await page.goto(`${production.httpsUrl}/my-lists`, whole)
  const dialog = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Créer une liste', exact: true }).click()
  await dialog.getByLabel('Nom', { exact: true }).fill('Solstice')
  await page.keyboard.press('Enter')
  const add = page.getByRole('button', { name: 'Ajouter un souhait', exact: true })
  await add.click()
  await dialog.getByLabel('Titre').fill('Lanterne')
  await page.waitForLoadState('networkidle')
  return {
    page,
    errors,
    dialog,
    add,
    submit: dialog.getByRole('button', { name: 'Ajouter', exact: true }),
    files: dialog.locator('input[type=file]'),
    wish: (title: string) => page.getByRole('heading', { name: title, level: 3 }),
    /** The panel says this, and nothing else. */
    async says(text: string) {
      const alerts = dialog.getByRole('alert')
      await alerts.getByText(text, { exact: true }).first().waitFor()
      const texts = await alerts.allInnerTexts()
      assert.deepEqual(texts.filter(Boolean), [text])
    },
  }
}

test('PWA-5 a photo cut by the network leaves with the form, never forgotten', async ({
  assert,
  browserContext,
}) => {
  const form = await wishForm(assert, browserContext, 'Doriane-aa0c')
  const { page, dialog, submit, files, says, wish } = form
  await browserContext.setOffline(true)
  await files.first().setInputFiles(await photo())
  await says(failure)

  // The network is back, but not for the photo: nothing is created without it.
  await browserContext.setOffline(false)
  const sent: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST') sent.push(new URL(request.url()).pathname)
  })
  await page.route('**/images', (route) => route.abort('internetdisconnected'))
  await submit.click()
  await dialog.locator('input[type=file]:focus').or(wish('Lanterne')).waitFor()
  assert.deepEqual(sent, ['/images'])
  await says(failure)

  await page.unroute('**/images')
  await submit.click()
  await wish('Lanterne').waitFor()
  assert.deepEqual(sent.slice(0, 2), ['/images', '/images'])
  assert.lengthOf(sent, 3)
  await page.locator('main img[src^="/images/"]').first().waitFor()

  // Given up, the photo cut by the network leaves the former one in place.
  await page.getByRole('button', { name: 'Actions pour Lanterne', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Modifier', exact: true }).click()
  const preview = dialog.locator('.photo-preview img').first()
  await preview.waitFor()
  await page.waitForLoadState('networkidle')
  await browserContext.setOffline(true)
  await files.first().setInputFiles(await photo())
  await says(failure)
  const giveUp = dialog.getByRole('button', { name: 'Retirer la photo', exact: true })
  await giveUp.click()
  assert.equal(await dialog.getByText(failure).count(), 0)
  assert.isTrue(await preview.isVisible())
  await giveUp.click()
  await preview.waitFor({ state: 'detached' })
  await browserContext.setOffline(false)
  await dialog.getByRole('button', { name: 'Annuler', exact: true }).click()

  // Nor does it hold the form any longer.
  await form.add.click()
  await dialog.getByLabel('Titre').fill('Écharpe')
  await page.waitForLoadState('networkidle')
  await browserContext.setOffline(true)
  await files.first().setInputFiles(await photo())
  await says(failure)
  await giveUp.click()
  assert.equal(await dialog.getByText(failure).count(), 0)
  await files.first().setInputFiles(await photo())
  await says(failure)

  // Refused by the server when it leaves again: the form stops there and says so.
  await browserContext.setOffline(false)
  await page.route('**/images', (route) => route.fulfill({ status: 500, json: {} }))
  sent.length = 0
  await submit.click()
  await dialog.locator('input[type=file]:focus').or(wish('Écharpe')).waitFor()
  assert.deepEqual(sent, ['/images'])
  await says('La photo n’est pas partie. Réessaie.')
  await submit.click()
  await wish('Écharpe').waitFor()
  assert.lengthOf(sent, 2)
  assert.notEqual(sent[1], '/images')
  assert.deepEqual(defects(form.errors), [])
})

test('PWA-5 offline, a panel says so once, whatever failed in it', async ({
  assert,
  browserContext,
}) => {
  const form = await wishForm(assert, browserContext, 'Doriane-aa0e')
  const { page, dialog, submit, files, says } = form
  await dialog.getByRole('button', { name: 'Ajouter une version', exact: true }).click()
  await dialog.getByLabel('Nom', { exact: true }).first().fill('Rouge')
  await dialog.getByLabel('Nom', { exact: true }).last().fill('Bleue')
  await browserContext.setOffline(true)
  await submit.click()
  await says(failure)
  // The last failure takes the place of the former one.
  for (const rank of [0, 1]) {
    await files.nth(rank).setInputFiles(await photo())
    await files.nth(rank).and(page.locator('[aria-invalid=true]')).waitFor()
    await says(failure)
  }

  // Both photos leave with the form.
  await browserContext.setOffline(false)
  const answers: number[] = []
  page.on('response', (response) => {
    if (response.url().endsWith('/images')) answers.push(response.status())
  })
  await submit.click()
  await form.wish('Lanterne').waitFor()
  assert.lengthOf(answers, 2)
  assert.deepEqual(defects(form.errors), [])
})

test('PWA-5 offline, every other action says so once, where it is read', async ({
  assert,
  browserContext,
}) => {
  const { page, errors, list } = await givenList(assert, browserContext, 'aa08')
  const dialog = page.getByRole('dialog')
  const offline = async (action: Locator, area: Page | Locator = page) => {
    await page.waitForLoadState('networkidle')
    await browserContext.setOffline(true)
    await action.click()
    await area.locator('[role=alert], [role=status]').getByText(failure, { exact: true }).waitFor()
    assert.equal(await page.getByText(failure).count(), 1)
    await browserContext.setOffline(false)
  }
  const button = (name: string) => page.getByRole('button', { name, exact: true })

  await page.goto(list, whole)
  await offline(button('Je l’offre : Lanterne'))
  await page.reload(whole)
  await offline(page.getByRole('link', { name: 'Lanterne', exact: true }))
  assert.equal(page.url(), list)
  await page.reload(whole)
  await button('Actions de la liste').click()
  await page.getByRole('menuitem', { name: 'Vue neutre' }).click()
  await offline(dialog.locator('button[type=submit]'))

  await page.goto(`${production.httpsUrl}/me`, whole)
  await button('Modifier mon nom et mon avatar').click()
  await dialog.getByLabel('Nom').fill('Dorine')
  await offline(dialog.locator('button[type=submit]'), dialog)
  assert.equal(await dialog.getByLabel('Nom').inputValue(), 'Dorine')
  await page.reload(whole)
  await page.getByRole('button', { name: /^Actions pour/ }).click()
  await page.getByRole('menuitem', { name: /^Renommer/ }).click()
  await dialog.getByLabel('Nom de l’appareil').fill('Téléphone')
  await offline(dialog.locator('button[type=submit]'), dialog)
  assert.equal(await dialog.getByLabel('Nom de l’appareil').inputValue(), 'Téléphone')
  await page.reload(whole)

  // Signing out needs the network: the page says that it did not happen.
  await offline(button('Se déconnecter'))
  await button('Se déconnecter').click()
  await button('Se connecter').waitFor()
  await offline(button('Se connecter'))
  await page.route('**/login/options', (route) => route.fulfill({ status: 500, json: {} }))
  await button('Se connecter').click()
  await page.getByRole('alert').filter({ hasNotText: failure }).waitFor()
  assert.equal(await page.getByText(failure).count(), 0)
  assert.deepEqual(defects(errors), [])
})

test('A passkey given up is not a cut network', async ({ assert, browserContext }) => {
  const page = await preparePasskey(browserContext)
  await page.goto(`${production.httpsUrl}/login`)
  await page.evaluate(() => {
    navigator.credentials.get = () => Promise.reject(new DOMException('', 'NotAllowedError'))
  })
  await page.getByRole('button', { name: 'Se connecter' }).click()
  const alert = page.getByRole('alert')
  await alert.and(page.locator(':focus')).waitFor()
  assert.notInclude(await alert.innerText(), 'Pas de connexion')
})

const agents = {
  iPhone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
  Android:
    'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Mobile Safari/537.36',
}

test('The help to install is there from the first paint, and never in the installed app: {device}')
  .with([
    { device: 'iPhone' as const, key: 'aa09' },
    { device: 'Android' as const, key: 'aa0a' },
  ])
  .run(async ({ assert, browserContext }, { device, key }) => {
    await using context = await browserContext
      .browser()!
      .newContext({ ...phone, userAgent: agents[device] })
    const { page, errors } = await member(assert, context, `Doriane-${key}`)
    const help = page.getByRole('region', { name: 'Ajouter Gifts à l’écran d’accueil' })
    await help.waitFor()
    await page.reload()
    await page.getByRole('heading', { name: `Bonjour Doriane-${key}` }).waitFor()
    assert.equal(await help.count(), 0)

    const answer = await page.goto(`${production.httpsUrl}/me`)
    assert.include(await answer!.text(), 'Ajouter Gifts à l’écran d’accueil')
    await help.waitFor()
    const text = await help.innerText()
    assert.include(text, device === 'iPhone' ? 'Partager' : '⋮')
    assert.equal(text.includes('reconnecte-toi une fois'), device === 'iPhone')
    assert.notMatch(text, /passkey|notification/i)
    assert.deepEqual(await seriousViolations(page), [])
    for (const [width, height, size] of [
      [390, 844, '100%'],
      [1280, 800, '100%'],
      [360, 640, '200%'],
    ] as const) {
      await page.setViewportSize({ width, height })
      await page.evaluate(
        (value) => document.documentElement.style.setProperty('font-size', value, 'important'),
        size
      )
      assert.isTrue(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    }

    // Chromium cannot play the installed app: the styles written for it are applied to this page.
    const applied = await page.evaluate(() => {
      const rules = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules])
      const installed = rules.filter(
        (rule) =>
          rule instanceof CSSMediaRule && rule.conditionText === '(display-mode: standalone)'
      ) as CSSMediaRule[]
      for (const { media } of installed) media.mediaText = 'all'
      return installed.length
    })
    assert.isAbove(applied, 0)
    assert.isFalse(await page.getByText('écran d’accueil').first().isVisible())
    assert.isTrue(await page.getByRole('heading', { name: 'Mes appareils' }).isVisible())
    assert.deepEqual(errors, [])
  })

test('The help to install does not come back with « Précédent »', async ({
  assert,
  browserContext,
}) => {
  await using context = await browserContext
    .browser()!
    .newContext({ ...phone, userAgent: agents.Android })
  const { page, errors } = await member(assert, context, 'Doriane-aa0d')
  const help = page.getByRole('region', { name: 'Ajouter Gifts à l’écran d’accueil' })
  const home = page.getByRole('heading', { name: 'Bonjour Doriane-aa0d' })
  await page.waitForLoadState('networkidle')
  // Still there while the page stays open.
  assert.isTrue(await help.isVisible())
  await page.getByRole('link', { name: 'Mes cadeaux' }).click()
  await page.waitForURL('**/gifts')
  await home.waitFor({ state: 'detached' })
  await page.goBack()
  await home.waitFor()
  assert.equal(await help.count(), 0)
  assert.deepEqual(errors, [])
})

test('PWA-5 « Saisir un code » keeps the code when the application was updated, then the network cut', async ({
  assert,
  browserContext,
}) => {
  const { page, errors, addresses, lookups, code, submit, alert } = await codeForm(browserContext)
  await code.fill('ABCDE FGHJK')
  // The page comes from another version than the server, which asks for a whole new page.
  let isOutdated = true
  let cut = true
  await browserContext.route(carriesCode, async (route) => {
    if (!isOutdated) return route.fallback()
    const headers = { ...route.request().headers(), 'x-inertia-version': 'before' }
    const answer = await route.fetch({ headers })
    assert.equal(answer.status(), 409)
    if (cut) await browserContext.setOffline(true)
    // The new page is of the version of the server.
    else isOutdated = false
    await route.fulfill({ response: answer })
  })
  await submit.click()
  await alert.getByText(failure, { exact: true }).waitFor()
  await page.assertVisible(alert.and(page.locator(':focus')))
  assert.equal(await code.inputValue(), 'ABCDE FGHJK')
  assert.equal(new URL(page.url()).pathname, '/device')
  assert.deepEqual(lookups, [])

  cut = false
  await browserContext.setOffline(false)
  await submit.click()
  await page.getByRole('heading', { name: 'Ce lien n’est plus valable', level: 1 }).waitFor()
  assert.equal(new URL(page.url()).pathname, '/device/ABCDEFGHJK')
  // A whole page is seen twice here: asked by the tab, then by its service worker.
  assert.deepEqual([...new Set(lookups)], ['/device/ABCDEFGHJK'])
  assert.deepEqual(
    addresses.filter((address) => address.includes('?')),
    []
  )
  assert.deepEqual(errors, [])
})

/** What this tab keeps, besides what its page holds in memory. */
const keptIn = (page: Page) =>
  page.evaluate(() =>
    JSON.stringify([{ ...sessionStorage }, { ...localStorage }, history.state, window.name])
  )

/** Submits a code from an outdated page, and cuts the network once the server is found there. */
async function cutWhileReloading(
  browserContext: BrowserContext,
  { page, code, submit }: Awaited<ReturnType<typeof codeForm>>
) {
  await code.fill('ABCDE FGHJK')
  let isOutdated = true
  await browserContext.route(carriesCode, async (route) => {
    const headers = { ...route.request().headers() }
    if (isOutdated) headers['x-inertia-version'] = 'before'
    isOutdated = false
    await route.fulfill({ response: await route.fetch({ headers, maxRedirects: 0 }) })
  })
  // The server still answers the page that asks, then nothing leaves any more.
  await browserContext.route('**/device', async (route) => {
    if (route.request().method() !== 'HEAD') return route.fallback()
    const answer = await route.fetch()
    await browserContext.setOffline(true)
    await route.fulfill({ response: answer })
  })
  await submit.click()
  await page.getByRole('heading', { name: 'Pas de connexion' }).waitFor()
}

test('PWA-5 « Saisir un code » keeps the code out of the address when the network cuts while the new page loads', async ({
  assert,
  browserContext,
}) => {
  const form = await codeForm(browserContext)
  const { page, errors, addresses, lookups } = form
  await cutWhileReloading(browserContext, form)
  assert.equal(new URL(page.url()).pathname, '/device')
  assert.deepEqual(lookups, [])

  await browserContext.setOffline(false)
  await page.getByRole('button', { name: 'Réessayer' }).click()
  await page.getByRole('heading', { name: 'Ce lien n’est plus valable', level: 1 }).waitFor()
  assert.equal(new URL(page.url()).pathname, '/device/ABCDEFGHJK')
  assert.deepEqual([...new Set(lookups)], ['/device/ABCDEFGHJK'])
  assert.deepEqual(
    addresses.filter((address) => address.includes('?')),
    []
  )
  assert.isNull(await page.evaluate(() => sessionStorage.getItem('gifts-device-code')))
  assert.notInclude(await keptIn(page), 'FGHJK')
  assert.deepEqual(errors, [])
})

test('PWA-5 « Saisir un code » forgets a code given up without network: {left}, then back {back}')
  .with([
    { left: 'for another address', back: 'by its address' },
    { left: 'for another address', back: 'by « Précédent »' },
    { left: 'by its own address', back: 'by its address' },
    { left: 'for another address', back: 'in the memory of the browser' },
  ])
  .run(async ({ assert, browserContext }, { left, back }) => {
    const form = await codeForm(browserContext)
    const { page, errors, lookups, code } = form
    await cutWhileReloading(browserContext, form)
    assert.notInclude(await keptIn(page), 'FGHJK')
    const carried: string[] = []
    browserContext.on('request', (request) => {
      if (carriesCode(new URL(request.url()))) carried.push(request.url())
    })
    // Chromium cannot play this one here: the page is only told that it is left.
    const isRemembered = back === 'in the memory of the browser'
    if (isRemembered) {
      await page.evaluate(() => dispatchEvent(new Event('pagehide')))
    } else if (left === 'for another address') {
      await page.goto(`${production.httpsUrl}/login`)
      await page.getByRole('heading', { name: 'Pas de connexion' }).waitFor()
    }
    await browserContext.setOffline(false)
    if (back === 'by « Précédent »') await page.goBack(whole)
    else if (!isRemembered) await page.goto(`${production.httpsUrl}/device`, whole)
    // Kept by the browser, the page without network is still there: its button asks again.
    const retry = page.getByRole('button', { name: 'Réessayer' })
    await code.or(retry).waitFor()
    if (await retry.isVisible()) await retry.click()
    await code.waitFor()
    await page.waitForLoadState('networkidle')
    assert.equal(await code.inputValue(), '')
    assert.notInclude(await keptIn(page), 'FGHJK')
    assert.equal(new URL(page.url()).pathname, '/device')
    assert.deepEqual([carried, lookups], [[], []])
    assert.deepEqual(errors, [])
  })

test('PWA-5 « Saisir un code » forgets a code given up while « Réessayer » loads', async ({
  assert,
  browserContext,
}) => {
  const form = await codeForm(browserContext)
  const { page, errors, lookups, code } = form
  await cutWhileReloading(browserContext, form)
  await browserContext.setOffline(false)
  const { prepared, release } = production.holdAnswer('/device')
  const retry = page.getByRole('button', { name: 'Réessayer' })
  // Its page does not come: nothing waits for it.
  await retry.click({ noWaitAfter: true })
  await prepared
  await page.goto(`${production.httpsUrl}/login`, whole)
  await browserContext.setOffline(true)
  await page.goBack()
  await retry.waitFor()
  assert.equal(new URL(page.url()).pathname, '/device')
  assert.notInclude(await keptIn(page), 'FGHJK')

  release()
  await browserContext.setOffline(false)
  await retry.click()
  await code.waitFor()
  await page.waitForLoadState('networkidle')
  assert.equal(await code.inputValue(), '')
  assert.deepEqual(lookups, [])
  assert.deepEqual(errors, [])
})

test('PWA-5 « Saisir un code » forgets a code given up {left}, then back {back}')
  .with([
    { left: 'on the error page of the browser', back: 'by its address' },
    { left: 'on the error page of the browser', back: 'by « Précédent »' },
    { left: 'while the new page loads', back: 'by its address' },
    { left: 'while the new page loads', back: 'by « Précédent »' },
  ])
  .run(async ({ assert, browserContext }, { left, back }) => {
    // No service worker: nothing of the application runs once the network is cut.
    await using context = await browserContext
      .browser()!
      .newContext({ ignoreHTTPSErrors: true, serviceWorkers: 'block' })
    const page = await context.newPage()
    const lookups: string[] = []
    context.on('request', (request) => {
      const url = new URL(request.url())
      if (/^\/device\/./.test(url.pathname)) lookups.push(url.pathname)
    })
    await page.goto(`${production.httpsUrl}/device`, whole)
    const code = page.getByLabel('Code d’appareil')
    await code.fill('ABCDE FGHJK')
    await context.route(carriesCode, async (route) => {
      const headers = { ...route.request().headers(), 'x-inertia-version': 'before' }
      await route.fulfill({ response: await route.fetch({ headers, maxRedirects: 0 }) })
    })
    const reloading = Promise.withResolvers<void>()
    await context.route('**/device', async (route) => {
      if (route.request().method() === 'HEAD') return route.fallback()
      if (left === 'on the error page of the browser') await route.abort('internetdisconnected')
      reloading.resolve()
    })
    await page.getByRole('button', { name: 'Continuer', exact: true }).click()
    await reloading.promise
    await context.unroute('**/device')
    await context.unroute(carriesCode)
    await page.goto(`${production.httpsUrl}/login`, whole)
    assert.notInclude(await keptIn(page), 'FGHJK')
    if (back === 'by « Précédent »') await page.goBack(whole)
    else await page.goto(`${production.httpsUrl}/device`, whole)
    await code.waitFor()
    await page.waitForLoadState('networkidle')
    assert.equal(await code.inputValue(), '')
    assert.notInclude(await keptIn(page), 'FGHJK')
    assert.equal(new URL(page.url()).pathname, '/device')
    assert.deepEqual(lookups, [])
  })

test('PWA-5 « Saisir un code » asks for a new page once, then says so and keeps the code', async ({
  assert,
  browserContext,
}) => {
  const { page, lookups, code, submit, alert } = await codeForm(browserContext)
  await code.fill('ABCDE FGHJK')
  let asked = 0
  await browserContext.route(carriesCode, async (route) => {
    asked++
    const headers = { ...route.request().headers(), 'x-inertia-version': 'before' }
    await route.fulfill({ response: await route.fetch({ headers }) })
  })
  await submit.click()
  await page.assertVisible(alert.filter({ hasText: /\S/ }))
  await page.waitForLoadState('networkidle')
  assert.equal(asked, 2)
  assert.equal(await code.inputValue(), 'ABCDE FGHJK')
  assert.equal(new URL(page.url()).pathname, '/device')
  assert.deepEqual(lookups, [])
})
