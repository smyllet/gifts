/// <reference lib="dom" />
import { randomUUIDv7 } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import AxeBuilder from '@axe-core/playwright'
import type { Assert } from '@japa/assert'
import type { BrowserContext, Locator, Page } from 'playwright'
import { production } from '../bootstrap.js'
import { enroll } from './enroll.js'

export const phone = { ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 } }

/** The service worker asks again for the files it had kept. */
export const forgetAssets = (page: Page) =>
  page.evaluate(async () => {
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const request of await cache.keys())
        if (request.url.includes('/assets/')) await cache.delete(request)
    }
  })

/** Signs in and collects what the console reports, except the refusals a test expects. */
export async function member(assert: Assert, context: BrowserContext, name: string) {
  using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  // These independent scenarios share the production fixture's IP and rate limit counters.
  fixture.exec('DELETE FROM rate_limits')
  const page = await enroll(assert, context, name)
  page.setDefaultTimeout(8000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (entry) => {
    if (entry.type() === 'error' && !entry.text().includes('status of 409'))
      errors.push(entry.text())
  })
  return { page, errors }
}

/** A List of `owner` shared with the Group `names`, holding « Lanterne », « Écharpe » in two versions, then `more` Wishes. */
export function shareList(key: string, owner: string, names: string[], more = 0) {
  using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  const id = (rank: number) => `019b3f42-8500-7010-8000-${key}0000000${rank.toString(16)}`
  fixture.prepare('INSERT INTO groups (id, name, name_key) VALUES (?, ?, ?)').run(id(1), key, key)
  const join = fixture.prepare(
    'INSERT INTO group_people (group_id, person_id) SELECT ?, id FROM people WHERE name = ?'
  )
  for (const name of [owner, ...names]) join.run(id(1), name)
  fixture
    .prepare(
      "INSERT INTO lists (id, person_id, name) SELECT ?, id, 'Solstice' FROM people WHERE name = ?"
    )
    .run(id(2), owner)
  fixture.prepare('INSERT INTO list_groups (list_id, group_id) VALUES (?, ?)').run(id(2), id(1))
  const wish = fixture.prepare(
    'INSERT INTO wishes (id, list_id, title, position) VALUES (?, ?, ?, ?)'
  )
  wish.run(id(3), id(2), 'Lanterne', 0)
  wish.run(id(4), id(2), 'Écharpe', 1)
  for (let rank = 1; rank <= more; rank++) wish.run(id(6 + rank), id(2), `Bougie ${rank}`, 1 + rank)
  const variant = fixture.prepare(
    'INSERT INTO wish_variants (id, wish_id, name, is_preferred, position) VALUES (?, ?, ?, ?, ?)'
  )
  variant.run(id(5), id(4), 'Rouge', 0, 0)
  variant.run(id(6), id(4), 'Bleue', 1, 1)
  return {
    list: `${production.httpsUrl}/lists/${id(2)}`,
    lantern: `${production.httpsUrl}/wishes/${id(3)}`,
    scarf: `${production.httpsUrl}/wishes/${id(4)}`,
  }
}

/** A Person without Account in the Group of the List `key`, managed by `manager`. */
export function adopt(key: string, manager: string, name: string) {
  using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  const id = randomUUIDv7()
  fixture.prepare('INSERT INTO people (id, name) VALUES (?, ?)').run(id, name)
  fixture
    .prepare(
      'INSERT INTO group_people (group_id, person_id) SELECT id, ? FROM groups WHERE name = ?'
    )
    .run(id, key)
  fixture
    .prepare(
      'INSERT INTO managers (id, manager_person_id, managed_person_id) SELECT ?, id, ? FROM people WHERE name = ?'
    )
    .run(randomUUIDv7(), id, manager)
}

export function leaveGroup(key: string, name: string) {
  using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  fixture
    .prepare(
      'DELETE FROM group_people WHERE group_id = (SELECT id FROM groups WHERE name = ?) AND person_id = (SELECT id FROM people WHERE name = ?)'
    )
    .run(key, name)
}

export function dismissAdmin(name: string) {
  using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  fixture
    .prepare(
      'UPDATE accounts SET is_admin = 0 WHERE person_id = (SELECT id FROM people WHERE name = ?)'
    )
    .run(name)
}

export const card = (page: Page, title: string) =>
  page.locator('.wish-card').filter({ has: page.getByRole('heading', { name: title }) })
export const focused = (target: Locator) =>
  target.and(target.page().locator(':focus-visible')).waitFor()

export async function tabTo(target: Locator, key: 'Tab' | 'Shift+Tab' = 'Tab') {
  for (let tab = 0; tab < 30; tab++) {
    await target.page().keyboard.press(key)
    if (await target.evaluate((element) => element.matches(':focus-visible'))) break
  }
  await focused(target)
}

/** Goes back through the whole history of the tab, one page at a time; returns their number. */
export async function walkBack(page: Page, look: () => Promise<unknown> = async () => {}) {
  const last = await page.evaluate(() => navigation.currentEntry!.index)
  for (let index = last - 1; index >= 0; index--) {
    await page.evaluate(() => history.back())
    // A page can give itself up on the way for another address, at the same place.
    await page.waitForFunction(
      (expected) => navigation.currentEntry?.index === expected && !document.documentElement.hidden,
      index
    )
    await page.waitForLoadState('networkidle')
    await look()
  }
  return last
}

export async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  return violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')
}

/** What a page shows and holds, without the values drawn for each answer. */
export async function everythingIn(page: Page, url: string) {
  const answer = await page.goto(url)
  const source = await answer!.text()
  const html = source
    .replaceAll(/nonce="[^"]*"/g, 'nonce="nonce"')
    .replaceAll(/"csrfToken":"[^"]*"/g, '')
  await page.getByRole('main').waitFor()
  return { status: answer!.status(), html, text: await page.locator('body').innerText() }
}

export const endSession = (ending: string, name: string) => {
  using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
  const sessions =
    'WHERE user_id IN (SELECT accounts.id FROM accounts JOIN people ON people.id = accounts.person_id WHERE people.name = ?)'
  fixture
    .prepare(
      ending === 'expired'
        ? `UPDATE sessions SET expires_at = 0 ${sessions}`
        : `DELETE FROM sessions ${sessions}`
    )
    .run(name)
}

export async function signOut(page: Page) {
  await page.goto(`${production.httpsUrl}/me`)
  await page.getByRole('button', { name: 'Se déconnecter' }).click()
  await page.getByRole('button', { name: 'Se connecter' }).waitFor()
}

export async function signIn(page: Page, name: string) {
  await page.goto(`${production.httpsUrl}/login`)
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await page.getByRole('heading', { name: `Bonjour ${name}` }).waitFor()
}

/** Reports a Reservation on screen at any time after the tab moves in its history or comes back. */
export function watchForSecret(now?: boolean) {
  const watch = () => {
    const timer = setInterval(() => {
      const shown = [...document.querySelectorAll('#main-content *')].some(
        (element) => element.textContent?.includes('Tu l’offres') && element.checkVisibility()
      )
      if (!shown) return
      clearInterval(timer)
      ;(window as unknown as { sighted: (path: string) => void }).sighted(location.pathname)
    }, 5)
  }
  const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
  if (now ?? navigation.type !== 'navigate') watch()
  addEventListener('popstate', watch, true)
  addEventListener('pageshow', (event) => event.persisted && watch(), true)
  addEventListener('visibilitychange', watch, true)
}

/** Prepares « Lanterne » reserved by the first Account, on a browser its owner also uses. */
export async function sharedBrowser(assert: Assert, context: BrowserContext, key: string) {
  const ownerName = `Mirabelle-${key}`
  const giverName = `Corentin-${key}`
  const owner = await member(assert, context, ownerName)
  await signOut(owner.page)
  const giver = await member(assert, context, giverName)
  const urls = shareList(key, ownerName, [giverName])
  await giver.page.goto(urls.list)
  await giver.page.getByRole('button', { name: 'Je l’offre : Lanterne' }).click()
  await card(giver.page, 'Lanterne').getByText('Tu l’offres · Réservé').waitFor()
  return { owner: owner.page, ownerName, giver: giver.page, ...urls }
}

/**
 * Changes the Account behind `tab`, whose page shows a Reservation, then has it looked at again.
 * `elsewhere` surrounds what the other tabs do: the service worker makes the requests of them all.
 */
export async function expectNoLeftover(
  assert: Assert,
  tab: Page,
  { giver, owner, ownerName }: Awaited<ReturnType<typeof sharedBrowser>>,
  release = () => {},
  elsewhere = (act: () => Promise<void>) => act()
) {
  const lookAgain = () =>
    tab.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'))
      dispatchEvent(new Event('focus'))
    })
  // The same Account keeps its page, without any reload.
  await tab.evaluate(() => (document.title = 'kept'))
  await lookAgain()
  await tab.getByText('Tu l’offres · Réservé').waitFor()
  assert.equal(await tab.title(), 'kept')

  const sightings: string[] = []
  await tab.exposeFunction('sighted', (path: string) => sightings.push(path))
  await tab.evaluate(watchForSecret, false)
  await tab.addInitScript(watchForSecret)
  await elsewhere(async () => {
    await signOut(giver)
    await signIn(owner, ownerName)
  })
  await tab.context().route('**/*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300))
    await route.fallback()
  })
  const arrived = tab.getByRole('heading', { level: 1, name: /Solstice|Lanterne/ })
  const settled = async () => {
    await tab.waitForLoadState('networkidle')
    assert.deepEqual(sightings.slice(0, 1), [])
    await arrived.waitFor()
    assert.notInclude(await tab.content(), 'Tu l’offres')
  }
  const reloaded = tab.waitForEvent('load', { timeout: 5000 }).catch(() => null)
  await lookAgain()
  release()
  await reloaded
  await settled()
  await tab.goBack()
  await settled()
}
