/// <reference lib="dom" />
import { mkdir } from 'node:fs/promises'
import AxeBuilder from '@axe-core/playwright'
import { test } from '@japa/runner'
import type { Assert } from '@japa/assert'
import type { Page } from 'playwright'

const baseUrl = `http://${process.env.HOST}:${process.env.PORT}`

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
  { width: 390, height: 844 },
  { width: 1280, height: 900 },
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
      await page.getByRole('heading', { name: 'Gifts' }).waitFor()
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
      await page.getByRole('heading', { name: 'Gifts' }).waitFor()
      assert.equal(new URL(page.url()).pathname, '/')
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
      await page.goto(baseUrl)
      await page.getByRole('heading', { name: 'Gifts' }).waitFor()
      await page.evaluate(async (fixture) => {
        const { mountShell } = await import(fixture)
        mountShell(['Accueil', 'Mes listes', 'Mes cadeaux', 'Moi'])
        await document.fonts.ready
      }, '/tests/browser/fixtures/mount_shell.js')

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
        viewport.width === 390 ? 'row' : 'column'
      )
      assert.isAtMost(
        await nav.evaluate((element) =>
          Number.parseFloat(getComputedStyle(element).transitionDuration)
        ),
        0.00001
      )
      await page.addStyleTag({ content: 'html { font-size: 200% }' })
      await page.waitForFunction(
        () => getComputedStyle(document.documentElement).fontSize === '32px'
      )
      assert.isTrue(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      if (viewport.width === 390) {
        assert.equal(await nav.evaluate((element) => getComputedStyle(element).position), 'static')
        const zoomedBox = await nav.boundingBox()
        assert.isAbove(zoomedBox?.height ?? 0, initialBox?.height ?? 0)
        const rows = await nav
          .getByRole('link')
          .evaluateAll((links) => links.map((link) => Math.round(link.getBoundingClientRect().top)))
        assert.equal(new Set(rows).size, 2)
      }
      await page.keyboard.press('Tab')
      await page.keyboard.press('Enter')
      assert.isTrue(await page.locator('main').evaluate((main) => main === document.activeElement))
    })
  })
}
