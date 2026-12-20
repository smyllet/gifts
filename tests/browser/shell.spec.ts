/// <reference lib="dom" />
import { mkdir } from 'node:fs/promises'
import AxeBuilder from '@axe-core/playwright'
import { test } from '@japa/runner'
import type { Assert } from '@japa/assert'
import type { Page } from 'playwright'
import { productionBaseUrl as baseUrl } from '../bootstrap.js'

async function checkPage(assert: Assert, page: Page, name: string, exercise: () => Promise<void>) {
  const errors: string[] = []
  page.on('console', (entry) => {
    const expected404 =
      entry.location().url === `${baseUrl}/unknown-page` &&
      entry.text().startsWith('Failed to load resource:')
    if (entry.type() === 'error' && !expected404) errors.push(entry.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  try {
    page.setDefaultTimeout(8000)
    await exercise()
    const { violations } = await new AxeBuilder({ page }).analyze()
    assert.deepEqual(
      violations.filter(({ impact }) => impact === 'serious' || impact === 'critical'),
      []
    )
    assert.deepEqual(errors, [])
  } catch (error) {
    await mkdir('tmp/browser-screenshots', { recursive: true })
    await page.screenshot({ path: `tmp/browser-screenshots/${name}.png`, fullPage: true })
    throw error
  }
}

for (const viewport of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test(`Guest pages are readable and keyboard accessible at ${viewport.width}px`, async ({
    assert,
    browserContext,
  }) => {
    const page = await browserContext.newPage()
    await page.setViewportSize(viewport)
    await checkPage(assert, page, `guest-${viewport.width}`, async () => {
      const home = await page.goto(baseUrl)
      assert.equal(home?.status(), 200)
      const policy = home?.headers()['content-security-policy']
      assert.include(policy, "style-src 'self';")
      assert.notInclude(policy, "'unsafe-inline'")
      await page.getByRole('heading', { name: 'Content de te revoir' }).waitFor()
      await page.getByText('Gifts', { exact: true }).waitFor()
      assert.equal(await page.getByRole('navigation').count(), 0)
      const homeAudit = await new AxeBuilder({ page }).analyze()
      assert.deepEqual(
        homeAudit.violations.filter(({ impact }) => impact === 'serious' || impact === 'critical'),
        []
      )

      const missing = await page.goto(`${baseUrl}/unknown-page`)
      assert.equal(missing?.status(), 404)
      await page.getByRole('heading', { name: 'Page introuvable' }).waitFor()
      await page.evaluate(async () => {
        document.documentElement.style.setProperty('font-size', '200%', 'important')
        await document.fonts.ready
      })
      const goHome = page.getByRole('link', { name: 'Retour à l’accueil' })
      const buttonBox = await goHome.boundingBox()
      assert.isAtLeast(buttonBox?.height ?? 0, 48)
      assert.isTrue(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      const errorAudit = await new AxeBuilder({ page }).analyze()
      assert.deepEqual(
        errorAudit.violations.filter(({ impact }) => impact === 'serious' || impact === 'critical'),
        []
      )
      await goHome.evaluate((link) => (link as HTMLElement).blur())
      await page.keyboard.press('Tab')
      assert.isTrue(await goHome.evaluate((link) => link.matches(':focus-visible')))
      await page.keyboard.press('Enter')
      await page.getByRole('heading', { name: 'Content de te revoir' }).waitFor()
      await page.getByText('Gifts', { exact: true }).waitFor()
      assert.equal(new URL(page.url()).pathname, '/login')
    })
  })

  test(`App layout navigation adapts at ${viewport.width}px`, async ({
    assert,
    browserContext,
  }) => {
    const page = await browserContext.newPage()
    await page.setViewportSize(viewport)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await checkPage(assert, page, `layout-${viewport.width}`, async () => {
      await page.goto(`${baseUrl}/test/app-shell`)
      await page.getByRole('heading', { name: 'Accueil' }).waitFor()
      await page.evaluate(() => document.fonts.ready)

      const nav = page.getByRole('navigation')
      const firstLink = nav.getByRole('link').first()
      const initialBox = await nav.boundingBox()
      const linkBox = await firstLink.boundingBox()
      assert.isAtLeast(linkBox?.width ?? 0, 48)
      assert.isAtLeast(linkBox?.height ?? 0, 48)
      assert.equal(await firstLink.getAttribute('aria-current'), 'page')
      assert.equal(await nav.evaluate((element) => getComputedStyle(element).position), 'sticky')
      assert.equal(
        await nav.evaluate((element) => getComputedStyle(element).flexDirection),
        viewport.width < 1280 ? 'row' : 'column'
      )
      assert.isAtMost(
        await nav.evaluate((element) =>
          Number.parseFloat(getComputedStyle(element).transitionDuration)
        ),
        0.00001
      )
      const countRows = () =>
        nav
          .getByRole('link')
          .evaluateAll(
            (links) =>
              new Set(links.map((link) => Math.round(link.getBoundingClientRect().top))).size
          )
      if (viewport.width < 1280) {
        assert.equal(await countRows(), 1)
        const labelLines = await nav.getByRole('link').evaluateAll((links) =>
          links.map((link) => {
            const range = document.createRange()
            range.selectNodeContents(link.lastChild!)
            return range.getClientRects().length
          })
        )
        assert.deepEqual(labelLines, [1, 1, 1, 1])
      }
      const title = page.getByRole('heading', { name: 'Accueil' })
      const titleStyle = await title.evaluate((element) => {
        const { fontSize, lineHeight, letterSpacing } = getComputedStyle(element)
        return { fontSize, lineHeight, letterSpacing }
      })
      assert.deepEqual(titleStyle, {
        fontSize: '30px',
        lineHeight: '34.5px',
        letterSpacing: '-0.6px',
      })
      const heading = await title.boundingBox()
      const content = await page.locator('main p').boundingBox()
      assert.equal(content?.x, heading?.x)
      if (viewport.width === 1280) {
        const main = await page.locator('main').boundingBox()
        assert.equal(main?.width, 672)
        const sidebar = await page.locator('.app-sidebar').boundingBox()
        assert.closeTo(
          (main?.x ?? 0) + (main?.width ?? 0) / 2,
          ((sidebar?.width ?? 0) + 1280) / 2,
          1
        )
      }

      await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
      await page.waitForFunction(
        () => getComputedStyle(document.documentElement).fontSize === '32px'
      )
      assert.isTrue(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      if (viewport.width < 1280) {
        assert.equal(await nav.evaluate((element) => getComputedStyle(element).position), 'static')
        const zoomedBox = await nav.boundingBox()
        assert.isAbove(zoomedBox?.height ?? 0, initialBox?.height ?? 0)
        assert.equal(await countRows(), 2)
      }
      await page.keyboard.press('Tab')
      await page.keyboard.press('Enter')
      assert.isTrue(await page.locator('main').evaluate((main) => main === document.activeElement))
    })
  })
}

test('A51 handles setup and template failures in a real production SSR build', async ({
  assert,
}) => {
  for (const phase of ['setup', 'template']) {
    const response = await fetch(`${baseUrl}/test/failing-page/${phase}`)
    assert.equal(response.status, 500)
    const html = await response.text()
    assert.include(html, '<h1 class="page-title">Un problème est survenu</h1>')
    assert.notInclude(html, 'INTERNAL_TEST_DETAIL')
  }
})

test('R3 renders the emergency template when the error page fails in SSR', async ({ assert }) => {
  const response = await fetch(`${baseUrl}/test/emergency`)
  assert.equal(response.status, 500)
  assert.equal(response.headers.get('x-frame-options'), 'DENY')
  const html = await response.text()
  assert.include(html, '<h1>Un problème est survenu</h1>')
  assert.include(html, 'href="/"')
  assert.notInclude(html, 'INTERNAL_TEST_DETAIL')
})

test('A66 contains asynchronous SSR failures in the production process', async ({ assert }) => {
  const requests = ['prefetch', 'effect', 'watch'].map(async (phase) => {
    const response = await fetch(`${baseUrl}/test/failing-page/${phase}`)
    return { status: response.status, text: await response.text() }
  })
  const results = await Promise.all(requests)
  assert.deepEqual(
    results.map(({ status }) => status),
    [500, 500, 500]
  )
  for (const { text } of results) {
    assert.include(text, 'Un problème est survenu')
    assert.notInclude(text, 'INTERNAL_TEST_DETAIL')
  }
  const health = await fetch(`${baseUrl}/health/live`)
  assert.equal(health.status, 200)
})
