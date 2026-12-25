import { expect, test, type Locator, type Page } from '@playwright/test'

import { signInAsDemo } from './helpers'
import { ASSET, mockMarket, removeMarket } from './marketFixture'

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
    await mockMarket(page, request)
    await signInAsDemo(page)
    await page.goto(`/?asset=${ASSET}`)
    await expect(page.getByTestId('chart-surface')).toBeVisible()
  })

  test.afterEach(async ({ request }) => {
    await removeMarket(request)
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
