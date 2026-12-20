/// <reference lib="dom" />
import AxeBuilder from '@axe-core/playwright'
import { mkdir } from 'node:fs/promises'
import { test } from '@japa/runner'
import type { Assert } from '@japa/assert'
import type { BrowserContext } from 'playwright'
import { production } from '../bootstrap.js'

async function preparePasskey(browserContext: BrowserContext) {
  const page = await browserContext.newPage()
  const cdp = await browserContext.newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
    },
  })
  return page
}

async function enroll(assert: Assert, browserContext: BrowserContext, name: string) {
  const { stdout } = await production.command('admin:invite', name)
  const invitation = stdout.match(/https:\/\/localhost:\d+\/invitation\/[^\s]+/)?.[0]
  assert.isString(invitation)
  const page = await preparePasskey(browserContext)
  await page.goto(invitation!)
  await page.getByRole('heading', { name: `Bonjour ${name}` }).waitFor()
  const accepted = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && /\/link\/invitation\/[^/]+$/.test(response.url())
  )
  await page.getByRole('button', { name: 'Entrer' }).click()
  const acceptedResponse = await accepted
  assert.equal(acceptedResponse.status(), 200)
  await page.waitForURL(`${production.httpsUrl}/`)
  await page.getByRole('heading', { name: `Bonjour ${name}` }).waitFor()
  return page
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
  await page.getByRole('button', { name: 'Se déconnecter' }).click()
  await page.getByRole('button', { name: 'Se connecter' }).waitFor()
  assert.equal(await page.getByRole('textbox').count(), 0)
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await page.getByRole('heading', { name: 'Bonjour Aubépeline' }).waitFor()
  assert.equal(new URL(page.url()).pathname, '/')
})

test('AUTH-16 keeps the signed-in page out of Back navigation after logout', async ({
  assert,
  browserContext,
}) => {
  const page = await enroll(assert, browserContext, 'Rosélune')
  await page.goto(`${production.httpsUrl}/?next=1`)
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
    assert.isTrue(await enter.evaluate((element) => element.matches(':focus-visible')))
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
