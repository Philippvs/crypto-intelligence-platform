import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

import { EMULATOR_PORTS, PROJECT_ID } from '../scripts/emulator-ports.mjs'
import { signInAsDemo, signInAsOther } from './helpers'

/** Demo coins, written through the real domain. Returns the ids by symbol. */
function seed(...args: string[]): Record<string, string> {
  const script = join(process.cwd(), 'scripts/seed-moonshot.mjs')
  const output = execFileSync(process.execPath, [script, ...args], { encoding: 'utf8' })
  return JSON.parse(output) as Record<string, string>
}

const row = (page: Page, name: string) =>
  page.getByRole('list', { name: 'Coins' }).getByRole('listitem', { name })

const coinNames = (page: Page) =>
  page
    .getByRole('list', { name: 'Coins' })
    .getByRole('listitem')
    .getByRole('button', {
      name: /^(Harbor Yield|Quietmail|Gridlane|Copy Paws|Meridian Rail)$/,
    })

async function callFunction(
  request: APIRequestContext,
  email: string | null,
  name: string,
  data: object,
): Promise<number> {
  const headers: Record<string, string> = {}
  if (email !== null) {
    const login = await request.post(
      `http://127.0.0.1:${EMULATOR_PORTS.auth}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`,
      { data: { email, password: 'password123', returnSecureToken: true } },
    )
    headers.Authorization = `Bearer ${((await login.json()) as { idToken: string }).idToken}`
  }
  const response = await request.post(
    `http://127.0.0.1:${EMULATOR_PORTS.functions}/${PROJECT_ID}/europe-west8/${name}`,
    { data: { data }, headers },
  )
  return response.status()
}

test.describe('moonshot lab @smoke', () => {
  let ids: Record<string, string>
  test.beforeEach(() => {
    ids = seed()
  })

  test('the list sorts, filters and remembers both in the address', async ({ page }) => {
    await signInAsDemo(page)
    await page.getByRole('banner').getByRole('button', { name: 'Moonshot Lab' }).click()
    await expect(coinNames(page)).toHaveText(['Harbor Yield'])
    await expect(page.getByText('Quietmail is new.')).toBeVisible()
    await page.getByText('Checked and rejected (2)').click()
    await expect(page.getByText('Fees fell by 94 % in three months.')).toBeVisible()
    await page.getByText('Left for the next search (1)').click()
    await expect(page.getByText(/Lanternfish on Base/)).toBeVisible()

    await page.getByRole('tab', { name: 'Watchlist (2)' }).click()
    await expect(coinNames(page)).toHaveText(['Quietmail', 'Gridlane'])
    await expect(page).toHaveURL(/list=watchlist/)

    await page.getByRole('tab', { name: 'All (3)' }).click()
    await page.getByLabel('Sort by').click()
    await page.getByRole('option', { name: 'Newest' }).click()
    await expect(coinNames(page)).toHaveText(['Quietmail', 'Harbor Yield', 'Gridlane'])
    await expect(page).toHaveURL(/sort=newest/)

    await page.getByRole('tab', { name: 'Hidden (1)' }).click()
    await expect(coinNames(page)).toHaveText(['Copy Paws'])
    await row(page, 'Copy Paws').getByRole('button', { name: 'Copy Paws', exact: true }).click()
    await page.getByRole('button', { name: '← All coins' }).click()
    await expect(page).toHaveURL(/list=hidden/)
  })

  test('small caps and mid caps are separate lists', async ({ page }) => {
    await signInAsDemo(page)
    await page.goto('/moonshot')
    await expect(page.getByRole('button', { name: 'Small caps' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(row(page, 'Meridian Rail')).toHaveCount(0)
    await page.getByRole('button', { name: 'Mid caps' }).click()
    await expect(page).toHaveURL(/segment=MID_CAP/)
    await expect(coinNames(page)).toHaveText(['Meridian Rail'])
    await expect(page.getByText('Meridian Rail is new.')).toBeVisible()
    await expect(page.getByText('Quietmail is new.')).toHaveCount(0)
    await expect(page.getByText('1 coin, nothing unusual')).toBeVisible()

    await expect(page.getByRole('tab', { name: 'Validated (1)' })).toBeVisible()
    await row(page, 'Meridian Rail')
      .getByRole('button', { name: 'Meridian Rail', exact: true })
      .click()
    await expect(page.getByText('At least $500,000 liquidity')).toBeVisible()
    await page.getByRole('button', { name: '← All coins' }).click()
    await expect(page).toHaveURL(/segment=MID_CAP/)
  })

  test('favorites and hidden coins', async ({ page }) => {
    await signInAsDemo(page)
    await page.goto('/moonshot?list=all')
    await row(page, 'Quietmail').getByRole('button', { name: 'Favorite Quietmail' }).click()
    await expect(page.getByRole('tab', { name: 'Favorites (2)' })).toBeVisible()
    await row(page, 'Gridlane').getByRole('button', { name: 'Hide Gridlane' }).click()
    await expect(row(page, 'Gridlane')).toHaveCount(0)
    await page.getByRole('tab', { name: 'Hidden (2)' }).click()
    await row(page, 'Gridlane').getByRole('button', { name: 'Show Gridlane again' }).click()
    await expect(page.getByRole('tab', { name: 'Hidden (1)' })).toBeVisible()
  })

  test('writing a note keeps the older versions', async ({ page }) => {
    await signInAsDemo(page)
    await page.goto(`/moonshot/coins/${ids.QUIET}`)
    const note = page.getByRole('region', { name: 'Note' })
    await note.getByRole('button', { name: 'Write note' }).click()
    await note.getByLabel('Your note').fill('Ask about unlocks')
    await note.getByRole('button', { name: 'Save note' }).click()
    await expect(note.getByText('Ask about unlocks')).toBeVisible()
    await expect(note.getByLabel('Your note')).toHaveCount(0)

    await note.getByRole('button', { name: 'Edit note' }).click()
    await note.getByLabel('Your note').fill('Unlocks end in March')
    await note.getByRole('button', { name: 'Save note' }).click()
    await note.getByText('Older versions (1)').click()
    await note.getByRole('button', { name: 'Use this version' }).click()
    await expect(note.getByLabel('Your note')).toHaveValue('Ask about unlocks')
  })

  test('a note that ChatGPT changed meanwhile is not overwritten', async ({ page, request }) => {
    await signInAsDemo(page)
    await page.goto(`/moonshot/coins/${ids.QUIET}`)
    const note = page.getByRole('region', { name: 'Note' })
    await note.getByRole('button', { name: 'Write note' }).click()
    await note.getByLabel('Your note').fill('My text')
    const other = { coinId: ids.QUIET, text: 'Other text', baseVersion: 0 }
    expect(await callFunction(request, 'demo@example.com', 'saveMoonshotNote', other)).toBe(200)

    await note.getByRole('button', { name: 'Save note' }).click()
    await expect(note.getByText('The note changed while you were writing.')).toBeVisible()
    await expect(note.getByText('Other text')).toBeVisible()
    await expect(note.getByLabel('Your note')).toHaveValue('My text')
    await note.getByRole('button', { name: 'Keep my text' }).click()
    await note.getByRole('button', { name: 'Save note' }).click()
    await expect(note.getByLabel('Your note')).toHaveCount(0)
    await expect(note.getByText('My text')).toBeVisible()
    await expect(note.getByText('Older versions (1)')).toBeVisible()
  })

  test('the data check leads to the coin', async ({ page }) => {
    await signInAsDemo(page)
    await page.goto('/moonshot')
    await page.getByText('Data check: 1 point to look at').click()
    const details = page.getByRole('group').filter({ hasText: '25,000 USD fees' })
    await details.getByRole('button', { name: 'Quietmail' }).click()
    await expect(page).toHaveURL(new RegExp(`/moonshot/coins/${ids.QUIET}$`))
  })

  test('the success check compares the groups', async ({ page }) => {
    await signInAsDemo(page)
    await page.goto('/moonshot')
    await page.getByText('Success check: how 61 decisions turned out').click()
    await expect(page.getByText(/typically -21.5%, against Bitcoin -26%/)).toBeVisible()
    await page.goto('/moonshot?segment=MID_CAP')
    await expect(page.getByText(/Success check: 3 decisions followed/)).toBeVisible()
  })

  test('the quick check says what is good and what is not', async ({ page }) => {
    await signInAsDemo(page)
    await page.goto(`/moonshot/coins/${ids.GRID}`)
    const check = page.getByRole('region', { name: 'Quick check' })
    await expect(
      check.getByRole('listitem').filter({ hasText: 'No critical security finding' }),
    ).toContainText('Not met')
    await page.goto(`/moonshot/coins/${ids.HRBR}`)
    await expect(check.getByText('12 of 12 requirements met')).toBeVisible()
    await expect(check.getByRole('list', { name: 'Speaks for it' })).toBeVisible()
  })

  test('a security problem is easy to see', async ({ page }) => {
    await signInAsDemo(page)
    await page.goto('/moonshot?list=all')
    await expect(row(page, 'Gridlane').getByText('Critical security finding')).toBeVisible()
    await page.goto(`/moonshot/coins/${ids.GRID}`)
    await expect(page.getByRole('region', { name: 'Security' }).getByRole('alert')).toContainText(
      'A hidden owner can control the contract.',
    )
  })

  test('only an admin can change something', async ({ page, request }) => {
    const mark = { coinId: ids.QUIET, mark: 'HIDDEN' }
    expect(await callFunction(request, null, 'markMoonshotCoin', mark)).toBe(401)
    for (const [name, data] of [
      ['markMoonshotCoin', mark],
      ['saveMoonshotNote', { coinId: ids.QUIET, text: 'x', baseVersion: 0 }],
      ['refreshMoonshotCoin', { coinId: ids.QUIET }],
    ] as const) {
      expect(await callFunction(request, 'other@example.com', name, data), name).toBe(403)
    }
    await signInAsOther(page)
    await page.goto('/moonshot?list=all')
    await expect(row(page, 'Quietmail')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Hide Quietmail' })).toHaveCount(0)
  })

  test('an empty lab and an unknown coin explain themselves', async ({ page }) => {
    seed('--empty')
    await signInAsDemo(page)
    await page.goto('/moonshot')
    await expect(page.getByText('Grok has not searched yet.')).toBeVisible()
    await expect(page.getByText('No coins yet.')).toBeVisible()
    await page.goto('/moonshot/coins/coin_missing')
    await expect(page.getByText('This coin does not exist.')).toBeVisible()
  })

  test('both pages fit desktop, tablet and phone without errors', async ({ page }) => {
    const errors: string[] = []
    await page.emulateMedia({ reducedMotion: 'reduce' })
    page.on('pageerror', (error) => errors.push(error.message))
    await signInAsDemo(page)
    for (const width of [1280, 900, 360]) {
      await page.setViewportSize({ width, height: 844 })
      for (const [name, path] of [
        ['list', '/moonshot'],
        ['coin', `/moonshot/coins/${ids.HRBR}`],
        ['risk', `/moonshot/coins/${ids.GRID}`],
      ] as const) {
        await page.goto(path)
        await expect(
          page.getByText(/^(HRBR on Ethereum|GRID on Robinhood Chain)/).first(),
        ).toBeVisible()
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        )
        expect(overflow, `${path} at ${width}px`).toBeLessThanOrEqual(0)
        await test.info().attach(`${name}-${width}`, {
          body: await page.screenshot({ fullPage: true }),
          contentType: 'image/png',
        })
      }
    }
    expect(errors).toEqual([])
  })
})
