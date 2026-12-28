/// <reference lib="dom" />
import { DatabaseSync } from 'node:sqlite'
import AxeBuilder from '@axe-core/playwright'
import { mkdir } from 'node:fs/promises'
import { test } from '@japa/runner'
import type { Assert } from '@japa/assert'
import type { BrowserContext, Page } from 'playwright'
import { production } from '../bootstrap.js'
import { enroll, preparePasskey } from './enroll.js'
import { forgetAssets, signIn, signOut } from './gifts.js'

async function goToAccount(page: Page) {
  await page.getByRole('link', { name: 'Moi', exact: true }).click()
  await page.getByRole('heading', { name: 'Moi', exact: true }).waitFor()
}

test('AUTH-1 enrolls a discoverable passkey for the named Person and signs in', async ({
  assert,
  browserContext,
}) => {
  const page = await enroll(assert, browserContext, 'Azélune')
  await page.reload()
  await page.getByRole('heading', { name: 'Bonjour Azélune' }).waitFor()
  assert.equal(new URL(page.url()).pathname, '/')
})

test('AUTH-2 signs in again with a passkey after logout without asking for an identity', async ({
  assert,
  browserContext,
}) => {
  const page = await enroll(assert, browserContext, 'Aubépeline')
  await goToAccount(page)
  await page.getByRole('button', { name: 'Se déconnecter' }).click()
  await page.getByRole('button', { name: 'Se connecter' }).waitFor()
  assert.equal(await page.getByRole('textbox').count(), 0)
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await page.getByRole('heading', { name: 'Bonjour Aubépeline' }).waitFor()
  assert.equal(new URL(page.url()).pathname, '/')
})

test('AUTH-9 adds a passkey on a second browser and keeps the first working', async ({
  assert,
  browserContext,
}) => {
  const name = 'Clairétoile'
  const original = await enroll(assert, browserContext, name)
  original.setDefaultTimeout(5000)
  const profile = await original.goto(`${production.httpsUrl}/me`)
  assert.equal(profile?.status(), 200)
  await original.getByRole('button', { name: 'Ajouter un appareil' }).click()
  const short = original.getByRole('link', { name: /\/device$/ })
  const address = await short.getAttribute('href')
  assert.isTrue(await original.getByRole('img', { name: 'QR code du lien d’appareil' }).isVisible())
  const code = await original.locator('code').textContent()
  await original.keyboard.press('Escape')
  assert.match(code!, /^[A-HJ-KM-NP-Z2-9]{10}$/)
  const secondBrowser = await browserContext.browser()!.newContext({ ignoreHTTPSErrors: true })
  try {
    const second = await preparePasskey(secondBrowser)
    second.setDefaultTimeout(5000)
    await second.goto(address!)
    await second.getByRole('textbox').fill(code!.toLowerCase().replace(/(.{5})/, '$1 '))
    await second.getByRole('button', { name: 'Continuer' }).click()
    await second.waitForURL(`**/device/${code}`)
    const scanned = await second.reload()
    assert.equal(scanned?.headers()['referrer-policy'], 'no-referrer')
    assert.notInclude(production.logs(), code!)
    await second.getByRole('button', { name: 'Ajouter cet appareil' }).click()
    await second.getByRole('heading', { name: `Bonjour ${name}` }).waitFor()
    for (const page of [second, original]) {
      if (page === second) await goToAccount(page)
      await page.getByRole('button', { name: 'Se déconnecter' }).click()
      await page.getByRole('button', { name: 'Se connecter' }).click()
      await page.getByRole('heading', { name: `Bonjour ${name}` }).waitFor()
    }
  } finally {
    await secondBrowser.close()
  }
})

for (const viewport of [
  { width: 390, height: 844 },
  { width: 360, height: 640 },
  { width: 1280, height: 800 },
]) {
  test(`Moi fits a long name at 200% zoom at ${viewport.width}px`, async ({
    assert,
    browserContext,
  }) => {
    const name = 'Rosévalde-Célestine-Mirafleur-de-la-Rivière-des-Nuages'
    const page = await enroll(assert, browserContext, name)
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (entry) => {
      if (entry.type() === 'error') errors.push(entry.text())
    })
    await page.setViewportSize(viewport)
    const profile = await page.goto(`${production.httpsUrl}/me`)
    assert.include(await profile!.text(), name)
    assert.equal(await page.title(), 'Moi - Gifts')
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    const trigger = page.getByRole('button', { name: 'Ajouter un appareil' })
    await page.keyboard.press('Tab')
    await page.assertVisible(page.locator('.skip-link:focus'))
    for (let tab = 0; tab < 4; tab++) {
      await page.keyboard.press('Tab')
      if (await trigger.evaluate((element) => element.matches(':focus'))) break
    }
    await page.assertVisible(trigger.and(page.locator(':focus:focus-visible')))
    assert.isAtLeast((await trigger.boundingBox())!.height, 48)
    await page.keyboard.press('Enter')
    const qr = page.getByRole('img', { name: 'QR code du lien d’appareil' })
    await qr.waitFor()
    assert.isTrue(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    assert.deepEqual(violations, [])
    await page.keyboard.press('Escape')
    await page.assertVisible(trigger.and(page.locator(':focus')))
    assert.deepEqual(errors, [])
  })
}

test('AUTH-16 keeps the signed-in page out of Back navigation after logout', async ({
  assert,
  browserContext,
}) => {
  const page = await enroll(assert, browserContext, 'Rosélune')
  await page.goto(`${production.httpsUrl}/?next=1`)
  await goToAccount(page)
  await page.getByRole('button', { name: 'Se déconnecter' }).click()
  await page.getByRole('button', { name: 'Se connecter' }).waitFor()
  await page.goBack()
  await page.getByRole('button', { name: 'Se connecter' }).waitFor()
  assert.equal(await page.getByRole('heading', { name: 'Bonjour Rosélune' }).count(), 0)
})

test('Invitation does not send its token as a Referer or record it in production logs', async ({
  assert,
  browserContext,
}) => {
  const { stdout } = await production.command('admin:invite', 'Fleur-de-Jade')
  const invitation = stdout.trim().split('\n').at(-1)!
  const token = new URL(invitation).pathname.split('/').at(-1)!
  const page = await browserContext.newPage()
  const requests: Array<Record<string, string>> = []
  page.on('request', (request) => requests.push(request.headers()))
  await page.goto(invitation)
  await page.getByRole('heading', { name: 'Bonjour Fleur-de-Jade' }).waitFor()
  const options = await page.evaluate(async () => {
    const cookie = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/)?.[1]
    const path = location.pathname.replace('/invitation/', '/link/invitation/')
    const response = await fetch(`${path}/options`, {
      method: 'POST',
      headers: { 'X-XSRF-TOKEN': cookie ?? '', 'Accept': 'application/json' },
    })
    return response.status
  })
  assert.equal(options, 200)
  const missing = await page.goto(`${production.httpsUrl}/link/invitation/${token}`)
  assert.equal(missing?.status(), 404)
  assert.notInclude(await missing!.text(), token)
  const failure = await page.goto(`${invitation}/test-failure`)
  assert.equal(failure?.status(), 500)
  assert.notInclude(await failure!.text(), token)
  assert.include(production.logs(), 'Private link request failed')
  assert.notInclude(production.logs(), token)
  assert.isAbove(requests.length, 2)
  assert.deepEqual(
    requests
      .flatMap((headers) => headers['referer'] || [])
      .filter((referer) => referer.includes(token)),
    []
  )
})

for (const viewport of [
  { width: 390, height: 844 },
  { width: 360, height: 640 },
  { width: 1280, height: 800 },
]) {
  test(`Invitation fits long names and remains accessible at ${viewport.width}px`, async ({
    assert,
    browserContext,
  }) => {
    const name = 'Rosévalde-Célestine-Mirafleur-de-la-Rivière-des-Nuages'
    const { stdout } = await production.command('admin:invite', name)
    const page = await preparePasskey(browserContext)
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (entry) => {
      if (entry.type() === 'error') errors.push(entry.text())
    })
    await page.setViewportSize(viewport)
    await page.goto(stdout.trim().split('\n').at(-1)!)
    await page.getByRole('heading', { name: `Bonjour ${name}` }).waitFor()
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.title(), 'Invitation - Gifts')
    assert.equal(
      await page
        .locator('.invite-art')
        .evaluate((element) => getComputedStyle(element).borderRadius),
      '28px'
    )
    assert.equal(
      await page.locator('.invite-avatar').evaluate((element) => getComputedStyle(element).width),
      '54px'
    )
    assert.equal(
      await page.locator('.page-title').evaluate((element) => getComputedStyle(element).hyphens),
      'auto'
    )
    const captureDir = 'tmp/l03-visual'
    await mkdir(captureDir, { recursive: true })
    await page.screenshot({
      path: `${captureDir}/invitation-${viewport.width}.png`,
      fullPage: true,
    })
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    const enter = page.getByRole('button', { name: 'Entrer' })
    await page.keyboard.press('Tab')
    await page.assertVisible(enter.and(page.locator(':focus:focus-visible')))
    assert.isAtLeast((await enter.boundingBox())!.height, 48)
    assert.isAtLeast((await enter.boundingBox())!.width, 48)
    assert.isTrue(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    assert.deepEqual(violations, [])
    assert.deepEqual(errors, [])
    await page.screenshot({
      path: `${captureDir}/invitation-${viewport.width}-zoom.png`,
      fullPage: true,
    })
    await page.keyboard.press('Enter')
    await page.waitForURL(`${production.httpsUrl}/`)
    await page.getByRole('heading', { name: `Bonjour ${name}` }).waitFor()
    assert.equal(await page.title(), 'Accueil - Gifts')
    const brand = await page.locator('.brand-mark:visible').evaluate((element) => {
      const style = getComputedStyle(element)
      return [style.fontFamily, style.fontWeight, style.fontSize]
    })
    assert.include(brand[0], 'Bricolage Grotesque')
    assert.deepEqual(brand.slice(1), ['800', '22px'])
    await page.screenshot({ path: `${captureDir}/home-${viewport.width}.png`, fullPage: true })
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    assert.isTrue(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const homeAudit = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    assert.deepEqual(homeAudit.violations, [])
    assert.deepEqual(errors, [])
    await page.screenshot({ path: `${captureDir}/home-${viewport.width}-zoom.png`, fullPage: true })
  })
}

test('AUTH-16 clears another tab’s history when it reaches the login page')
  .with(['logout', 'expired', 'revoked'])
  .run(async ({ assert, browserContext }, ending) => {
    const name = `Florélune-${ending}`
    const page = await enroll(assert, browserContext, name)
    const other = await browserContext.newPage()
    await other.goto(`${production.httpsUrl}/`)
    await other.getByRole('heading', { name: `Bonjour ${name}` }).waitFor()
    if (ending === 'logout') {
      await goToAccount(page)
      await page.getByRole('button', { name: 'Se déconnecter' }).click()
      await page.waitForURL('**/login')
    } else {
      const fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
      try {
        const account = fixture
          .prepare(
            'SELECT accounts.id FROM accounts JOIN people ON people.id = accounts.person_id WHERE people.name = ?'
          )
          .get(name)!
        fixture
          .prepare(
            ending === 'expired'
              ? 'UPDATE sessions SET expires_at = 0 WHERE user_id = ?'
              : 'DELETE FROM sessions WHERE user_id = ?'
          )
          .run(account.id)
      } finally {
        fixture.close()
      }
    }
    await other.getByRole('link', { name: 'Accueil' }).click()
    await other.waitForURL('**/login', { timeout: 5000 })
    await other.goBack()
    await other.getByRole('button', { name: 'Se connecter' }).waitFor({ timeout: 5000 })
    assert.equal(await other.getByRole('heading', { name: `Bonjour ${name}` }).count(), 0)
  })

test('Passkey errors get focus and announce the localized rate limit after a busy state', async ({
  assert,
  browserContext,
}) => {
  const page = await browserContext.newPage()
  let respond!: () => void
  const blocked = new Promise<void>((resolve) => {
    respond = resolve
  })
  await page.route('**/login/options', async (route) => {
    await blocked
    await route.fulfill({
      status: 429,
      json: { errors: [{ message: 'Trop de tentatives. Réessaie dans un instant.' }] },
    })
  })
  await page.goto(`${production.httpsUrl}/login`)
  try {
    assert.equal(await page.title(), 'Connexion - Gifts')
    const button = page.getByRole('button', { name: 'Se connecter' })
    await button.click()
    assert.equal(
      await page.locator('button[aria-busy=true]').textContent(),
      'Confirmation en cours…'
    )
  } finally {
    respond()
  }
  const alert = page.getByRole('alert')
  await alert.waitFor()
  assert.equal(await alert.textContent(), 'Trop de tentatives. Réessaie dans un instant.')
  await page.assertVisible(alert.and(page.locator(':focus')))
})

test('Invitation fallback omits the phone confirmation and keeps distinct status titles', async ({
  assert,
  browserContext,
}) => {
  const page = await browserContext.newPage()
  const { stdout } = await production.command('admin:invite', 'Aubépine-Lune')
  const invitation = stdout.trim().split('\n').at(-1)!
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'WhatsApp' })
  })
  await page.goto(invitation)
  await page.getByRole('button', { name: 'Copier l’adresse' }).waitFor()
  assert.equal(await page.locator('.invite-footnote').count(), 0)
  await page.goto(`${production.httpsUrl}/invitation/inconnue`)
  assert.equal(await page.title(), 'Ce lien n’est plus valable - Gifts')

  const signedIn = await enroll(assert, browserContext, 'Floréclat')
  await signedIn.goto(invitation)
  assert.equal(await signedIn.title(), 'Session déjà ouverte - Gifts')
  const form = await signedIn.locator('form').boundingBox()
  const submit = await signedIn.getByRole('button', { name: 'Se déconnecter' }).boundingBox()
  assert.closeTo(submit!.width, form!.width, 1)
})

test('An expired CSRF cookie produces a visible message and allows a second logout attempt', async ({
  assert,
  browserContext,
}) => {
  const page = await enroll(assert, browserContext, 'Fleurélune')
  const cookies = await browserContext.cookies()
  const xsrf = cookies.find(({ name }) => name === 'XSRF-TOKEN')
  assert.closeTo(xsrf!.expires - Date.now() / 1000, 180 * 24 * 60 * 60, 10)
  await goToAccount(page)
  await browserContext.clearCookies({ name: 'XSRF-TOKEN' })
  await page.getByRole('button', { name: 'Se déconnecter' }).click()
  const alert = page.getByRole('alert')
  await alert.waitFor()
  assert.equal(await alert.textContent(), 'Le formulaire a expiré. Réessaie.')
  const message = await alert.boundingBox()
  const form = await page
    .getByRole('button', { name: 'Se déconnecter', exact: true })
    .locator('..')
    .boundingBox()
  const rem = await page.evaluate(() =>
    Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
  )
  assert.closeTo(form!.y - message!.y - message!.height, 0.75 * rem, 1)
  await page.getByRole('button', { name: 'Se déconnecter' }).click()
  await page.waitForURL('**/login')
})

test('Scripts read the marker of an Account session, which travels over HTTPS only', async ({
  assert,
  browserContext,
}) => {
  const page = await enroll(assert, browserContext, 'Lunéale')
  const cookies = await browserContext.cookies()
  const [marker, session] = ['gifts-account-marker', 'gifts-session'].map((wanted) =>
    cookies.find(({ name }) => name === wanted)!
  )
  assert.containSubset(marker, { path: '/', secure: true, httpOnly: false, sameSite: 'Lax' })
  assert.containSubset(session, { path: '/', secure: true, httpOnly: true, sameSite: 'Lax' })
  assert.closeTo(marker.expires, session.expires, 10)
  assert.include(await page.evaluate(() => document.cookie), marker.value)
})

test('A cancelled Invitation confirmation focuses a plain-language retry message', async ({
  assert,
  browserContext,
}) => {
  const page = await browserContext.newPage()
  const { stdout } = await production.command('admin:invite', 'Roséclat')
  await page.addInitScript(() => {
    navigator.credentials.create = async () => {
      throw new DOMException('Confirmation cancelled', 'NotAllowedError')
    }
  })
  await page.goto(stdout.trim().split('\n').at(-1)!)
  await page.getByRole('button', { name: 'Entrer' }).click()
  const alert = page.getByRole('alert')
  await alert.waitFor()
  assert.include(await alert.textContent(), 'Réessaie avec ton visage, ton empreinte ou le code')
  await page.assertVisible(alert.and(page.locator(':focus')))
  assert.equal(
    await page.getByRole('button', { name: 'Entrer' }).getAttribute('aria-busy'),
    'false'
  )
})

async function enrollForDeviceTest(assert: Assert, browserContext: BrowserContext, name: string) {
  // These independent scenarios share the production fixture's IP and rate limit counters.
  const fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  try {
    fixture.exec('DELETE FROM rate_limits')
  } finally {
    fixture.close()
  }
  return enroll(assert, browserContext, name)
}

function addSecondDevice(name: string) {
  const fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  try {
    fixture
      .prepare(
        `
      INSERT INTO passkeys (id, account_id, credential_id, public_key, counter, transports, label)
      SELECT people.id || '-fixture', accounts.id, people.id || '-fixture', X'01', 0, '[]', 'Tablette de démo'
      FROM accounts JOIN people ON people.id = accounts.person_id WHERE people.name = ?
    `
      )
      .run(name)
  } finally {
    fixture.close()
  }
}

test('Recovery registers a new passkey on a browser that still holds the old one', async ({
  assert,
  browserContext,
}) => {
  const name = 'Étoile-de-Lune'
  const page = await enrollForDeviceTest(assert, browserContext, name)
  const fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  const person = fixture.prepare('SELECT id FROM people WHERE name = ?').get(name)!
  fixture.close()
  const { stdout } = await production.command('admin:recover', `--person=${person.id}`)
  await page.goto(stdout.trim().split('\n').at(-1)!)
  const accepted = page.waitForResponse(
    (response) =>
      /\/link\/recovery\/[^/]+$/.test(response.url()) && response.request().method() === 'POST',
    { timeout: 5000 }
  )
  await page.getByRole('button', { name: 'Récupérer mon Compte' }).click()
  const response = await accepted
  assert.equal(response.status(), 200)
  await page.getByRole('heading', { name: `Bonjour ${name}` }).waitFor()
})

test('A device link explains when this authenticator is already registered', async ({
  assert,
  browserContext,
}) => {
  const page = await enrollForDeviceTest(assert, browserContext, 'Florétoile')
  await page.goto(`${production.httpsUrl}/me`)
  await page.getByRole('button', { name: 'Ajouter un appareil' }).click()
  const code = await page.locator('dialog code').innerText()
  await page.goto(`${production.httpsUrl}/device/${code}`)
  await page.getByRole('button', { name: 'Ajouter cet appareil' }).click()
  const alert = page.getByRole('alert')
  assert.equal(await alert.innerText(), 'Cet appareil est déjà enregistré.')
  await page.assertVisible(alert.and(page.locator(':focus')))
})

function tabletMenu(page: Page) {
  return page.getByRole('button', { name: 'Actions pour Tablette de démo' })
}

async function chooseTabletAction(page: Page, name: string, keyboard = false) {
  const trigger = tabletMenu(page)
  if (keyboard) await trigger.press('Enter')
  else await trigger.click()
  const item = page.getByRole('menuitem', { name })
  if (keyboard) {
    const focused = page.locator(':focus')
    await page.getByRole('menuitem', { name: 'Renommer Tablette de démo' }).and(focused).waitFor()
    if (name.startsWith('Retirer')) await page.keyboard.press('ArrowDown')
    await item.and(focused).waitFor()
    await page.keyboard.press('Enter')
  } else await item.click()
  return trigger
}

test('Moi dialogs focus the active control and restore the trigger', async ({
  assert,
  browserContext,
}) => {
  const page = await enrollForDeviceTest(assert, browserContext, 'Brumelande')
  addSecondDevice('Brumelande')
  await page.goto(`${production.httpsUrl}/me`)
  const modal = page.getByRole('dialog')
  const focused = page.locator(':focus')
  for (const [label, target] of [
    ['Renommer Tablette de démo', 'textbox'],
    ['Déconnecter mes autres appareils', 'cancel'],
    ['Retirer Tablette de démo', 'cancel'],
  ]) {
    const trigger = label.startsWith('Déconnecter')
      ? page.getByRole('button', { name: label })
      : await chooseTabletAction(page, label, true)
    if (label.startsWith('Déconnecter')) await trigger.press('Enter')
    await modal.waitFor()
    const active =
      target === 'textbox'
        ? modal.getByRole('textbox')
        : modal.getByRole('button', { name: 'Annuler' })
    await page.assertVisible(active.and(focused))
    await page.keyboard.press('Escape')
    await modal.waitFor({ state: 'hidden' })
    await page.assertVisible(trigger.and(focused))
  }

  const trigger = await chooseTabletAction(page, 'Retirer Tablette de démo', true)
  const nextControl = page.getByRole('button', { name: 'Se déconnecter', exact: true })
  await modal.getByRole('button', { name: 'Annuler' }).waitFor()
  await trigger.evaluate(
    (element, nextButton) => {
      // Model focus moving on as soon as the browser restores the trigger.
      element.addEventListener('focus', () => queueMicrotask(() => nextButton.focus()), {
        once: true,
      })
    },
    (await nextControl.elementHandle())!
  )
  const dialog = page.locator('#device-dialog')
  await dialog.evaluate((element) => {
    element.addEventListener('close', () => (element.dataset.closeDispatched = 'true'), {
      once: true,
    })
  })
  await page.keyboard.press('Escape')
  await dialog.and(page.locator('[data-close-dispatched]')).waitFor({ state: 'attached' })
  await page.assertVisible(nextControl.and(focused))
})

// Release real responses at a known point in the interaction.
async function holdRequest(page: Page, url: string, method: string, fail = false) {
  const started = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback()
    started.resolve()
    await release.promise
    if (fail) {
      await route.fulfill({ status: 500, json: { message: 'Échec de test.' } })
    } else {
      await route.continue()
    }
  })
  return { started: started.promise, release: release.resolve }
}

async function observeDialogResponse(page: Page) {
  // Mark the next frame after the component has consumed the response body and rendered.
  await page.evaluate(() => {
    const json = Response.prototype.json
    Response.prototype.json = async function () {
      const data: unknown = await json.call(this)
      if (new URL(this.url).pathname.startsWith('/me/')) {
        requestAnimationFrame(() => (document.body.dataset.dialogResponse = 'true'))
      }
      return data
    }
  })
}

async function forceBusyDialogClosed(page: Page) {
  const dialog = page.locator('#device-dialog')
  await page.keyboard.press('Escape')
  await page.assertVisible(dialog)
  await page.keyboard.press('Escape')
  // Exercise the non-cancelable close path even if Chromium suppresses the second Escape.
  await dialog.evaluate((element: HTMLDialogElement) => element.close())
  await dialog.waitFor({ state: 'hidden' })
}

test('Moi dialogs clear the device link on native close', async ({ assert, browserContext }) => {
  const page = await enrollForDeviceTest(assert, browserContext, 'Givrelune')
  await page.goto(`${production.httpsUrl}/me`)
  const add = page.getByRole('button', { name: 'Ajouter un appareil' })
  await add.click()
  const dialog = page.locator('#device-dialog')
  await dialog.locator('code').waitFor()
  await dialog.evaluate((element: HTMLDialogElement) => {
    element.addEventListener('close', () => (element.dataset.closed = 'true'), { once: true })
    element.close()
  })
  await dialog.and(page.locator('[data-closed]')).waitFor({ state: 'attached' })
  assert.equal(await dialog.locator('form').locator('code, svg, a').count(), 0)
  await page.assertVisible(add.and(page.locator(':focus')))
})

test('Moi dialogs discard a device link received after forced closure', async ({
  assert,
  browserContext,
}) => {
  const page = await enrollForDeviceTest(assert, browserContext, 'Brumérose')
  await page.goto(`${production.httpsUrl}/me`)
  await observeDialogResponse(page)
  const pending = await holdRequest(page, '**/me/devices', 'POST')
  const add = page.getByRole('button', { name: 'Ajouter un appareil' })
  try {
    await add.click()
    await pending.started
    await forceBusyDialogClosed(page)
  } finally {
    pending.release()
  }
  await page.locator('body[data-dialog-response]').waitFor({ state: 'attached' })
  assert.equal(await page.locator('#device-dialog form').locator('code, svg, a').count(), 0)
  await page.assertVisible(add.and(page.locator(':focus')))
})

test('Moi dialogs isolate late removal results from later interactions')
  .with([
    { fail: false, reopen: false },
    { fail: true, reopen: false },
    { fail: false, reopen: true },
    { fail: true, reopen: true },
  ])
  .run(async ({ assert, browserContext }, { fail, reopen }) => {
    const name = `Nacrétoile ${fail ? 'Baie' : 'Sauge'} ${reopen ? 'Lune' : 'Aube'}`
    const page = await enrollForDeviceTest(assert, browserContext, name)
    addSecondDevice(name)
    await page.goto(`${production.httpsUrl}/me`)
    await observeDialogResponse(page)
    const pending = await holdRequest(page, '**/me/devices/*', 'DELETE', fail)
    const modal = page.getByRole('dialog')
    const logout = page.getByRole('button', { name: 'Se déconnecter', exact: true })
    const disconnect = page.getByRole('button', { name: 'Déconnecter mes autres appareils' })
    try {
      await chooseTabletAction(page, 'Retirer Tablette de démo')
      await modal.getByRole('button', { name: 'Retirer' }).click()
      await pending.started
      await forceBusyDialogClosed(page)
      if (reopen) {
        await disconnect.click()
        await modal.getByRole('heading', { name: 'Déconnecter mes autres appareils' }).waitFor()
      } else {
        await logout.focus()
      }
    } finally {
      pending.release()
    }
    await page.locator('body[data-dialog-response]').waitFor({ state: 'attached' })
    const status = page.locator('.me-page [role=status]')
    if (fail) {
      assert.equal(await status.textContent(), '')
    } else {
      await page.getByText('Appareil retiré. Tes autres sessions sont fermées.').waitFor()
      await page.getByRole('heading', { name: 'Tablette de démo', includeHidden: true }).waitFor({
        state: 'detached',
      })
    }
    assert.notInclude(await page.locator('#device-dialog').textContent(), 'Échec de test.')
    if (reopen) {
      await page.assertVisible(
        modal.getByRole('heading', { name: 'Déconnecter mes autres appareils' })
      )
      await page.assertVisible(
        modal.getByRole('button', { name: 'Annuler' }).and(page.locator(':focus'))
      )
    } else {
      await page.assertVisible(logout.and(page.locator(':focus')))
    }
  })

test('Moi dialogs restore lost focus after removal and preserve focus moved during reload')
  .with([false, true])
  .run(async ({ assert, browserContext }, moveFocus) => {
    const name = moveFocus ? 'Lunébrume Aube' : 'Lunébrume Lune'
    const page = await enrollForDeviceTest(assert, browserContext, name)
    addSecondDevice(name)
    await page.goto(`${production.httpsUrl}/me`)
    await page.evaluate(() => {
      document.addEventListener(
        'inertia:finish',
        () => requestAnimationFrame(() => (document.body.dataset.reloadFinished = 'true')),
        { once: true }
      )
    })
    const pending = await holdRequest(page, '**/me', 'GET')
    const trigger = tabletMenu(page)
    const modal = page.getByRole('dialog')
    const next = page.getByRole('button', { name: 'Déconnecter mes autres appareils' })
    try {
      await chooseTabletAction(page, 'Retirer Tablette de démo')
      await modal.getByRole('button', { name: 'Retirer' }).click()
      await pending.started
      await page.assertVisible(trigger.and(page.locator(':focus')))
      if (moveFocus) await next.focus()
    } finally {
      pending.release()
    }
    await page.locator('body[data-reload-finished]').waitFor({ state: 'attached' })
    await trigger.waitFor({ state: 'detached' })
    const target = moveFocus ? next : page.getByRole('heading', { name: 'Mes appareils' })
    await page.assertVisible(target.and(page.locator(':focus')))
    assert.equal(await modal.count(), 0)
  })

test('AUTH-16 Moi never mixes the devices of the next Account with the page of the previous one', async ({
  assert,
  browserContext,
}) => {
  const [ownerName, formerName] = ['Ombeline-d400', 'Sidonie-d400']
  const owner = await enrollForDeviceTest(assert, browserContext, ownerName)
  await signOut(owner)
  const tab = await enrollForDeviceTest(assert, browserContext, formerName)
  addSecondDevice(formerName)
  await tab.goto(`${production.httpsUrl}/me`)
  tab.setDefaultTimeout(8000)
  // The device is removed, and the page asks for the new list, when the Account changes elsewhere.
  const asked = Promise.withResolvers<void>()
  const changed = Promise.withResolvers<void>()
  const answered = Promise.withResolvers<{ props: Record<string, unknown> }>()
  await tab.route(
    '**/me',
    async (route) => {
      asked.resolve()
      await changed.promise
      // It leaves with the cookies of now, not those of the moment it was held.
      const headers = await route.request().allHeaders()
      delete headers.cookie
      const response = await route.fetch({ headers })
      answered.resolve(await response.json())
      await route.fulfill({ response })
    },
    { times: 1 }
  )
  await chooseTabletAction(tab, 'Retirer Tablette de démo')
  await tab.getByRole('dialog').getByRole('button', { name: 'Retirer' }).click()
  await asked.promise
  await signOut(owner)
  await signIn(owner, ownerName)
  changed.resolve()
  // The new session answers with its own devices, and nothing that names its Person.
  const { props } = await answered.promise
  assert.property(props, 'devices')
  assert.notProperty(props, 'person')
  const cookies = await browserContext.cookies()
  const marker = cookies.find(({ name }) => name === 'gifts-account-marker')
  assert.equal(props.accountMarker, marker?.value)

  await tab.locator('.identity-name').getByText(ownerName).waitFor()
  assert.notInclude(await tab.content(), formerName)
})

test('Moi dialogs announce an error in the original alert region', async ({
  assert,
  browserContext,
}) => {
  const name = 'Jadélune'
  const page = await enrollForDeviceTest(assert, browserContext, name)
  addSecondDevice(name)
  await page.goto(`${production.httpsUrl}/me`)
  const pending = await holdRequest(page, '**/me/devices/*', 'PUT', true)
  const dialog = page.locator('#device-dialog')
  const alert = dialog.locator('[role=alert]')
  const initial = await alert.elementHandles()
  await chooseTabletAction(page, 'Renommer Tablette de démo')
  const input = dialog.getByRole('textbox')
  try {
    await input.fill('Tablette renommée')
    await input.press('Enter')
    await pending.started
  } finally {
    pending.release()
  }
  await page.assertVisible(dialog.getByRole('alert').filter({ hasText: 'Échec de test.' }))
  assert.lengthOf(initial, 1)
  assert.equal(await initial[0]!.textContent(), 'Échec de test.')
  assert.equal(await input.inputValue(), 'Tablette renommée')
  await page.assertVisible(input.and(page.locator(':focus')))
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  await alert.filter({ hasNotText: 'Échec de test.' }).waitFor({ state: 'attached' })
  assert.isTrue(await initial[0]!.evaluate((element) => element.isConnected))
})

test('Moi identifies the selected device in the removal confirmation', async ({
  assert,
  browserContext,
}) => {
  const name = 'Nacre-de-Lune'
  const page = await enrollForDeviceTest(assert, browserContext, name)
  addSecondDevice(name)
  await page.goto(`${production.httpsUrl}/me`)
  await chooseTabletAction(page, 'Retirer Tablette de démo')
  assert.include(await page.getByRole('dialog').innerText(), 'Tablette de démo')
})

test('Moi keeps its live regions mounted before writing status messages', async ({
  assert,
  browserContext,
}) => {
  const page = await enrollForDeviceTest(assert, browserContext, 'Orée-de-Lune')
  await page.goto(`${production.httpsUrl}/me`)
  const status = await page.locator('.me-page [role=status]').elementHandles()
  const progress = await page.locator('#device-dialog [role=status]').elementHandles()
  assert.lengthOf(status, 1)
  assert.lengthOf(progress, 1)
  await page.getByRole('button', { name: 'Déconnecter mes autres appareils' }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Déconnecter mes autres appareils' })
    .click()
  await page.getByText('Tes autres sessions sont fermées.').waitFor()
  assert.equal(await status[0]!.textContent(), 'Tes autres sessions sont fermées.')
  assert.isTrue(await progress[0]!.evaluate((element) => element.isConnected))
})

test('Moi emphasizes headings over date labels', async ({ assert, browserContext }) => {
  const page = await enrollForDeviceTest(assert, browserContext, 'Aube-Rosée')
  await page.goto(`${production.httpsUrl}/me`)
  const weight = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => Number(getComputedStyle(element).fontWeight))
  const dateWeight = await weight('.device-card dt')
  assert.isAbove(await weight('#devices-heading'), dateWeight)
  assert.isAbove(await weight('.device-card h3'), dateWeight)
  await page.getByRole('button', { name: 'Ajouter un appareil' }).click()
  await page.getByRole('img', { name: 'QR code du lien d’appareil' }).waitFor()
  assert.isAbove(await weight('[data-slot="dialog-title"]'), dateWeight)
})

test('Moi aligns account actions and separates device codes from their labels', async ({
  assert,
  browserContext,
}) => {
  const page = await enrollForDeviceTest(assert, browserContext, 'Rosée-d’Aube')
  await page.goto(`${production.httpsUrl}/me`)
  const disconnect = await page
    .getByRole('button', { name: 'Déconnecter mes autres appareils' })
    .boundingBox()
  const logout = await page.getByRole('button', { name: 'Se déconnecter' }).boundingBox()
  const devices = await page.locator('.device-list').boundingBox()
  assert.closeTo(disconnect!.width, devices!.width - 2, 1)
  assert.isBelow(logout!.width, disconnect!.width)
  assert.closeTo(logout!.x, devices!.x, 1)
  await page.getByRole('button', { name: 'Ajouter un appareil' }).click()
  await page.getByRole('img', { name: 'QR code du lien d’appareil' }).waitFor()
  assert.match(
    await page.getByRole('dialog').innerText(),
    /Adresse\s*:\s*https:[^\s]+\s+Code\s*:\s*[A-Z2-9]{10}/
  )
})

test('Moi and recovery describe authentication in plain French', async ({
  assert,
  browserContext,
}) => {
  const name = 'Mousse-de-Lune'
  const page = await enrollForDeviceTest(assert, browserContext, name)
  await page.goto(`${production.httpsUrl}/me`)
  assert.notInclude(await page.locator('main').innerText(), 'passkey')
  const fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  const person = fixture.prepare('SELECT id FROM people WHERE name = ?').get(name)!
  fixture.close()
  const { stdout } = await production.command('admin:recover', `--person=${person.id}`)
  await page.goto(stdout.trim().split('\n').at(-1)!)
  assert.notInclude(await page.locator('main').innerText(), 'passkey')
})

test('ADM-14 creates a Group and a Person and opens the displayed Invitation', async ({
  assert,
  browserContext,
}) => {
  const page = await enroll(assert, browserContext, 'Florétoile')
  page.setDefaultTimeout(5000)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${production.httpsUrl}/me`)
  await page
    .getByRole('link', { name: 'Administration Personnes, Groupes et invitations', exact: true })
    .click()
  await page.getByRole('link', { name: 'Groupes' }).click()
  await page.getByRole('button', { name: 'Créer un Groupe' }).click()
  await page.getByRole('dialog').getByLabel('Nom').fill('Rives bleues')
  await page.getByRole('dialog').getByRole('button', { name: 'Créer' }).click()
  await page.getByRole('heading', { name: 'Rives bleues' }).waitFor()
  await page.getByRole('banner').getByRole('link', { name: 'Groupes' }).click()
  await page
    .getByRole('navigation', { name: 'Administration' })
    .getByRole('link', { name: 'Personnes' })
    .click()
  await page.getByRole('button', { name: 'Créer une Personne' }).click()
  await page.getByRole('dialog').getByLabel('Nom').fill('Lunéclat')
  await page.getByRole('dialog').getByLabel('Rives bleues').check()
  await page.getByRole('dialog').getByRole('button', { name: 'Créer' }).click()
  await page.getByRole('heading', { name: 'Lunéclat' }).waitFor()
  await page.getByRole('button', { name: 'Inviter', exact: true }).click()
  const link = page.getByRole('dialog').getByRole('textbox', { name: 'Invitation' })
  await link.waitFor()
  const address = await link.inputValue()
  await page.reload()
  await page.getByRole('region', { name: 'Accès' }).getByText('Invitation en attente').waitFor()
  assert.equal(await link.count(), 0)
  await page.goBack()
  await page.getByRole('heading', { name: 'Personnes' }).waitFor()
  await page.goForward()
  await page.getByRole('heading', { name: 'Lunéclat' }).waitFor()
  assert.equal(await link.count(), 0)
  const guest = await browserContext.browser()!.newContext({ ignoreHTTPSErrors: true })
  try {
    const invited = await preparePasskey(guest)
    await invited.goto(address)
    await invited.getByRole('heading', { name: 'Bonjour Lunéclat' }).waitFor()
    await invited.getByRole('button', { name: 'Entrer' }).click()
    await invited.waitForURL(`${production.httpsUrl}/`)
    await invited.getByRole('heading', { name: 'Bonjour Lunéclat' }).waitFor()
  } finally {
    await guest.close()
  }
})

test('R15 preserves focus on the server-rendered skip link during hydration', async ({
  assert,
  browserContext,
}) => {
  const page = await enroll(assert, browserContext, 'Nébulivre')
  let release!: () => void
  const pause = new Promise<void>((resolve) => (release = resolve))
  await forgetAssets(page)
  await browserContext.route(/\/assets\/.*\.js$/, async (route) => {
    await pause
    await route.continue()
  })
  try {
    await page.goto(`${production.httpsUrl}/me`, { waitUntil: 'commit' })
    const skip = page.locator('.skip-link')
    await skip.focus()
    await page.assertVisible(skip.and(page.locator(':focus')))
  } finally {
    release()
  }
  await page.waitForFunction(() =>
    Boolean(Reflect.get(document.querySelector('#app')!, '__vue_app__'))
  )
  await page.assertVisible(page.locator('.skip-link:focus'))
  await page.getByRole('button', { name: 'Ajouter un appareil' }).click()
  await page.getByRole('dialog').getByRole('img', { name: 'QR code du lien d’appareil' }).waitFor()
})

test('R12 and R14 preserve focus when a removal erases or disables the focused control')
  .with(['forced close', 'last device'])
  .run(async ({ assert, browserContext }, mode) => {
    const page = await enrollForDeviceTest(assert, browserContext, `Ondéflore ${mode}`)
    addSecondDevice(`Ondéflore ${mode}`)
    await page.goto(`${production.httpsUrl}/me`)
    const trigger = tabletMenu(page)
    const pending =
      mode === 'forced close'
        ? await holdRequest(page, '**/me/devices/*', 'DELETE')
        : await holdRequest(page, '**/me', 'GET')
    await chooseTabletAction(page, 'Retirer Tablette de démo')
    await page.getByRole('dialog').getByRole('button', { name: 'Retirer', exact: true }).click()
    try {
      await pending.started
      if (mode === 'forced close') {
        await forceBusyDialogClosed(page)
        await page.assertVisible(trigger.and(page.locator(':focus')))
      } else {
        await page
          .locator('.device-card')
          .filter({ hasNotText: 'Tablette de démo' })
          .getByRole('button', { name: /^Actions pour / })
          .click()
        const other = page.getByRole('menuitem', { name: /^Retirer / })
        await other.focus()
        await page.assertVisible(other.and(page.locator(':focus')))
      }
    } finally {
      pending.release()
    }
    await trigger.waitFor({ state: 'detached' })
    await page.assertVisible(
      page.getByRole('heading', { name: 'Mes appareils' }).and(page.locator(':focus'))
    )
  })

test('R13 restores focus inside the dialog after its focused submit fails')
  .with([
    'Renommer Tablette de démo',
    'Retirer Tablette de démo',
    'Déconnecter mes autres appareils',
  ])
  .run(async ({ assert, browserContext }, label) => {
    const name = `Nacrélin ${label.split(' ')[0]}`
    const page = await enrollForDeviceTest(assert, browserContext, name)
    addSecondDevice(name)
    await page.goto(`${production.httpsUrl}/me`)
    const pending = label.startsWith('Déconnecter')
      ? await holdRequest(page, '**/me/sessions', 'DELETE', true)
      : await holdRequest(
          page,
          '**/me/devices/*',
          label.startsWith('Retirer') ? 'DELETE' : 'PUT',
          true
        )
    if (label.startsWith('Déconnecter')) await page.getByRole('button', { name: label }).click()
    else await chooseTabletAction(page, label)
    const dialog = page.getByRole('dialog')
    try {
      await dialog.locator('button[type=submit]').press('Enter')
      await pending.started
    } finally {
      pending.release()
    }
    await page.assertVisible(dialog.getByRole('alert').filter({ hasText: 'Échec de test.' }))
    await page.assertVisible(dialog.locator(':focus'))
  })

for (const viewport of [
  { width: 390, height: 844 },
  { width: 360, height: 640 },
  { width: 1280, height: 800 },
]) {
  test(`Administration supports the keyboard and 200% text at ${viewport.width}px`, async ({
    assert,
    browserContext,
  }) => {
    const errors: string[] = []
    const page = await enroll(assert, browserContext, 'Florépin')
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (entry) => {
      if (entry.type() === 'error' || entry.text().includes('Hydration')) errors.push(entry.text())
    })
    await page.setViewportSize(viewport)
    await page.goto(`${production.httpsUrl}/admin/groups`)
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
    const trigger = page.getByRole('button', { name: 'Créer un Groupe' })
    await page.keyboard.press('Tab')
    await page.assertVisible(page.locator('.skip-link:focus-visible'))
    const administration = page.getByRole('navigation', { name: 'Administration' })
    const links = [
      administration.getByRole('link', { name: 'Personnes' }),
      administration.getByRole('link', { name: 'Groupes' }),
    ]
    const seen = new Set<string>()
    for (let tab = 0; tab < 11; tab++) {
      await page.keyboard.press('Tab')
      for (const link of links) {
        if (await link.evaluate((element) => element.matches(':focus-visible'))) {
          seen.add((await link.textContent())!.trim())
        }
      }
      if (seen.size === links.length) break
    }
    assert.deepEqual([...seen], ['Personnes', 'Groupes'])
    for (let tab = 0; tab < 10; tab++) {
      await page.keyboard.press('Tab')
      if (await trigger.evaluate((element) => element.matches(':focus-visible'))) break
    }
    await page.assertVisible(trigger.and(page.locator(':focus-visible')))
    assert.isAtLeast((await trigger.boundingBox())!.height, 48)
    await page.keyboard.press('Enter')
    const modal = page.getByRole('dialog')
    const input = modal.getByLabel('Nom')
    await page.assertVisible(input.and(page.locator(':focus-visible')))
    const longName = 'Riveséglantine'.repeat(4) + viewport.width
    await page.keyboard.insertText(longName)
    assert.isTrue(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    assert.deepEqual(violations, [])
    await page.keyboard.press('Escape')
    await page.assertVisible(trigger.and(page.locator(':focus-visible')))
    await page.keyboard.press('Enter')
    await page.assertVisible(input.and(page.locator(':focus-visible')))
    await page.keyboard.insertText(longName)
    await page.keyboard.press('Enter')
    await page.getByRole('heading', { name: longName }).waitFor()
    await page.assertVisible(page.locator('#main-content:focus'))
    await page.getByText('Aucune Personne ici pour le moment.').waitFor()
    assert.isTrue(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.deepEqual(errors, [])
  })
}

test('R18 keeps the similar-name announcement region mounted before and after the warning', async ({
  assert,
  browserContext,
}) => {
  const page = await enroll(assert, browserContext, 'Roséliane')
  await page.goto(`${production.httpsUrl}/admin/people`)
  await page.getByRole('button', { name: 'Créer une Personne' }).click()
  const dialog = page.getByRole('dialog')
  const name = dialog.getByLabel('Nom')
  await page.assertVisible(name.and(page.locator(':focus')))
  const region = dialog.locator('[aria-live="polite"]')
  await region.waitFor({ state: 'attached', timeout: 5000 })
  await region.evaluate((element) => element.setAttribute('data-test-original-region', ''))
  await name.fill('roseliane')
  await dialog.getByRole('button', { name: 'Créer', exact: true }).click()
  const warning = region.getByRole('link', { name: /Roséliane.*existe déjà/ })
  await warning.waitFor()
  assert.equal(await region.getAttribute('data-test-original-region'), '')
  await name.fill('Rivéliane')
  await warning.waitFor({ state: 'detached' })
  assert.equal(await region.getAttribute('data-test-original-region'), '')
})

for (const fontSize of ['100%', '200%']) {
  test(`V23 fits the Person selector at 360px with ${fontSize} text`, async ({
    assert,
    browserContext,
  }) => {
    const longName = 'Florétoile'.repeat(6)
    await production.command('admin:invite', longName)
    const page = await enroll(assert, browserContext, 'Mirafleur')
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(`${production.httpsUrl}/admin/groups`)
    await page.getByRole('button', { name: 'Créer un Groupe' }).click()
    await page.getByRole('dialog').getByLabel('Nom').fill(`Bruyères ${fontSize}`)
    await page.getByRole('dialog').getByRole('button', { name: 'Créer', exact: true }).click()
    const heading = page.getByRole('heading', { name: `Bruyères ${fontSize}` })
    await heading.waitFor()
    await page.evaluate((size) => (document.documentElement.style.fontSize = size), fontSize)
    await page.getByRole('button', { name: 'Ajouter des Personnes' }).click()
    const dialog = page.getByRole('dialog')
    await page.assertVisible(dialog.getByRole('checkbox').first().and(page.locator(':focus')))
    const choice = dialog.getByRole('checkbox', { name: longName, exact: true }).first()
    await choice.check()
    assert.isTrue(
      await choice.evaluate((checkbox) => {
        const element = checkbox.closest('label')!
        const panel = element.closest('[role=dialog]')!
        const box = element.getBoundingClientRect()
        return (
          panel.scrollWidth <= panel.clientWidth &&
          box.left >= 0 &&
          box.right <= innerWidth &&
          checkbox.getBoundingClientRect().right <= box.right &&
          getComputedStyle(element).paddingInlineEnd !== '0px'
        )
      })
    )
  })
}

test('V24 centers the Administration link like the other Moi actions', async ({
  assert,
  browserContext,
}) => {
  const page = await enroll(assert, browserContext, 'Ondélive')
  await page.goto(`${production.httpsUrl}/me`)
  const link = page.getByRole('link', {
    name: 'Administration Personnes, Groupes et invitations',
    exact: true,
  })
  await link.waitFor()
  // The current design aligns the subtitle with the label at the start.
  const description = link.getByText('Personnes, Groupes et invitations')
  await description.waitFor()
  assert.equal(
    await description.evaluate((element) => getComputedStyle(element).textAlign),
    'start'
  )
})

test('V25 styles administration links and marks the current index page', async ({
  assert,
  browserContext,
}) => {
  const page = await enroll(assert, browserContext, 'Nivétoile')
  await page.goto(`${production.httpsUrl}/admin/people`)
  const nav = page.getByRole('navigation', { name: 'Administration' })
  const people = nav.getByRole('link', { name: 'Personnes', exact: true })
  const groups = nav.getByRole('link', { name: 'Groupes', exact: true })
  const person = page.getByRole('link', { name: 'Nivétoile Admin', exact: true })
  await person.waitFor()
  const current = page.locator('[aria-current="page"]')
  await page.assertVisible(people.and(current))
  assert.isNull(await groups.getAttribute('aria-current'))
  for (const link of [people, groups, person]) {
    const style = await link.evaluate((element) => {
      const computed = getComputedStyle(element)
      return [computed.textDecorationLine, Number(computed.fontWeight)]
    })
    assert.equal(style[0], 'none')
    assert.isAtLeast(style[1] as number, 700)
  }
  await person.click()
  await page.waitForURL('**/admin/people/*')
  await page.getByRole('heading', { name: 'Nivétoile', exact: true }).waitFor()
  await page.assertElementsCount(page.locator('.admin-links'), 0)
  await page.setViewportSize({ width: 1280, height: 800 })
  await people.waitFor()
  assert.isNull(await people.getAttribute('aria-current'))
  await groups.click()
  await page.waitForURL('**/admin/groups')
  await page.assertVisible(groups.and(current))
  assert.isNull(await people.getAttribute('aria-current'))
})

test('R20 and V26 name the Person in the Group removal buttons and confirmation', async ({
  assert,
  browserContext,
}) => {
  const name = 'Lunérive'
  const page = await enroll(assert, browserContext, name)
  const fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  try {
    fixture
      .prepare('INSERT INTO groups (id, name, name_key) VALUES (?, ?, ?)')
      .run('01900000-0000-7000-8000-000000000026', 'Aubépines', 'aubépines')
    fixture
      .prepare(
        'INSERT INTO group_people (group_id, person_id) SELECT ?, id FROM people WHERE name = ?'
      )
      .run('01900000-0000-7000-8000-000000000026', name)
  } finally {
    fixture.close()
  }
  await page.goto(`${production.httpsUrl}/admin/groups`)
  await page.getByRole('link', { name: `Aubépines ${name}`, exact: true }).click()
  await page.getByRole('heading', { name: 'Aubépines', exact: true }).waitFor()
  const label = `Retirer ${name} du Groupe`
  const trigger = page.getByRole('button', { name: label, exact: true })
  await trigger.focus({ timeout: 5000 })
  await page.assertVisible(trigger.and(page.locator(':focus')))
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: label, exact: true })
  await page.assertVisible(
    dialog.getByRole('button', { name: 'Annuler' }).and(page.locator(':focus'))
  )
  await dialog.getByText(`${label} ?`, { exact: true }).waitFor()
  const submit = dialog.getByRole('button', { name: label, exact: true })
  assert.equal(await submit.count(), 1)
  const submitText = await submit.innerText()
  assert.equal(submitText.trim(), 'Retirer')
})

async function mountedManagerStatus(page: Page, headingId: string) {
  const section = page.locator(`section[aria-labelledby="${headingId}"]`)
  await section
    .locator(':scope > :is([role="status"], [aria-live="polite"])')
    .first()
    .evaluate((region) => {
      region.setAttribute('data-status-before-action', '')
    })
  return async (message: string) => {
    const announcement = section
      .locator(':is([role="status"], [aria-live="polite"]):visible')
      .filter({ hasText: message })
    await page.assertElementsCount(announcement, 1)
    await page.assertVisible(announcement.and(page.locator('[data-status-before-action]')))
  }
}

async function waitForManagerActionGap(
  page: Page,
  sectionHeading: string,
  personName: string,
  gapDirection: 'horizontal' | 'vertical'
) {
  await page.waitForFunction(
    ({ headingId, name, direction }) => {
      const minimumGap = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 2
      const names = document.querySelectorAll(
        `section[aria-labelledby="${headingId}"] .device-card > .person-reference`
      )
      return [...names].some((label) => {
        const button = label.nextElementSibling
        if (
          label.querySelector('bdi')?.textContent !== name ||
          !(button instanceof HTMLButtonElement)
        )
          return false
        const text = label.getBoundingClientRect()
        const action = button.getBoundingClientRect()
        const gap = direction === 'horizontal' ? action.left - text.right : action.top - text.bottom
        return gap >= minimumGap
      })
    },
    { headingId: sectionHeading, name: personName, direction: gapDirection }
  )
}

test('Managers can be added and removed with the keyboard at 360px and 200% text', async ({
  assert,
  browserContext,
}) => {
  const name = 'Nébularive'.repeat(6)
  const otherContext = await browserContext.browser()!.newContext({ ignoreHTTPSErrors: true })
  try {
    await enroll(assert, otherContext, name)
  } finally {
    await otherContext.close()
  }
  const page = await enroll(assert, browserContext, 'Rivéciel')
  page.setDefaultTimeout(5000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  const fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  try {
    fixture.exec(
      "INSERT INTO groups (id, name, name_key) VALUES ('manager-browser', 'Rives', 'manager-browser')"
    )
    fixture
      .prepare(
        "INSERT INTO group_people (group_id, person_id) SELECT 'manager-browser', id FROM people WHERE name IN (?, ?) AND id IN (SELECT person_id FROM accounts)"
      )
      .run(name, 'Rivéciel')
    fixture
      .prepare(
        `
        INSERT INTO managers (id, managed_person_id, manager_person_id)
        SELECT 'manager-browser-role', managed.id, manager.id
        FROM people AS managed, people AS manager
        WHERE managed.name = ? AND manager.name = ?
      `
      )
      .run(name, 'Rivéciel')
  } finally {
    fixture.close()
  }
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto(`${production.httpsUrl}/me`)
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  const expectStatus = await mountedManagerStatus(page, 'my-managers')
  const add = page.getByRole('button', { name: 'Ajouter des Managers' })
  await add.focus()
  await page.assertVisible(add.and(page.locator(':focus')))
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog')
  const choice = dialog.getByRole('checkbox', { name, exact: true })
  await page.assertVisible(choice.and(page.locator(':focus')))
  await page.keyboard.press('Space')
  await page.assertVisible(
    dialog.getByText(
      'Un Manager peut modifier tes listes, voir les listes que tu vois et ce que tu offres, et réserver en ton nom.',
      { exact: true }
    )
  )
  const submit = dialog.getByRole('button', { name: 'Ajouter (1)', exact: true })
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.assertVisible(submit.and(page.locator(':focus')))
  assert.isTrue(await dialog.evaluate((panel) => panel.scrollWidth <= panel.clientWidth))
  assert.isAtLeast((await submit.boundingBox())!.height, 48)
  await page.keyboard.press('Enter')
  await page.assertVisible(page.locator('#my-managers:focus'))
  await expectStatus('Manager ajouté.')
  const remove = page.getByRole('button', { name: `Retirer ${name}` })
  await page.assertVisible(remove)
  await waitForManagerActionGap(page, 'my-managers', name, 'vertical')
  assert.isAtLeast((await remove.boundingBox())!.height, 48)
  assert.isTrue(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await remove.focus()
  await page.keyboard.press('Enter')
  await page.assertVisible(
    dialog.getByRole('button', { name: 'Annuler' }).and(page.locator(':focus'))
  )
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await page.assertVisible(page.locator('#my-managers:focus'))
  await page.assertVisible(add)
  await expectStatus('Rôle de Manager retiré.')
  const expectResignation = await mountedManagerStatus(page, 'managed-people')
  const resign = page.getByRole('button', { name: `Ne plus gérer ${name}` })
  await resign.click()
  await dialog.getByRole('button', { name: `Ne plus gérer ${name}` }).click()
  await page.assertVisible(page.locator('#managed-people:focus'))
  await expectResignation('Rôle de Manager retiré.')
  assert.deepEqual(errors, [])
})

test('The Person administration page keeps Manager announcements after its actions disappear', async ({
  assert,
  browserContext,
}) => {
  const name = 'Comèteclaire'
  const target = 'Rivebrume'
  const page = await enroll(assert, browserContext, name)
  page.setDefaultTimeout(5000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await production.command('admin:invite', target)
  const fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  try {
    fixture
      .prepare(
        `
      INSERT INTO managers (id, managed_person_id, manager_person_id)
      SELECT 'manager-status-' || accounts.id, managed.id, accounts.person_id
      FROM accounts
      JOIN people AS manager ON manager.id = accounts.person_id
      CROSS JOIN people AS managed
      WHERE managed.name = ? AND manager.name <> ?
    `
      )
      .run(target, name)
  } finally {
    fixture.close()
  }
  await page.goto(`${production.httpsUrl}/admin/people`)
  await page.getByRole('link', { name: `${target} Invitation en attente`, exact: true }).click()
  await page.getByRole('heading', { name: target, exact: true }).waitFor()
  const expectStatus = await mountedManagerStatus(page, 'admin-managers')
  const add = page.getByRole('button', { name: 'Ajouter des Managers' })
  const dialog = page.getByRole('dialog')
  const heading = page.locator('#admin-managers:focus')
  await add.click()
  await dialog.getByRole('checkbox', { name, exact: true }).check()
  await dialog.getByRole('button', { name: 'Ajouter (1)', exact: true }).click()
  await page.assertVisible(heading)
  await page.getByText('Aucune Personne disponible à ajouter.', { exact: true }).waitFor()
  await expectStatus('Manager ajouté.')
  const remove = `Retirer ${name}`
  await waitForManagerActionGap(page, 'admin-managers', name, 'horizontal')
  await page.getByRole('button', { name: remove }).click()
  await dialog.getByRole('button', { name: remove }).click()
  await page.assertVisible(heading)
  await page.assertVisible(add)
  await expectStatus('Rôle de Manager retiré.')
})

test('UI-1 places navigation at the bottom or side and withholds Admin links from Members', async ({
  assert,
  browserContext,
}) => {
  const page = await enrollForDeviceTest(assert, browserContext, 'Navétoile')
  page.setDefaultTimeout(5000)
  await page.setViewportSize({ width: 390, height: 844 })
  const current = page
    .getByRole('link', { name: 'Accueil' })
    .and(page.locator('[aria-current=page]'))
  await current.waitFor()
  assert.isAbove((await current.boundingBox())!.y, 730)
  await page.getByRole('link', { name: 'Moi' }).click()
  await page
    .getByRole('link', { name: 'Administration Personnes, Groupes et invitations', exact: true })
    .click()
  await page.getByRole('link', { name: 'Groupes' }).click()
  await page
    .getByRole('navigation', { name: 'Administration' })
    .getByRole('link', { name: 'Personnes' })
    .click()
  await page.waitForURL('**/admin/people')
  await page.setViewportSize({ width: 800, height: 800 })
  await page.getByRole('link', { name: 'Accueil' }).click()
  await page.waitForURL(`${production.httpsUrl}/`)
  await current.waitFor()
  const groups = page
    .getByRole('navigation', { name: 'Administration' })
    .getByRole('link', { name: 'Groupes' })
  await groups.waitFor({ timeout: 5000 })
  assert.isBelow((await groups.boundingBox())!.x, 264)
  await groups.click()
  await page.waitForURL('**/admin/groups')
  await page
    .getByRole('navigation', { name: 'Administration' })
    .getByRole('link', { name: 'Personnes' })
    .click()
  const fixtures = new DatabaseSync(production.databasePath, { timeout: 5000 })
  try {
    const insert = fixtures.prepare('INSERT INTO groups (id, name, name_key) VALUES (?, ?, ?)')
    for (let row = 10; row < 40; row++) {
      insert.run(`interface-row-${row}`, `Zéphyr ${row}`, `zéphyr ${row}`)
    }
  } finally {
    fixtures.close()
  }
  await page.goto(`${production.httpsUrl}/admin/groups`)
  const last = page.getByRole('link', { name: 'Zéphyr 39', exact: true })
  await last.scrollIntoViewIfNeeded()
  const position = await page.evaluate(() => window.scrollY)
  assert.isAbove(position, 0)
  await page.waitForFunction(
    (previous) => window.history.state?.documentScrollPosition?.top === previous,
    position
  )
  await last.click()
  await page.getByRole('heading', { name: 'Zéphyr 39', exact: true }).waitFor()
  await page.getByRole('banner').getByRole('link', { name: 'Groupes', exact: true }).click()
  await last.waitFor()
  await page.waitForFunction((previous) => window.scrollY === previous, position)
  const db = new DatabaseSync(production.databasePath, { timeout: 5000 })
  try {
    db.prepare(
      'UPDATE accounts SET is_admin = 0 WHERE person_id = (SELECT id FROM people WHERE name = ?)'
    ).run('Navétoile')
  } finally {
    db.close()
  }
  for (const path of ['/', '/me']) {
    const response = await page.goto(production.httpsUrl + path)
    assert.notInclude(await response!.text(), '/admin/')
    assert.equal(await page.locator('a[href^="/admin/"]').count(), 0)
  }
})

async function interfaceScreens(assert: Assert, context: BrowserContext, name: string) {
  const page = await enrollForDeviceTest(assert, context, name)
  const db = new DatabaseSync(production.databasePath, { timeout: 5000 })
  const groupName = 'Rivébrumes'.repeat(6)
  const groupId = `interface-${name}`
  const listId = `list-${name}`
  let personId: string
  try {
    personId = db
      .prepare(
        'SELECT people.id FROM people JOIN accounts ON accounts.person_id = people.id WHERE people.name = ?'
      )
      .get(name)!.id as string
    db.prepare('INSERT INTO groups (id, name, name_key) VALUES (?, ?, ?)').run(
      groupId,
      groupName,
      groupId
    )
    db.prepare('INSERT INTO group_people (group_id, person_id) VALUES (?, ?)').run(
      groupId,
      personId
    )
    const outsideGroup = `${groupId}-outside`
    const candidateId = `${personId}-candidate`
    db.prepare('INSERT INTO groups (id, name, name_key) VALUES (?, ?, ?)').run(
      outsideGroup,
      'Sauléraie'.repeat(6),
      outsideGroup
    )
    db.prepare('INSERT INTO people (id, name, color, shape) VALUES (?, ?, ?, ?)').run(
      candidateId,
      'Sureauvifs'.repeat(6),
      'lilac',
      'shield'
    )
    db.prepare('INSERT INTO accounts (id, person_id, webauthn_user_id) VALUES (?, ?, ?)').run(
      candidateId,
      candidateId,
      candidateId
    )
    db.prepare('INSERT INTO group_people (group_id, person_id) VALUES (?, ?), (?, ?)').run(
      outsideGroup,
      personId,
      outsideGroup,
      candidateId
    )
    const availableGroup = `${groupId}-available`
    db.prepare('INSERT INTO groups (id, name, name_key) VALUES (?, ?, ?)').run(
      availableGroup,
      'Brumeraies'.repeat(6),
      availableGroup
    )
    const managedId = `${personId}-managed`
    db.prepare('INSERT INTO people (id, name, color, shape) VALUES (?, ?, ?, ?)').run(
      managedId,
      'Roselières'.repeat(6),
      'mint',
      'flower'
    )
    db.prepare(
      'INSERT INTO managers (id, manager_person_id, managed_person_id) VALUES (?, ?, ?)'
    ).run(managedId, personId, managedId)
    const insertList = db.prepare(
      'INSERT INTO lists (id, person_id, name, occasion_on, archived_at) VALUES (?, ?, ?, ?, ?)'
    )
    const share = db.prepare('INSERT INTO list_groups (list_id, group_id) VALUES (?, ?)')
    for (const [id, owner, occasion, archived] of [
      [listId, personId, '2099-12-25', null],
      [`${listId}-managed`, managedId, null, null],
      [`${listId}-archived`, managedId, null, '2026-01-01'],
      [`${listId}-other`, candidateId, '2099-12-25', null],
    ] as const)
      insertList.run(id, owner, 'Chandeleurs'.repeat(7), occasion, archived)
    share.run(listId, groupId)
    share.run(`${listId}-other`, outsideGroup)
  } finally {
    db.close()
  }
  await page.goto(`${production.httpsUrl}/me`)
  await page.getByRole('button', { name: 'Ajouter un appareil' }).click()
  const code = await page.locator('#device-dialog code').innerText()
  await page.keyboard.press('Escape')

  const invitation = await production.command('admin:invite', 'Pervençambre'.repeat(5))
  const recovery = await production.command('admin:recover', `--person=${personId}`)
  const guest = await context.browser()!.newContext({ ignoreHTTPSErrors: true })
  const guestPage = await preparePasskey(guest)
  const screens = [
    { page, label: 'accueil', url: '/' },
    { page, label: 'mes-listes', url: '/my-lists' },
    { page, label: 'liste', url: `/lists/${encodeURIComponent(listId)}` },
    { page, label: 'moi', url: '/me' },
    { page, label: 'personnes', url: '/admin/people' },
    { page, label: 'personne', url: `/admin/people/${personId}` },
    { page, label: 'groupes', url: '/admin/groups' },
    { page, label: 'groupe', url: `/admin/groups/${groupId}` },
    { page: guestPage, label: 'connexion', url: '/login' },
    {
      page: guestPage,
      label: 'invitation',
      url: new URL(invitation.stdout.trim().split('\n').at(-1)!).pathname,
    },
    {
      page: guestPage,
      label: 'recuperation',
      url: new URL(recovery.stdout.trim().split('\n').at(-1)!).pathname,
    },
    { page: guestPage, label: 'code', url: '/device' },
    { page: guestPage, label: 'appareil', url: `/device/${code}` },
    { page: guestPage, label: 'erreur', url: '/page-inconnue' },
    { page: guestPage, label: 'lien-invalide', url: '/invitation/inconnue' },
  ]
  return { screens, guest, page }
}

const changedPanels = [
  { screen: 'mes-listes', button: 'Créer une liste' },
  { screen: 'liste', button: 'Actions de la liste', menu: 'Modifier la liste' },
  { screen: 'liste', button: 'Actions de la liste', menu: 'Supprimer la liste' },
  { screen: 'moi', button: 'Modifier mon nom et mon avatar' },
  { screen: 'moi', button: 'Ajouter des Managers' },
  { screen: 'personne', button: 'Autres actions', menu: 'Modifier' },
  { screen: 'personne', button: 'Ajouter des Managers' },
  { screen: 'personne', button: 'Ajouter à des Groupes' },
  { screen: 'groupe', button: 'Ajouter des Personnes' },
]

async function openChangedPanel(page: Page, panel: (typeof changedPanels)[number]) {
  await page.getByRole('button', { name: panel.button, exact: true }).click()
  if (panel.menu) await page.getByRole('menuitem', { name: panel.menu, exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.waitFor()
  return dialog
}

async function assertScreenFits(assert: Assert, page: Page, label: string) {
  assert.isTrue(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    label
  )
  for (const button of await page.getByRole('button').all()) {
    assert.isTrue(
      await button.evaluate((element) => {
        const box = element.getBoundingClientRect()
        const range = document.createRange()
        range.selectNodeContents(element)
        return (
          element.scrollWidth <= element.clientWidth &&
          [...range.getClientRects()].every((part) => part.width <= box.width + 1)
        )
      }),
      label
    )
  }
}

test('UI-2 wraps unbroken names and keeps action labels inside the viewport')
  .with([
    { width: 360, height: 640, zoom: false, last: 'Florétoile' },
    { width: 390, height: 844, zoom: false, last: 'Florébrume' },
    { width: 800, height: 800, zoom: false, last: 'Florévague' },
    { width: 1280, height: 800, zoom: false, last: 'Florélande' },
    { width: 360, height: 640, zoom: true, last: 'Florésente' },
  ])
  .run(async ({ assert, browserContext }, { width, height, zoom, last }) => {
    // Each size has its own scene: a name belongs to one Account.
    const name = 'Florétoile'.repeat(5) + last
    const { screens, guest, page } = await interfaceScreens(assert, browserContext, name)
    const errors: string[] = []
    for (const tab of [page, ...guest.pages()]) {
      tab.on('pageerror', (error) => errors.push(error.message))
      tab.on('console', (entry) => {
        if (entry.type() === 'error' && !entry.text().includes('404')) errors.push(entry.text())
      })
    }
    await mkdir('tmp/l06a-visual', { recursive: true })
    try {
      for (const { page: tab, label, url } of screens) {
        await tab.setViewportSize({ width, height })
        const response = await tab.goto(production.httpsUrl + url)
        const policy = response?.headers()['content-security-policy']
        assert.include(policy, "style-src 'self';")
        assert.notMatch(await response!.text(), /<style[\s>]|<[^>]+\sstyle=/i, label)
        await tab.getByRole('heading', { level: 1 }).first().waitFor()
        if (zoom) await tab.evaluate(() => (document.documentElement.style.fontSize = '200%'))
        await assertScreenFits(assert, tab, label)
        if (label === 'personne' || label === 'groupe') {
          assert.equal(await tab.locator('.admin-links').count(), 0)
        }
        if (label === 'personnes' || label === 'personne') {
          const arrows = tab.locator('.admin-row-link .row-arrow')
          await arrows.first().waitFor()
          for (const arrow of await arrows.all())
            assert.closeTo((await arrow.boundingBox())!.width, 22, 1)
        }
        if (label === 'groupe') {
          const banner = tab.getByRole('banner')
          const menu = banner.getByRole('button', { name: 'Autres actions' })
          await menu.waitFor()
          const header = (await banner.boundingBox())!
          const trigger = (await menu.boundingBox())!
          assert.closeTo(
            trigger.x + trigger.width,
            header.x + header.width - (width < 768 ? (zoom ? 28 : 14) : 0),
            1
          )
          assert.equal(
            await tab.locator('.admin-list').evaluate((list) => getComputedStyle(list).overflow),
            'hidden'
          )
        }
        if (width === 390 || width === 1280) {
          await tab.screenshot({ path: `tmp/l06a-visual/${width}-${label}.png` })
        }
      }
      for (const panel of changedPanels) {
        const screen = screens.find(({ label }) => label === panel.screen)!
        await page.goto(production.httpsUrl + screen.url)
        if (zoom) await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
        const dialog = await openChangedPanel(page, panel)
        assert.isTrue(
          await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth),
          panel.button
        )
        await assertScreenFits(assert, page, panel.button)
        await page.keyboard.press('Escape')
        await dialog.waitFor({ state: 'hidden' })
      }
      await page.goto(`${production.httpsUrl}/admin/people`)
      await page.getByRole('button', { name: 'Créer une Personne' }).click()
      if (zoom) await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
      const panel = page.getByRole('dialog')
      await panel.getByLabel('Nom').fill(name)
      if (width < 768) {
        const box = (await panel.boundingBox())!
        assert.closeTo(box.x, 0, 1)
        assert.closeTo(box.width, width, 1)
        assert.isAtLeast(
          await panel.evaluate((element) =>
            Number.parseFloat(getComputedStyle(element).paddingBottom)
          ),
          18
        )
      }
      assert.isTrue(await panel.evaluate((element) => element.scrollWidth <= element.clientWidth))
      await assertScreenFits(assert, page, 'create-person')
      if (width === 390 || width === 1280) {
        await page.screenshot({ path: `tmp/l06a-visual/${width}-panneau.png` })
      }
      await page.keyboard.press('Escape')
      await panel.waitFor({ state: 'hidden' })
    } finally {
      await guest.close()
    }
    assert.deepEqual(errors, [])
  })

test('UI-3 gives actions a 48px target and visible pointer states', async ({
  assert,
  browserContext,
}) => {
  const { screens, guest } = await interfaceScreens(assert, browserContext, 'Gestélune')
  try {
    for (const { page, label, url } of screens) {
      page.setDefaultTimeout(5000)
      await page.goto(production.httpsUrl + url)
      await page.getByRole('heading', { level: 1 }).first().waitFor()
      await assertPointerActions(assert, page, label)
      for (const panel of changedPanels.filter((choice) => choice.screen === label)) {
        const dialog = await openChangedPanel(page, panel)
        const checkbox = dialog.getByRole('checkbox').first()
        if (await checkbox.count()) await checkbox.check()
        await assertPointerActions(assert, page, panel.button)
        for (const radio of await dialog.locator('.avatar-option').all()) {
          const box = (await radio.boundingBox())!
          assert.isAtLeast(box.width, 48, panel.button)
          assert.isAtLeast(box.height, 48, panel.button)
          assert.equal(await radio.evaluate((el) => getComputedStyle(el).cursor), 'pointer')
        }
        await page.keyboard.press('Escape')
        await dialog.waitFor({ state: 'hidden' })
      }
    }
  } finally {
    await guest.close()
  }
  assert.isAbove(screens.length, 0)
})

async function assertPointerActions(assert: Assert, page: Page, label: string) {
  const scope = (await page.locator('dialog[open]').count()) ? page.locator('dialog[open]') : page
  const actions = scope.locator(':is(button:enabled, a[href]):visible:not(.skip-link)')
  for (const action of await actions.all()) {
    const box = (await action.boundingBox())!
    assert.isAtLeast(box.width, 48, label)
    assert.isAtLeast(box.height, 48, label)
    assert.equal(await action.evaluate((el) => getComputedStyle(el).cursor), 'pointer', label)
    if ((await action.evaluate((el) => el.tagName)) === 'BUTTON') {
      assert.equal(await action.evaluate((el) => getComputedStyle(el).userSelect), 'none')
      await page.mouse.move(0, 0)
      const resting = await action.evaluate((el) => getComputedStyle(el).backgroundColor)
      await action.hover()
      await page.waitForFunction(
        ({ element, background }) => getComputedStyle(element).backgroundColor !== background,
        { element: (await action.elementHandle())!, background: resting }
      )
    }
  }
}

test('UI-4 opens a panel from a keyboard menu and restores focus', async ({
  assert,
  browserContext,
}) => {
  const page = await enrollForDeviceTest(assert, browserContext, 'Claviélune')
  page.setDefaultTimeout(5000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (entry) => {
    if (entry.type() === 'error') errors.push(entry.text())
  })
  await page.goto(`${production.httpsUrl}/admin/people`)
  await page.getByRole('link', { name: 'Claviélune Admin', exact: true }).click()
  await page.waitForURL('**/admin/people/*')
  await page.waitForFunction(() =>
    Boolean(Reflect.get(document.querySelector('#app')!, '__vue_app__'))
  )
  await mkdir('tmp/l06a-visual', { recursive: true })
  for (const { width, height } of [
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize({ width, height })
    const trigger = page.getByRole('button', { name: 'Autres actions' })
    for (let step = 0; step < 30 && !(await trigger.and(page.locator(':focus')).count()); step++) {
      await page.keyboard.press('Tab')
    }
    await trigger.and(page.locator(':focus')).waitFor()
    await page.evaluate(() => {
      // Deliver pointer movement when the menu receives focus, before roving focus runs.
      const interrupt = (event: FocusEvent) => {
        if (!(event.target instanceof HTMLElement) || event.target.getAttribute('role') !== 'menu')
          return
        document.removeEventListener('focus', interrupt, true)
        document.body.dispatchEvent(
          new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse' })
        )
      }
      document.addEventListener('focus', interrupt, true)
    })
    await page.keyboard.press('Enter')
    await page
      .getByRole('menuitem', { name: 'Modifier', exact: true })
      .and(page.locator(':focus'))
      .waitFor()
    assert.equal(await page.locator('style').count(), 0)
    await page.screenshot({ path: `tmp/l06a-visual/${width}-menu.png` })
    await page.keyboard.press('Enter')
    const panel = page.getByRole('dialog')
    await panel.getByLabel('Nom').and(page.locator(':focus')).waitFor()
    assert.equal(await page.locator('style').count(), 0)
    await page.screenshot({ path: `tmp/l06a-visual/${width}-modifier.png` })
    for (let step = 0; step < 6; step++) {
      await page.keyboard.press('Tab')
      await panel.locator(':focus').waitFor()
      assert.isAbove(
        await panel
          .locator(':focus')
          .evaluate((el) => Number.parseFloat(getComputedStyle(el).outlineWidth)),
        0
      )
    }
    await page.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })
    await trigger.and(page.locator(':focus')).waitFor()
  }
  assert.deepEqual(errors, [])
})

test('R27 shows the Admin and managed Invitation badges in the Person header', async ({
  assert,
  browserContext,
}) => {
  const page = await enrollForDeviceTest(assert, browserContext, 'Cendrétoile')
  await production.command('admin:invite', 'Brumeclaire')
  using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  fixture.exec(`
    INSERT INTO managers (id, managed_person_id, manager_person_id)
    SELECT 'r27-manager', managed.id, manager.id
    FROM people managed, people manager
    WHERE managed.name = 'Brumeclaire' AND manager.name = 'Cendrétoile'
  `)
  await page.goto(`${production.httpsUrl}/admin/people`)
  await page.getByRole('link', { name: /^Cendrétoile(?: |$)/ }).click()
  const badges = page.locator('.account-identity .account-badge')
  await page.getByRole('heading', { name: 'Cendrétoile', exact: true }).waitFor()
  assert.deepEqual(await badges.allInnerTexts(), ['Admin'])
  await page.goto(`${production.httpsUrl}/admin/people`)
  await page.getByRole('link', { name: /^Brumeclaire(?: |$)/ }).click()
  await page.getByRole('heading', { name: 'Brumeclaire', exact: true }).waitFor()
  assert.deepEqual(await badges.allInnerTexts(), ['Invitation en attente'])
})

test('UI-5 announces cancellation in a region that survives removal of the pending link', async ({
  assert,
  browserContext,
}) => {
  const page = await enrollForDeviceTest(assert, browserContext, 'Annoncélune')
  page.setDefaultTimeout(5000)
  await production.command('admin:invite', 'Pervençambre')
  await page.goto(`${production.httpsUrl}/admin/people`)
  await page.getByRole('link', { name: /^Pervençambre(?: |$)/ }).click()
  await page.getByRole('region', { name: 'Accès' }).getByText('Invitation en attente').waitFor()
  const cancel = page.getByRole('button', { name: 'Annuler le lien', exact: true })
  await page
    .getByRole('region', { name: 'Accès' })
    .locator('[role=status]')
    .last()
    .evaluate((region) => {
      region.setAttribute('data-original-link-status', '')
    })
  await cancel.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Annuler le lien' }).click()
  await page
    .getByRole('region', { name: 'Accès' })
    .getByText('Invitation en attente')
    .waitFor({ state: 'hidden' })
  await page
    .locator('.account-badges')
    .getByText('Invitation en attente')
    .waitFor({ state: 'hidden' })
  const status = page.locator('[data-original-link-status][role=status]')
  assert.equal(await status.count(), 1)
  await status.filter({ hasText: 'Modification enregistrée.' }).waitFor()
})

test('UI-6 retains rejected input and sends only one request for two quick presses', async ({
  assert,
  browserContext,
}) => {
  const page = await enrollForDeviceTest(assert, browserContext, 'Formélune')
  await page.goto(`${production.httpsUrl}/admin/groups`)
  await page.getByRole('button', { name: 'Créer un Groupe' }).click()
  const dialog = page.getByRole('dialog')
  const name = dialog.getByLabel('Nom')
  const submit = dialog.getByRole('button', { name: 'Créer', exact: true })
  await name.fill('Rives dorées')
  let requests = 0
  let release!: () => void
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/admin/groups', async (route) => {
    requests++
    await held
    await route.fulfill({ status: 422, json: { message: 'Nom refusé.' } })
  })
  try {
    await submit.dblclick()
    await dialog.locator('button[aria-busy=true]:disabled').waitFor({ timeout: 5000 })
  } finally {
    release()
  }
  await dialog.getByRole('alert').filter({ hasText: 'Nom refusé.' }).waitFor()
  assert.equal(requests, 1)
  assert.equal(await name.inputValue(), 'Rives dorées')
  await page.unroute('**/admin/groups')
  await page.route('**/admin/groups', (route) => route.abort('internetdisconnected'))
  await submit.click()
  await dialog
    .getByRole('alert')
    .filter({ hasText: 'Pas de connexion. Réessaie dans un instant' })
    .waitFor()
  assert.equal(await name.inputValue(), 'Rives dorées')
  await page.unroute('**/admin/groups')
  const late = await holdRequest(page, '**/admin/groups', 'POST')
  try {
    await submit.click()
    await late.started
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'Créer un Groupe' }).click()
    await name.fill('Deuxième saisie')
  } finally {
    late.release()
  }
  await page.getByText('Modification enregistrée.', { exact: true }).waitFor()
  await page
    .locator('.admin-row-link')
    .filter({ hasText: 'Rives dorées' })
    .waitFor({ state: 'attached' })
  await dialog.waitFor()
  assert.equal(await name.inputValue(), 'Deuxième saisie')
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  await page.getByRole('link', { name: 'Rives dorées', exact: true }).waitFor()
})

test('Group membership announces a change after the action disappears')
  .with([
    { id: 'group-remove-browser', name: 'Aubeclaire', add: false },
    { id: 'group-add-browser', name: 'Aubevive', add: true },
  ])
  .run(async ({ assert, browserContext }, { id, name, add }) => {
    const page = await enroll(assert, browserContext, name)
    const fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
    try {
      fixture.prepare('INSERT INTO groups (id, name, name_key) VALUES (?, ?, ?)').run(id, name, id)
      fixture
        .prepare(
          'INSERT INTO group_people (group_id, person_id) SELECT ?, id FROM people WHERE name <> ? OR ?'
        )
        .run(id, name, add ? 0 : 1)
    } finally {
      fixture.close()
    }
    await page.goto(`${production.httpsUrl}/admin/groups/${id}`)
    const heading = page.locator('#group-people')
    const section = page.locator('section[aria-labelledby="group-people"]')
    const trigger = section.getByRole('button', {
      name: add ? 'Ajouter des Personnes' : `Retirer ${name} du Groupe`,
      exact: true,
    })
    const expectStatus = await mountedManagerStatus(page, 'group-people')
    await trigger.click()
    const dialog = page.getByRole('dialog')
    if (add) await dialog.getByRole('checkbox', { name, exact: true }).check()
    await dialog
      .getByRole('button', {
        name: add ? 'Ajouter (1)' : `Retirer ${name} du Groupe`,
        exact: true,
      })
      .click()
    await trigger.waitFor({ state: 'detached' })
    await page.assertVisible(heading.and(page.locator(':focus')))
    await expectStatus('Modification enregistrée.')
  })

test('Deleting a Group announces success in the destination list', async ({
  assert,
  browserContext,
}) => {
  const page = await enroll(assert, browserContext, 'Givrétoile')
  const fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  try {
    fixture
      .prepare('INSERT INTO groups (id, name, name_key) VALUES (?, ?, ?)')
      .run('group-delete-browser', 'Rochebrume', 'rochebrume')
  } finally {
    fixture.close()
  }
  await page.goto(`${production.httpsUrl}/admin/groups/group-delete-browser`)
  await page.getByRole('button', { name: 'Autres actions' }).click()
  await page.getByRole('menuitem', { name: 'Supprimer le Groupe' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer le Groupe' }).click()
  await page.waitForURL('**/admin/groups')
  await page.assertVisible(page.locator('#main-content:focus'))
  await page.assertVisible(
    page.getByRole('status').filter({ hasText: 'Modification enregistrée.' })
  )
})

test('ADM-19 adds two People with avatars and updates the avatar in Moi without navigating', async ({
  assert,
  browserContext,
}) => {
  const page = await enrollForDeviceTest(assert, browserContext, 'Mirélune')
  page.setDefaultTimeout(5000)
  await production.command('admin:invite', 'Aubétoile')
  await production.command('admin:invite', 'Nivélune')
  using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  fixture.exec(
    "INSERT INTO groups (id, name, name_key) VALUES ('avatar-group', 'Saulaie', 'saulaie')"
  )
  await page.goto(production.httpsUrl + '/admin/groups/avatar-group')
  await page.getByRole('button', { name: 'Ajouter des Personnes' }).click()
  const panel = page.getByRole('dialog')
  assert.isTrue(await panel.getByRole('button', { name: 'Ajouter (0)' }).isDisabled())
  for (const name of ['Aubétoile', 'Nivélune'])
    await panel.getByRole('checkbox', { name, exact: true }).check()
  await panel.getByRole('button', { name: 'Ajouter (2)' }).click()
  await panel.waitFor({ state: 'hidden' })
  for (const name of ['Aubétoile', 'Nivélune']) {
    await page.getByRole('link', { name, exact: true }).locator('.person-avatar').waitFor()
  }
  await page.goto(production.httpsUrl + '/me')
  await page.evaluate(() => {
    document.documentElement.dataset.avatarTest = 'retained'
  })
  await page.getByRole('button', { name: /Modifier mon nom/ }).click()
  await panel.getByTitle('Lilas', { exact: true }).click()
  assert.isTrue(await panel.getByRole('radio', { name: 'Lilas', exact: true }).isChecked())
  await panel.getByTitle('Écusson', { exact: true }).click()
  assert.isTrue(await panel.getByRole('radio', { name: 'Écusson', exact: true }).isChecked())
  await panel.getByRole('button', { name: 'Enregistrer' }).click()
  await panel.waitFor({ state: 'hidden' })
  await page.locator('.account-identity .avatar-lilac.avatar-shield').waitFor()
  assert.equal(await page.locator('html').getAttribute('data-avatar-test'), 'retained')
})

test('MGR-12 appoints two Managers in Moi with avatars and explains their rights', async ({
  assert,
  browserContext,
}) => {
  const page = await enrollForDeviceTest(assert, browserContext, 'Étolune')
  page.setDefaultTimeout(5000)
  for (const name of ['Aurétoile', 'Rivétoile']) {
    const candidate = await browserContext.browser()!.newContext({ ignoreHTTPSErrors: true })
    try {
      await enrollForDeviceTest(assert, candidate, name)
    } finally {
      await candidate.close()
    }
  }
  using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  fixture.exec(`
    INSERT INTO groups (id, name, name_key) VALUES ('avatar-managers', 'Aulnaie', 'aulnaie');
    INSERT INTO group_people (group_id, person_id)
    SELECT 'avatar-managers', id FROM people WHERE name IN ('Étolune', 'Aurétoile', 'Rivétoile');
  `)
  await page.goto(production.httpsUrl + '/me')
  await page.getByRole('button', { name: 'Ajouter des Managers' }).click()
  const panel = page.getByRole('dialog')
  assert.isTrue(
    await panel.getByText('Un Manager peut modifier tes listes', { exact: false }).isVisible()
  )
  for (const name of ['Aurétoile', 'Rivétoile'])
    await panel.getByRole('checkbox', { name, exact: true }).check()
  await panel.getByRole('button', { name: 'Ajouter (2)' }).click()
  await panel.waitFor({ state: 'hidden' })
  for (const name of ['Aurétoile', 'Rivétoile']) {
    await page.locator('.manager-row').filter({ hasText: name }).locator('.person-avatar').waitFor()
  }
})

test('LST-11 a List shared with Famille reaches the home of its members and of nobody else', async ({
  assert,
  browserContext,
}) => {
  const browser = browserContext.browser()!
  await using paulContext = await browser.newContext({ ignoreHTTPSErrors: true })
  await using zoeContext = await browser.newContext({ ignoreHTTPSErrors: true })
  const lea = await enrollForDeviceTest(assert, browserContext, 'Léaline')
  const paul = await enrollForDeviceTest(assert, paulContext, 'Paulin')
  const zoe = await enrollForDeviceTest(assert, zoeContext, 'Zoélie')
  for (const page of [lea, paul, zoe]) page.setDefaultTimeout(5000)
  using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  fixture.exec(`
    INSERT INTO groups (id, name, name_key) VALUES
      ('019b3f42-8500-7010-8000-0000000000a1', 'Famille', 'famille'),
      ('019b3f42-8500-7010-8000-0000000000a2', 'Chorale', 'chorale');
    INSERT INTO group_people (group_id, person_id)
    SELECT '019b3f42-8500-7010-8000-0000000000a1', id FROM people WHERE name IN ('Léaline', 'Paulin');
    INSERT INTO group_people (group_id, person_id)
    SELECT '019b3f42-8500-7010-8000-0000000000a2', id FROM people WHERE name IN ('Léaline', 'Zoélie');
  `)

  await lea.goto(production.httpsUrl)
  await lea.getByRole('link', { name: 'Mes listes', exact: true }).click()
  await lea.getByRole('button', { name: 'Créer une liste', exact: true }).click()
  const panel = lea.getByRole('dialog')
  await panel.getByLabel('Nom', { exact: true }).fill('Noël enchanté')
  await panel.getByLabel('Date de l’occasion (facultative)').fill('2099-12-25')
  assert.isTrue(await panel.getByRole('checkbox', { name: 'Famille', exact: true }).isChecked())
  await panel.getByRole('checkbox', { name: 'Chorale', exact: true }).uncheck()
  await panel.getByRole('button', { name: 'Créer', exact: true }).click()
  await lea.waitForURL('**/lists/*')
  await lea.getByRole('heading', { name: 'Noël enchanté', level: 1 }).waitFor()
  await lea.getByText('Partagée avec Famille', { exact: true }).waitFor()

  await paul.goto(production.httpsUrl)
  await paul.getByRole('heading', { name: 'Léaline', exact: true }).waitFor()
  await paul.getByRole('link', { name: 'Noël enchanté' }).click()
  await paul.getByRole('heading', { name: 'Noël enchanté', level: 1 }).waitFor()
  // A member changes nothing on this List: they only choose how to look at it.
  await paul.getByRole('button', { name: 'Actions de la liste' }).click()
  await paul.getByRole('menu').waitFor()
  assert.deepEqual(await paul.getByRole('menuitem').allTextContents(), ['Vue neutre'])

  await zoe.goto(production.httpsUrl)
  await zoe.getByRole('heading', { name: 'Léaline', exact: true }).waitFor()
  await zoe.getByText('Pas encore de liste').waitFor()
  assert.notInclude(await zoe.content(), 'Noël enchanté')
  const hidden = await zoe.goto(lea.url())
  assert.equal(hidden!.status(), 404)
})

test('The keyboard alone creates, edits and deletes a List and returns focus to its trigger', async ({
  assert,
  browserContext,
}) => {
  const page = await enrollForDeviceTest(assert, browserContext, 'Clavélune')
  page.setDefaultTimeout(5000)
  const focused = (target: ReturnType<Page['locator']>) =>
    target.and(page.locator(':focus-visible')).waitFor()
  const tabTo = async (target: ReturnType<Page['locator']>) => {
    for (let tab = 0; tab < 15; tab++) {
      await page.keyboard.press('Tab')
      if (await target.evaluate((element) => element.matches(':focus-visible'))) break
    }
    await focused(target)
  }
  await page.goto(`${production.httpsUrl}/my-lists`)
  const create = page.getByRole('button', { name: 'Créer une liste', exact: true })
  await tabTo(create)
  await page.keyboard.press('Enter')
  const panel = page.getByRole('dialog')
  const name = panel.getByLabel('Nom', { exact: true })
  await focused(name)
  await page.keyboard.press('Escape')
  await focused(create)
  await page.keyboard.press('Enter')
  await focused(name)
  await page.keyboard.insertText('Solstice')
  await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: 'Solstice', level: 1 }).waitFor()
  await page.getByText('Brouillon : personne d’autre que toi ne la voit').waitFor()

  const actions = page.getByRole('button', { name: 'Actions de la liste' })
  await tabTo(actions)
  await page.keyboard.press('Enter')
  await focused(page.getByRole('menuitem', { name: 'Modifier la liste' }))
  await page.keyboard.press('Enter')
  await focused(name)
  await page.keyboard.press('Control+A')
  await page.keyboard.insertText('Équinoxe')
  await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: 'Équinoxe', level: 1 }).waitFor()
  await panel.waitFor({ state: 'hidden' })
  await focused(actions)

  await page.keyboard.press('Enter')
  for (const entry of [
    'Lien de partage',
    'Reprendre des souhaits',
    'Archiver',
    'Supprimer la liste',
  ]) {
    await page.keyboard.press('ArrowDown')
    await focused(page.getByRole('menuitem', { name: entry, exact: true }))
  }
  await page.keyboard.press('Enter')
  await panel.getByRole('heading', { name: 'Supprimer « Équinoxe » ?' }).waitFor()
  await tabTo(panel.getByRole('button', { name: 'Supprimer', exact: true }))
  await page.keyboard.press('Enter')
  await page.waitForURL('**/my-lists')
  await page.getByText('Liste supprimée.').waitFor()
  assert.equal(await page.getByRole('link', { name: 'Équinoxe' }).count(), 0)
})

test('The chosen avatar shape is blue and the others stay grey', async ({
  assert,
  browserContext,
}) => {
  const page = await enrollForDeviceTest(assert, browserContext, 'Teintélune')
  page.setDefaultTimeout(5000)
  await page.goto(`${production.httpsUrl}/me`)
  await page.getByRole('button', { name: /Modifier mon nom/ }).click()
  const panel = page.getByRole('dialog')
  const colors = async (checked: boolean) => {
    const shapes = panel.locator(
      `.avatar-option:has(.person-avatar)${checked ? ':has(:checked)' : ':not(:has(:checked))'} .person-avatar`
    )
    const found = await shapes.evaluateAll((icons) =>
      icons.map((icon) => getComputedStyle(icon).color)
    )
    return [...new Set(found)]
  }
  await panel.getByTitle('Écusson', { exact: true }).click()
  await page.assertExists(
    panel.locator('.avatar-option:has(:checked)').filter({ has: page.locator('.person-avatar') })
  )
  assert.isTrue(await panel.getByRole('radio', { name: 'Écusson', exact: true }).isChecked())
  assert.deepEqual(await colors(true), ['rgb(30, 58, 138)'])
  assert.deepEqual(await colors(false), ['rgb(59, 75, 107)'])
})
