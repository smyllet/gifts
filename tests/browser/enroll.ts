import type { Assert } from '@japa/assert'
import type { BrowserContext } from 'playwright'
import { production } from '../bootstrap.js'

export async function preparePasskey(browserContext: BrowserContext) {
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

export async function enroll(assert: Assert, browserContext: BrowserContext, name: string) {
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
