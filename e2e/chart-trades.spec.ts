import { expect, test, type Page } from '@playwright/test'

import { toFields, type Json } from './firestoreFields'
import { signInAsDemo } from './helpers'
import { ASSET, mockMarket, removeMarket } from './marketFixture'
import { paperBracket, userDocumentsUrl } from './paperFixture'

const OWNER = { Authorization: 'Bearer owner' }
const SYMBOL = `${ASSET}/USDT`
const CREATED = '2026-11-01T00:00:00.000Z'

const order = (
  id: string,
  side: 'BUY' | 'SELL',
  price: string,
  extra: { [key: string]: Json } = {},
) => ({
  path: `paperOrders/${id}`,
  data: {
    id,
    symbol: SYMBOL,
    side,
    type: 'LIMIT',
    limitPrice: price,
    quantity: '1',
    status: 'OPEN',
    createdAt: CREATED,
    ...extra,
  },
})

const inTrade = { bracketId: 'e2e-trade' }
const DOCUMENTS = [
  paperBracket({
    id: 'e2e-trade',
    setupId: 'e2e-setup',
    asset: ASSET,
    symbol: SYMBOL,
    entryLow: '70000',
    entryHigh: '72000',
  }),
  order('e2e-filled', 'BUY', '72000', { ...inTrade, role: 'ENTRY', status: 'FILLED' }),
  order('e2e-buy', 'BUY', '71500', { ...inTrade, role: 'ENTRY' }),
  order('e2e-tp', 'SELL', '150000', { ...inTrade, role: 'TAKE_PROFIT' }),
  order('e2e-stop', 'SELL', '40000', {
    ...inTrade,
    role: 'STOP',
    type: 'STOP_MARKET',
    triggerPrice: '40000',
  }),
  order('e2e-manual', 'BUY', '65000'),
]

const lines = (page: Page) => page.getByTestId('trade-line')

/** Every line and its label must lie inside the drawn chart. */
async function expectLinesInsideChart(page: Page): Promise<void> {
  const surface = (await page.getByTestId('chart-surface').boundingBox())!
  const svg = (await page.getByRole('img', { name: /candlestick chart/ }).boundingBox())!
  for (const line of await lines(page).all()) {
    const box = (await line.boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(surface.y - 1)
    expect(box.y + box.height).toBeLessThanOrEqual(surface.y + surface.height + 1)
    expect(box.x + box.width).toBeLessThanOrEqual(svg.x + svg.width)
  }
}

test.describe('open trades in the chart', () => {
  test.beforeEach(async ({ page, request }) => {
    const base = await userDocumentsUrl(request)
    for (const document of DOCUMENTS) {
      const response = await request.patch(`${base}/${document.path}`, {
        headers: OWNER,
        data: { fields: toFields(document.data) },
      })
      expect(response.ok()).toBe(true)
    }
    await mockMarket(page, request)
    await signInAsDemo(page)
    await page.goto(`/?asset=${ASSET}`)
  })

  test.afterEach(async ({ request }) => {
    const base = await userDocumentsUrl(request)
    for (const document of DOCUMENTS) {
      await request.delete(`${base}/${document.path}`, { headers: OWNER })
    }
    await removeMarket(request)
  })

  test('toggles draw every level inside the chart, also while zoomed and after a reload', async ({
    page,
  }) => {
    const trade = page.getByRole('button', { name: 'Trade 1 · in position · 1 buy open' })
    const manual = page.getByRole('button', { name: 'Manual orders' })
    await expect(trade).toHaveAttribute('aria-pressed', 'false')
    await expect(lines(page)).toHaveCount(0)

    await trade.click()
    await expect(trade).toHaveAttribute('aria-pressed', 'true')
    await expect(lines(page)).toHaveText([
      'TP 150,000',
      'Entry 72,000',
      'Buy 71,500',
      'Stop 40,000',
    ])
    await expectLinesInsideChart(page)

    await manual.click()
    await expect(lines(page)).toHaveCount(5)
    await expect(lines(page).last()).toHaveText('M Buy 65,000')

    const surface = page.getByTestId('chart-surface')
    await surface.scrollIntoViewIfNeeded()
    const box = (await surface.boundingBox())!
    await page.mouse.move(box.x + box.width * 0.4, box.y + 100)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.6, box.y + 100, { steps: 5 })
    await page.mouse.up()
    await expect(page.getByRole('button', { name: 'Reset zoom' })).toBeVisible()
    await expect(lines(page)).toHaveCount(5)
    await expectLinesInsideChart(page)

    await page.reload()
    await expect(lines(page)).toHaveCount(5)
    await trade.click()
    await expect(lines(page)).toHaveText(['Buy 65,000'])
    await manual.click()
    await expect(lines(page)).toHaveCount(0)
    expect(page.url()).not.toContain('trades=')
  })

  test('choosing a coin clears the lines; unknown trades are ignored', async ({ page }) => {
    await page.goto(`/?asset=${ASSET}&trades=${encodeURIComponent('["closed-trade"]')}`)
    await expect(page.getByRole('button', { name: 'Manual orders' })).toBeVisible()
    await expect(lines(page)).toHaveCount(0)
    await page.getByRole('button', { name: 'Manual orders' }).click()
    await expect(page).toHaveURL(/trades=/)
    expect(page.url()).not.toContain('closed-trade')
    await page.getByRole('tab', { name: ASSET }).click()
    await expect(page).not.toHaveURL(/trades=/)
  })
})
