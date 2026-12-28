/// <reference lib="dom" />
import { randomUUIDv7 } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { test } from '@japa/runner'
import type { BrowserContext, Page } from 'playwright'
import { production } from '../bootstrap.js'
import {
  adopt,
  card,
  forgetAssets,
  leaveGroup,
  member,
  phone,
  shareList,
  walkBack,
} from './gifts.js'

/** Reports the path of every page whose document ever holds a witness, hidden or not. */
async function watchForWitness(context: BrowserContext) {
  const sightings: string[] = []
  await context.exposeFunction('witnessed', (path: string) => sightings.push(path))
  await context.addInitScript(() => {
    const { witnessed } = window as unknown as { witnessed: (path: string) => void }
    const look = () => {
      if (new XMLSerializer().serializeToString(document).includes('CANARY-'))
        witnessed(location.pathname)
    }
    new MutationObserver(look).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    })
    addEventListener('load', look)
  })
  return sightings
}

/** Reads the whole List, then one Wish, and goes back. */
async function browse(page: Page, list: string, from = '/') {
  await page.goto(production.httpsUrl + from)
  await page
    .locator(`#main-content a[href="${new URL(list).pathname}"]`)
    .first()
    .click()
  await page.getByRole('link', { name: 'Lanterne', exact: true }).click()
  await page.waitForURL(/\/wishes\//)
  await page.locator('.detail').waitFor()
  await page.goBack()
  await page.getByRole('heading', { level: 1, name: 'Solstice' }).waitFor()
}

test('SEC-8 nothing D receives or reads on a whole journey holds a witness')
  .with([
    {
      part: 'reading',
      key: 'c001',
      owner: 'Léandrine',
      friend: 'Sylvorée',
      giving: 'CANARY-GIVER',
    },
    {
      part: 'changing',
      key: 'c002',
      owner: 'Mélisandre',
      friend: 'Orvalie',
      giving: 'CANARY-GIVER-2',
    },
    {
      part: 'withdrawing',
      key: 'c003',
      owner: 'Ysoline',
      friend: 'Brunoé',
      giving: 'CANARY-GIVER-3',
    },
  ])
  .run(async ({ assert, browserContext }, { part, key, owner, friend, giving }) => {
    const ward = giving.replace('GIVER', 'WARD')
    await using giverContext = await browserContext.browser()!.newContext(phone)
    await using memberContext = await browserContext.browser()!.newContext(phone)
    const giver = await member(assert, giverContext, giving)
    const other = await member(assert, memberContext, friend)
    const { page, errors } = await member(assert, browserContext, owner)
    const { list, lantern } = shareList(key, owner, [giving, friend], 2)
    adopt(key, giving, ward)
    await page.goto(list)

    // Two gifts are made while D's page is open: one by the giver, one on behalf of someone else.
    const panel = giver.page.getByRole('dialog')
    await giver.page.goto(list)
    await giver.page.getByRole('button', { name: 'Je l’offre : Lanterne' }).click()
    await panel.getByRole('radio', { name: 'Moi' }).check()
    await panel.getByRole('button', { name: 'Je l’offre', exact: true }).click()
    await giver.page.getByRole('button', { name: 'Je l’ai acheté : Lanterne' }).click()
    await card(giver.page, 'Lanterne').getByText('Tu l’offres · Acheté').waitFor()
    await giver.page.getByRole('button', { name: 'Je l’offre : Écharpe' }).click()
    await panel.getByRole('radio', { name: /Bleue/ }).check()
    await panel.getByRole('radio', { name: ward }).check()
    await panel.getByRole('button', { name: `${ward} l’offre` }).click()
    await card(giver.page, 'Écharpe').getByText(`Réservé par ${ward}`).waitFor()
    // Then two Surprises: one still free, the other given at once in the name of someone else.
    await giver.page.getByRole('button', { name: 'Proposer une surprise' }).click()
    await panel.getByLabel('Titre').fill('CANARY-FREE')
    await panel.getByLabel('Note').fill('CANARY-NOTE')
    await panel.getByRole('radio', { name: 'Moi' }).check()
    await panel.getByRole('button', { name: 'Proposer', exact: true }).click()
    await card(giver.page, 'CANARY-FREE').getByText('Proposée par toi').waitFor()
    await giver.page.getByRole('button', { name: 'Proposer une surprise' }).click()
    await panel.getByLabel('Titre').fill('CANARY-GIVEN')
    await panel.getByRole('radio', { name: ward }).check()
    await panel.getByRole('checkbox', { name: `${ward} l’offre` }).check()
    await panel.getByRole('button', { name: 'Proposer', exact: true }).click()
    await card(giver.page, 'CANARY-GIVEN').getByText(`Réservé par ${ward}`).waitFor()
    const link = giver.page.getByRole('link', { name: 'CANARY-GIVEN', exact: true })
    const surprise = new URL((await link.getAttribute('href'))!, production.httpsUrl).href
    await giverContext.close()
    // Without a common Group, D has no other reason to meet these names.
    leaveGroup(key, giving)
    leaveGroup(key, ward)
    const given: string[] = []
    {
      using fixture = new DatabaseSync(production.databasePath, { timeout: 5000 })
      fixture
        .prepare("UPDATE lists SET occasion_on = '2020-06-21' WHERE id = ?")
        .run(list.split('/').at(-1)!)
      const { changes } = fixture
        .prepare(
          "UPDATE reservations SET snapshot = json_set(snapshot, '$.title', 'CANARY-COPY') WHERE list_id = ?"
        )
        .run(list.split('/').at(-1)!)
      assert.equal(changes, 3)
      const rows = fixture
        .prepare('SELECT id FROM reservations WHERE list_id = ?')
        .all(list.split('/').at(-1)!)
      given.push(...rows.map(({ id }) => String(id)))
      // No action makes this one: put there by hand, it must stay as unseen as the gift it tells.
      fixture
        .prepare(
          `INSERT INTO notifications (id, account_id, type, reservation_id, recipient_person_id, list_id, data)
         SELECT ?, accounts.id, 'wish_changed', ?, people.id, ?, ?
         FROM accounts JOIN people ON people.id = accounts.person_id WHERE people.name = ?`
        )
        .run(
          randomUUIDv7(),
          given[0]!,
          list.split('/').at(-1)!,
          JSON.stringify({ author: 'CANARY-AUTHOR', title: 'CANARY-NOTICE' }),
          owner
        )
    }

    // Another member meets the witnesses on the same pages, in the answers and on screen.
    const met = await watchForWitness(memberContext)
    const theirs = production.recordAnswers()
    await browse(other.page, list)
    await other.page.getByText(`Acheté par ${giving}`).waitFor()
    await other.page.getByRole('link', { name: 'CANARY-GIVEN', exact: true }).click()
    await other.page.waitForURL(surprise)
    await other.page.getByText(`Proposée par ${ward}`).waitFor()
    await other.page.waitForLoadState('networkidle')
    for (const url of [list, lantern, surprise]) {
      const { pathname } = new URL(url)
      assert.isTrue(met.includes(pathname), pathname)
      assert.isTrue(
        theirs.some(
          (answer) => answer.startsWith(`GET ${pathname} `) && answer.includes('CANARY-')
        ),
        pathname
      )
    }
    await memberContext.close()

    const sightings = await watchForWitness(browserContext)
    // The files the worker had kept are asked again, so that each one is recorded.
    await forgetAssets(page)
    const answers = production.recordAnswers()
    const requested: string[] = []
    const texts: string[] = []
    page.on('request', (request) => {
      if (request.url().startsWith(production.httpsUrl))
        requested.push(`${request.method()} ${request.url().slice(production.httpsUrl.length)} `)
    })
    const read = async () => texts.push(await page.locator('body').innerText())
    const dialog = page.getByRole('dialog')
    const act = async (title: string, action: string) => {
      await page.getByRole('button', { name: `Actions pour ${title}` }).click()
      await read()
      await page.getByRole('menuitem', { name: action, exact: true }).click()
    }

    /** The journey, in parts that each have their own scene. */
    const journey: Record<string, () => Promise<void>> = {
      async reading() {
        await browse(page, list, '/my-lists')
        await read()
        await page.goto(`${list}?view=neutral`)
        await read()
        await page.goto(`${production.httpsUrl}/my-lists`)
        await read()
        for (const address of [surprise, `${surprise}?view=neutral`]) {
          assert.equal((await page.goto(address))!.status(), 404)
          await read()
        }
        // Their own sharing link leads back to the List, like any address they are given.
        await page.goto(list)
        await page.getByRole('button', { name: 'Actions de la liste' }).click()
        await page.getByRole('menuitem', { name: 'Lien de partage' }).click()
        await dialog.getByRole('button', { name: 'Créer le lien' }).click()
        const own = await dialog.locator('.linkbox').getAttribute('href')
        await read()
        for (const query of ['', '?view=neutral']) {
          await page.goto(own! + query)
          await page.waitForURL(list + query)
          await page.getByRole('link', { name: 'Lanterne', exact: true }).waitFor()
          await read()
        }
        const opened = answers.filter((answer) =>
          answer.startsWith(`GET ${new URL(own!).pathname}`)
        )
        assert.lengthOf(opened, 2)
      },
      async changing() {
        await page.goto(lantern)
        await read()
        await act('Lanterne', 'Modifier')
        await dialog.getByLabel('Titre').fill('Grande lanterne')
        await read()
        await dialog.getByRole('button', { name: 'Enregistrer' }).click()
        await page.getByRole('heading', { level: 1, name: 'Grande lanterne' }).waitFor()
        await read()
        // The same after the occasion: received, reminded, copied, put away, then open again.
        for (const [action, message] of [
          ['Noter comme reçu', 'Noté comme reçu.'],
          ['Pas encore reçu', 'Le souhait n’est plus noté comme reçu.'],
        ] as const) {
          await act('Grande lanterne', action)
          await page.getByText(message).waitFor()
          await read()
        }
        await page.locator('.page-back').click()
        await page.getByText('Solstice est passé.').waitFor()
        await read()
        const onList = async (action: string) => {
          await page.getByRole('button', { name: 'Actions de la liste' }).click()
          await read()
          await page.getByRole('menuitem', { name: action, exact: true }).click()
        }
        await page.getByRole('button', { name: 'Écarter le rappel' }).click()
        await page.getByText('Rappel écarté.').waitFor()
        await onList('Reprendre des souhaits')
        await page.getByRole('heading', { name: 'Reprendre dans une autre liste' }).waitFor()
        await read()
        await page.getByRole('button', { name: 'Reprendre', exact: true }).click()
        await page.getByRole('heading', { level: 1, name: 'Solstice (suite)' }).waitFor()
        await read()
        for (const [action, submit, message] of [
          ['Archiver', 'Archiver', 'Liste archivée.'],
          ['Rouvrir la liste', 'Rouvrir', 'Liste rouverte.'],
        ] as const) {
          await page.goto(list)
          await onList(action)
          await read()
          await dialog.getByRole('button', { name: submit, exact: true }).click()
          await page.getByText(message).waitFor()
          await read()
        }
      },
      async withdrawing() {
        await page.goto(lantern)
        await act('Lanterne', 'Retirer')
        await dialog.getByText('Si quelqu’un l’avait réservé, il sera prévenu.').waitFor()
        await read()
        await dialog.getByRole('button', { name: 'Retirer', exact: true }).click()
        await page.waitForURL(list)
        await page.getByRole('link', { name: 'Lanterne' }).waitFor({ state: 'detached' })
        await read()
        await act('Écharpe', 'Retirer')
        await dialog.getByRole('button', { name: 'Retirer', exact: true }).click()
        await page.getByRole('link', { name: 'Écharpe' }).waitFor({ state: 'detached' })
        await read()
        await page.goto(lantern)
        await read()
        // Every gift D was to receive is withdrawn or still there: none of it reaches their own gifts.
        await page.goto(list)
        await page.getByRole('link', { name: 'Mes cadeaux', exact: true }).click()
        await page.getByText('Tu n’as rien réservé pour l’instant.').waitFor()
        await read()
        await page.getByRole('link', { name: 'Passés', exact: true }).click()
        await page.getByText('Aucun cadeau passé.').waitFor()
        await read()
        for (const id of given) {
          assert.equal((await page.goto(`${production.httpsUrl}/gifts/${id}`))!.status(), 404)
          await read()
        }
        // Nor their notifications: neither the bell nor the center tells of the one put there by hand.
        await page.goto(`${production.httpsUrl}/gifts`)
        assert.equal(await page.locator('.topbar-bell').getAttribute('aria-label'), 'Notifications')
        await page.locator('.topbar-bell').click()
        await page.getByText('Rien de nouveau pour l’instant.').waitFor()
        assert.equal(await page.locator('.news-row, .news-count').count(), 0)
        await read()
      },
    }
    await page.goto(`${production.httpsUrl}/`)
    await read()
    await journey[part]!()
    await page.goto(`${production.httpsUrl}/me`)
    await read()
    await page.getByRole('button', { name: 'Se déconnecter' }).click()
    await page.getByRole('button', { name: 'Se connecter' }).waitFor()

    // The whole history of the tab, once signed out, leads to the sign-in page alone.
    const pages = await walkBack(page, async () => {
      await read()
      assert.notInclude(texts.at(-1), 'Solstice')
    })
    assert.isAbove(pages, 8)

    assert.isAbove(texts.length, 15)
    assert.notInclude(texts.join('\n'), 'CANARY-')
    assert.notMatch(texts.join('\n'), /surprise/i)
    assert.deepEqual(sightings, [])
    assert.deepEqual(
      answers.filter((answer) => answer.includes('CANARY-')),
      []
    )
    // Nothing the browser asked escaped the recording.
    const missed = requested.filter(
      (request) => !answers.some((entry) => entry.startsWith(request))
    )
    assert.deepEqual(missed, [])
    assert.deepEqual(
      errors.filter((error) => !error.includes('status of 404')),
      []
    )
  })
