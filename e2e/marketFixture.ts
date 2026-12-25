import { expect, type APIRequestContext, type Page } from '@playwright/test'

import { EMULATOR_PORTS, PROJECT_ID } from '../scripts/emulator-ports.mjs'

/** Coin with generated candles, so chart tests need no market API. */
export const ASSET = 'ZOOMTEST'
const HOUR = 3_600_000
const STEP_MS = { '4h': 4 * HOUR, '1d': 24 * HOUR } as const
const END = Date.UTC(2026, 10, 27)
const ANALYSIS_URL = `http://127.0.0.1:${EMULATOR_PORTS.firestore}/v1/projects/${PROJECT_ID}/databases/(default)/documents/analyses/chart-zoom-e2e`
const OWNER = { Authorization: 'Bearer owner' }

function marketOverview(interval: '4h' | '1d', range: string) {
  const step = STEP_MS[interval]
  const count = (180 * 24 * HOUR) / step
  const candles = Array.from({ length: count }, (_, index) => {
    const openTime = END - (count - index) * step
    const priceAt = (time: number): number => {
      const day = (time - END) / (24 * HOUR) + 180
      return 60_000 + day * 90 + 6000 * Math.sin(day / 14) + 900 * Math.sin(day * 1.7)
    }
    const open = priceAt(openTime)
    const close = priceAt(openTime + step)
    return {
      openTime,
      open,
      close,
      high: Math.max(open, close) + 350,
      low: Math.min(open, close) - 350,
      volume: 100 + 60 * Math.abs(Math.sin(index)),
    }
  })
  const price = candles.at(-1)!.close
  const zone = (id: string, kind: string, low: number, high: number) => ({
    zone: { id, kind, low, high, timeframe: '1d' },
    position: 'above',
    distance: price - high,
    distancePct: ((price - high) / price) * 100,
  })
  return {
    spot: {
      asset: ASSET,
      quote: 'USDT',
      symbol: `${ASSET}USDT`,
      price,
      source: 'e2e',
      fetchedAt: new Date(END).toISOString(),
    },
    ticker24h: null,
    analysisId: 'chart-zoom-e2e',
    asset: ASSET,
    zones: [zone('s', 'support', 63_000, 64_500), zone('r', 'resistance', 84_000, 86_000)],
    series: { interval, range, candles },
    trends: [],
    summary: { insideKinds: [], nearestSupport: null, nearestResistance: null },
  }
}

export async function mockMarket(page: Page, request: APIRequestContext): Promise<void> {
  const text = (stringValue: string) => ({ stringValue })
  const seeded = await request.patch(ANALYSIS_URL, {
    headers: OWNER,
    data: {
      fields: {
        asset: text(ASSET),
        marketBias: text('neutral'),
        summary: text('Zoom test'),
        thesis: text('Zoom test'),
        analyzedAt: text('2026-01-01T00:00:00.000Z'),
        createdAt: text('2026-01-01T00:00:00.000Z'),
        sourceVideoIds: { arrayValue: {} },
      },
    },
  })
  expect(seeded.ok()).toBe(true)

  await page.route('**/getMarketOverview', async (route) => {
    const { data } = route.request().postDataJSON() as {
      data: { interval: '4h' | '1d'; range: string }
    }
    await route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { result: marketOverview(data.interval, data.range) },
    })
  })
}

export async function removeMarket(request: APIRequestContext): Promise<void> {
  await request.delete(ANALYSIS_URL, { headers: OWNER })
}
