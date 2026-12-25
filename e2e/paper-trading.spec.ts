import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

import { expect, test, type Page } from '@playwright/test'

import { DEMO_OKX_SEED, PAPER_SEED } from '../scripts/paper-seed-data.mjs'
import { demoAccount, signInAsDemo, expectSignedInAs } from './helpers'

/** Prefer client-side nav so Firebase auth persistence is not racing a full reload. */
async function openPaperTrading(page: Page): Promise<void> {
  await page.getByRole('banner').getByRole('button', { name: 'Paper' }).click()
  await expect(page).toHaveURL(/\/paper-trading/)
  await expect(page.getByRole('heading', { name: 'Paper Trading' })).toBeVisible()
  await expectSignedInAs(page, demoAccount.email)
  await expect(page.getByText('Cash', { exact: true })).toBeVisible({ timeout: 20_000 })
}

test.describe('paper trading seed @smoke', () => {
  test('seeded paper ledger shows cash, open order, position, and fill', async ({ page }) => {
    await signInAsDemo(page)
    await openPaperTrading(page)

    await expect(page.getByRole('combobox', { name: 'Exchange' })).toBeVisible()
    await expect(page.getByText(PAPER_SEED.availableCashText, { exact: true })).toBeVisible()

    await expect(page.getByRole('heading', { name: 'Open positions' })).toBeVisible()
    await expect(page.getByText(PAPER_SEED.positionSymbol, { exact: true })).toBeVisible()
    await expect(page.getByText(PAPER_SEED.positionQty, { exact: true }).first()).toBeVisible()

    await expect(page.getByRole('heading', { name: 'Open orders' })).toBeVisible()
    await expect(page.getByText(PAPER_SEED.openOrderSymbol, { exact: true })).toBeVisible()
    const manualOrders = page.getByRole('table', { name: 'Orders without a setup' })
    await expect(manualOrders.getByText(`${PAPER_SEED.openOrderQty} BTC`)).toBeVisible()
    await expect(manualOrders.getByRole('button', { name: 'Cancel' })).toBeVisible()

    await page.getByRole('tab', { name: 'Trades' }).click()
    await expect(page).toHaveURL(/section=trades/)
    await expect(page.getByText(PAPER_SEED.positionSymbol, { exact: true })).toBeVisible()
    await expect(page.getByText(PAPER_SEED.filledQty, { exact: true }).first()).toBeVisible()
    await expect(page.getByText(PAPER_SEED.filledPriceText, { exact: true }).first()).toBeVisible()
    await expect(page.getByText('Buy', { exact: true }).first()).toBeVisible()
  })

  test('re-seed wipe restores exactly one OPEN and one FILLED order', async ({ page }) => {
    execFileSync(process.execPath, [join(process.cwd(), 'scripts/seed-emulator.mjs')], {
      stdio: 'pipe',
      env: process.env,
    })

    await signInAsDemo(page)
    await openPaperTrading(page)
    await page.getByRole('tab', { name: 'Orders' }).click()
    await expect(page).toHaveURL(/section=orders/)

    await expect(page.getByText(PAPER_SEED.openOrderSymbol, { exact: true })).toBeVisible()
    await expect(page.getByText(PAPER_SEED.openOrderQty, { exact: true })).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Open', exact: true })).toHaveCount(1)
    await expect(page.getByRole('cell', { name: 'Filled', exact: true })).toHaveCount(1)
  })

  test('settings list the coins after a page reload', async ({ page }) => {
    await signInAsDemo(page)
    await openPaperTrading(page)
    await page.getByRole('tab', { name: 'Settings' }).click()
    await expect(page).toHaveURL(/section=settings/)
    await page.reload()
    await expect(page.getByText('SOL/USDT')).toBeVisible()
    await expect(page.getByLabel('Fee rate')).toHaveValue('0.001')
  })

  test('closing a position asks first and can be declined', async ({ page }) => {
    await signInAsDemo(page)
    await openPaperTrading(page)
    await page.getByRole('button', { name: `Close ${PAPER_SEED.positionSymbol} position` }).click()

    // Confirming needs live prices, so this only covers the question itself.
    const dialog = page.getByRole('dialog', { name: 'Close ETH position?' })
    await expect(dialog.getByText(/at the current price/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Keep position' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText(PAPER_SEED.positionSymbol, { exact: true })).toBeVisible()
  })

  test('exchange switcher can move between Paper and OKX preview', async ({ page }) => {
    await signInAsDemo(page)
    await openPaperTrading(page)

    const exchangeSelect = page.getByRole('combobox', { name: 'Exchange' })
    await expect(exchangeSelect).toBeVisible()
    await expect(page.getByText(PAPER_SEED.availableCashText, { exact: true })).toBeVisible()

    await exchangeSelect.click()
    await page.getByRole('option', { name: new RegExp(DEMO_OKX_SEED.exchangeLabel) }).click()
    await expect(page).toHaveURL(new RegExp(`exchangeId=${DEMO_OKX_SEED.exchangeId}`))
    await expect(page.getByText(/OKX preview link/i)).toBeVisible()
    await expect(page.getByText(PAPER_SEED.availableCashText, { exact: true })).toHaveCount(0)
    await expect(page.getByRole('tab', { name: 'Orders' })).toHaveCount(0)

    await exchangeSelect.click()
    await page.getByRole('option', { name: new RegExp(PAPER_SEED.exchangeLabel) }).click()
    await expect(page).toHaveURL(new RegExp(`exchangeId=${PAPER_SEED.exchangeId}`))
    await expect(page.getByText(PAPER_SEED.availableCashText, { exact: true })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Orders' })).toBeVisible()
  })

  test('rejected order shows the reason; open order can be cancelled', async ({ page }) => {
    await signInAsDemo(page)
    await openPaperTrading(page)
    await page.getByRole('button', { name: 'New order' }).click()

    // A sell needs no market data, so this stays independent of exchange APIs.
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Side').click()
    await page.getByRole('option', { name: 'SELL' }).click()
    await dialog.getByLabel('Limit price').fill('60000')
    await dialog.getByLabel('Quantity').fill('1')
    await dialog.getByRole('button', { name: 'Confirm order' }).click()
    await expect(dialog.getByText(/Insufficient available position/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()

    await page.getByRole('row').getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByText('No open orders.')).toBeVisible()
    await expect(page.getByText('8,950.60', { exact: true })).toBeVisible()
  })
})
