import { expect, test, type Locator, type Page } from '@playwright/test'

import { EMULATOR_PORTS, PROJECT_ID } from '../scripts/emulator-ports.mjs'
import { signInAsDemo } from './helpers'

const ASSET = 'ZOOMTEST'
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

/** Drags between two points of the chart, given as shares of its width. */
async function drag(page: Page, from: number, to: number, release = true): Promise<void> {
  const surface = page.getByTestId('chart-surface')
  await surface.scrollIntoViewIfNeeded()
  const box = (await surface.boundingBox())!
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + box.width * from, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * to, y, { steps: 8 })
  if (release) await page.mouse.up()
}

function zoomInUrl(page: Page): { from: number; to: number } {
  const search = new URL(page.url()).searchParams
  return { from: Number(search.get('from')), to: Number(search.get('to')) }
}

const resetButton = (page: Page): Locator => page.getByRole('button', { name: 'Reset zoom' })
const selection = (page: Page): Locator => page.getByTestId('chart-selection')

test.describe('chart zoom', () => {
  test.beforeEach(async ({ page, request }) => {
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
    await signInAsDemo(page)
    await page.goto(`/?asset=${ASSET}`)
    await expect(page.getByTestId('chart-surface')).toBeVisible()
  })

  test.afterEach(async ({ request }) => {
    await request.delete(ANALYSIS_URL, { headers: OWNER })
  })

  test('drag zooms in, again zooms deeper, and reset returns to the full range', async ({
    page,
  }) => {
    await expect(page.getByText('Drag across the chart to zoom')).toBeVisible()

    await drag(page, 0.6, 0.3, false)
    await expect(selection(page)).toContainText('candles ·')
    await page.mouse.up()
    await expect(selection(page)).toHaveCount(0)
    await expect(resetButton(page)).toBeVisible()
    const first = zoomInUrl(page)
    expect(first.to).toBeGreaterThan(first.from)

    await drag(page, 0.25, 0.75)
    await expect.poll(() => zoomInUrl(page).from).toBeGreaterThan(first.from)
    expect(zoomInUrl(page).to).toBeLessThan(first.to)

    const shared = page.url()
    await page.reload()
    await expect(resetButton(page)).toBeVisible()
    expect(page.url()).toBe(shared)

    await resetButton(page).click()
    await expect(resetButton(page)).toHaveCount(0)
    expect(page.url()).not.toContain('from=')

    await drag(page, 0.3, 0.6)
    await expect(resetButton(page)).toBeVisible()
    await page.getByTestId('chart-surface').dblclick()
    await expect(resetButton(page)).toHaveCount(0)
  })

  test('Esc, a click and a tiny selection leave the chart alone', async ({ page }) => {
    await drag(page, 0.3, 0.6, false)
    await expect(selection(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(selection(page)).toHaveCount(0)
    await page.mouse.up()

    await drag(page, 0.5, 0.51, false)
    await expect(selection(page)).toContainText('Select at least 5 candles')
    await page.mouse.up()

    await page.getByTestId('chart-surface').click()
    await expect(selection(page)).toHaveCount(0)
    expect(page.url()).not.toContain('from=')
  })

  test('interval keeps the window, visible range clears it', async ({ page }) => {
    await drag(page, 0.3, 0.6)
    await expect(resetButton(page)).toBeVisible()
    const zoom = zoomInUrl(page)

    await page.getByRole('button', { name: '4h', exact: true }).click()
    await expect(page).toHaveURL(/interval=4h/)
    await expect(resetButton(page)).toBeVisible()
    expect(zoomInUrl(page)).toEqual(zoom)

    await page.getByRole('button', { name: '3M', exact: true }).click()
    await expect(page).toHaveURL(/range=3M/)
    await expect(resetButton(page)).toHaveCount(0)
    expect(page.url()).not.toContain('from=')
  })

  test('an invalid window in the URL shows the full chart', async ({ page }) => {
    await page.goto(`/?asset=${ASSET}&from=abc&to=-4`)
    await expect(page.getByText('Drag across the chart to zoom')).toBeVisible()
    await page.goto(`/?asset=${ASSET}&from=9&to=1`)
    await expect(page.getByText('Drag across the chart to zoom')).toBeVisible()
  })
})
