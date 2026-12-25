import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

import { EMULATOR_PORTS, PROJECT_ID } from '../scripts/emulator-ports.mjs'
import { demoAccount, signInAsDemo } from './helpers'
import { ASSET, mockMarket, removeMarket } from './marketFixture'

const OWNER = { Authorization: 'Bearer owner' }
const SYMBOL = `${ASSET}/USDT`
const CREATED = '2026-11-01T00:00:00.000Z'

type Json = string | number | null | Json[] | { [key: string]: Json }

function toValue(value: Json): object {
  if (value === null) return { nullValue: null }
  if (typeof value === 'string') return { stringValue: value }
  if (typeof value === 'number') return { doubleValue: value }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(toValue) } }
  return { mapValue: { fields: toFields(value) } }
}

function toFields(record: { [key: string]: Json }): Record<string, object> {
  return Object.fromEntries(Object.entries(record).map(([key, value]) => [key, toValue(value)]))
}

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
  {
    path: 'paperBrackets/e2e-trade',
    data: {
      id: 'e2e-trade',
      exchangeId: 'seed-exchange-paper',
      setupId: 'e2e-setup',
      setupRevision: 1,
      asset: ASSET,
      symbol: SYMBOL,
      status: 'OPEN',
      quoteCurrency: 'USDT',
      quoteAmount: '1000',
      ladderCount: 2,
      entryLow: '70000',
      entryHigh: '72000',
      plannedTotalBase: '2',
      filledBase: '1',
      exitedBase: '0',
      processedFilledBase: '1',
      processedEntryFillIds: [],
      processedExitFillIds: [],
      protectedBase: '1',
      unprotectedBase: '0',
      protectionStatus: 'PROTECTED',
      protectionFailureReason: null,
      protectionFailureHistory: [],
      entryOrderIds: ['e2e-filled', 'e2e-buy'],
      stop: {
        triggerPx: '40000',
        rule: 'from_setup',
        plannedQty: '2',
        activatedQty: '1',
        filledQty: '0',
        workingOrderId: 'e2e-stop',
      },
      takeProfits: [],
      createdAt: CREATED,
      updatedAt: CREATED,
    },
  },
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

async function userDocumentsUrl(request: APIRequestContext): Promise<string> {
  const response = await request.post(
    `http://127.0.0.1:${EMULATOR_PORTS.auth}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`,
    { data: { ...demoAccount, returnSecureToken: true } },
  )
  const { localId } = (await response.json()) as { localId: string }
  return `http://127.0.0.1:${EMULATOR_PORTS.firestore}/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/${localId}`
}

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
