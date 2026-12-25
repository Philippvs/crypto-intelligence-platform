import { expect, test } from '@playwright/test'

import { EMULATOR_PORTS, PROJECT_ID } from '../scripts/emulator-ports.mjs'
import { toFields } from './firestoreFields'
import { signInAsDemo } from './helpers'
import { paperBracket, userDocumentsUrl } from './paperFixture'

const OWNER = { Authorization: 'Bearer owner' }
const SETUPS_URL = `http://127.0.0.1:${EMULATOR_PORTS.firestore}/v1/projects/${PROJECT_ID}/databases/(default)/documents/tradeSetups`
const CREATED = '2026-12-01T00:00:00.000Z'

const SETUPS = [
  { id: 'e2e-long', asset: 'LONGCOIN', direction: 'long', stop: 90, targets: [130] },
  { id: 'e2e-short', asset: 'SHORTCOIN', direction: 'short', stop: 120, targets: [80] },
  { id: 'e2e-own', asset: 'HELDCOIN', direction: 'long', stop: 90, targets: [130] },
  { id: 'e2e-similar', asset: 'HELDCOIN', direction: 'long', stop: 95, targets: [140] },
].map((setup) => ({
  ...setup,
  entryLow: 100,
  entryHigh: 110,
  confidence: 'low',
  completeness: 'complete',
  status: 'ACTIVE',
  sourceChannel: 'e2e',
  sourceMessageIds: ['1'],
  sourceMessageAt: CREATED,
  analyzedAt: CREATED,
  createdAt: CREATED,
  updatedAt: CREATED,
  revision: 1,
}))

const TRADE = paperBracket({
  id: 'e2e-setups-trade',
  setupId: 'e2e-own',
  asset: 'HELDCOIN',
  symbol: 'HELDCOIN/USDT',
  entryLow: '100',
  entryHigh: '110',
})

test.describe('setups page', () => {
  test.beforeEach(async ({ page, request }) => {
    for (const setup of SETUPS) {
      const response = await request.patch(`${SETUPS_URL}/${setup.id}`, {
        headers: OWNER,
        data: { fields: toFields(setup) },
      })
      expect(response.ok()).toBe(true)
    }
    const trade = await request.patch(`${await userDocumentsUrl(request)}/${TRADE.path}`, {
      headers: OWNER,
      data: { fields: toFields(TRADE.data) },
    })
    expect(trade.ok()).toBe(true)
    await page.route('**/getSpotPrice', async (route) => {
      const { data } = route.request().postDataJSON() as { data: { asset: string } }
      const spot = {
        asset: data.asset,
        quote: 'USDT',
        symbol: `${data.asset}USDT`,
        price: 105,
        source: 'e2e',
        fetchedAt: CREATED,
      }
      await route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        json: { result: { spot, snapshotId: null } },
      })
    })
    await signInAsDemo(page)
  })

  test.afterEach(async ({ request }) => {
    await request.delete(`${await userDocumentsUrl(request)}/${TRADE.path}`, { headers: OWNER })
    for (const setup of SETUPS) {
      await request.delete(`${SETUPS_URL}/${setup.id}`, { headers: OWNER })
    }
  })

  test('lists longs by default; the direction switch stays in the URL', async ({ page }) => {
    const direction = page.getByRole('group', { name: 'Direction' })
    const longCoin = page.getByText('LONGCOIN', { exact: true })
    const shortCoin = page.getByText('SHORTCOIN', { exact: true })

    await page.goto('/setups')
    await expect(longCoin).toBeVisible()
    await expect(shortCoin).toHaveCount(0)
    await expect(direction.getByRole('button', { name: 'Long' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await direction.getByRole('button', { name: 'All' }).click()
    await expect(shortCoin).toBeVisible()
    await expect(longCoin).toBeVisible()
    await expect(page).toHaveURL(/side=all/)

    await direction.getByRole('button', { name: 'Short' }).click()
    await expect(longCoin).toHaveCount(0)
    await page.reload()
    await expect(shortCoin).toBeVisible()
    await expect(longCoin).toHaveCount(0)

    await direction.getByRole('button', { name: 'Long' }).click()
    await expect(longCoin).toBeVisible()
    await expect(shortCoin).toHaveCount(0)
    await expect(page).not.toHaveURL(/side=/)

    // Links from before long became the default.
    await page.goto('/setups?side=long&traded=hide')
    await expect(longCoin).toBeVisible()
    await expect(shortCoin).toHaveCount(0)
  })

  test('setups with an open or similar trade are hidden until asked for', async ({ page }) => {
    const heldCoin = page.getByText('HELDCOIN', { exact: true })
    await page.goto('/setups')
    await expect(page.getByText('LONGCOIN', { exact: true })).toBeVisible()
    await expect(heldCoin).toHaveCount(0)

    await page
      .getByRole('button', { name: 'Show setups with an open or similar trade (2)' })
      .click()
    await expect(heldCoin).toBeVisible()
    await expect(page.getByText('in position', { exact: true })).toBeVisible()
    await expect(page.getByText('similar trade open')).toBeVisible()
    await expect(page).toHaveURL(/traded=show/)

    await page.getByRole('button', { name: /^Hide setups with an open or similar trade/ }).click()
    await expect(heldCoin).toHaveCount(0)
    await expect(page).not.toHaveURL(/traded=/)
  })
})
