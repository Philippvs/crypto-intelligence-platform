import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

import { expect, test, type Page } from '@playwright/test'

import { PAPER_SEED } from '../scripts/paper-seed-data.mjs'
import { demoAccount, signInAsDemo } from './helpers'

/** Prefer client-side nav so Firebase auth persistence is not racing a full reload. */
async function openPaperTrading(page: Page): Promise<void> {
  await page.getByRole('banner').getByRole('button', { name: 'Paper' }).click()
  await expect(page).toHaveURL(/\/paper-trading/)
  await expect(page.getByRole('heading', { name: 'Paper Trading' })).toBeVisible()
  await expect(page.getByText(demoAccount.email)).toBeVisible()
  await expect(page.getByText('Cash', { exact: true })).toBeVisible({ timeout: 20_000 })
}

test.describe('paper trading seed @smoke', () => {
  test('seeded paper ledger shows cash, open order, position, and fill', async ({ page }) => {
    await signInAsDemo(page)
    await openPaperTrading(page)

    await expect(page.getByText(PAPER_SEED.availableCash, { exact: true })).toBeVisible()

    await expect(page.getByRole('heading', { name: 'Open positions' })).toBeVisible()
    await expect(page.getByText(PAPER_SEED.positionSymbol, { exact: true })).toBeVisible()
    await expect(page.getByText(PAPER_SEED.positionQty, { exact: true }).first()).toBeVisible()

    await expect(page.getByRole('heading', { name: 'Open orders' })).toBeVisible()
    await expect(page.getByText(PAPER_SEED.openOrderSymbol, { exact: true })).toBeVisible()
    await expect(page.getByText(PAPER_SEED.openOrderQty, { exact: true })).toBeVisible()
    await expect(page.getByText('OPEN', { exact: true }).first()).toBeVisible()

    await page.getByRole('tab', { name: 'Trades' }).click()
    await expect(page).toHaveURL(/section=trades/)
    await expect(page.getByText(PAPER_SEED.positionSymbol, { exact: true })).toBeVisible()
    await expect(page.getByText(PAPER_SEED.filledQty, { exact: true }).first()).toBeVisible()
    await expect(page.getByText(PAPER_SEED.filledPrice, { exact: true }).first()).toBeVisible()
    await expect(page.getByText('BUY', { exact: true }).first()).toBeVisible()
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
    await expect(page.getByRole('cell', { name: 'OPEN', exact: true })).toHaveCount(1)
    await expect(page.getByRole('cell', { name: 'FILLED', exact: true })).toHaveCount(1)
  })

  test('rejected order shows the reason; accepted order can be cancelled', async ({ page }) => {
    await signInAsDemo(page)
    await openPaperTrading(page)
    await page.getByRole('button', { name: 'New order' }).click()

    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Limit price').fill('60000')
    await dialog.getByLabel('Quantity').fill('100')
    await dialog.getByRole('button', { name: 'Confirm order' }).click()
    await expect(dialog.getByText(/Insufficient available cash/)).toBeVisible()

    await dialog.getByLabel('Quantity').fill('0.02')
    await dialog.getByRole('button', { name: 'Confirm order' }).click()
    await expect(dialog).toBeHidden()

    const row = page.getByRole('row').filter({ hasText: '0.02' })
    await row.getByRole('button', { name: 'Cancel' }).click()
    await expect(row).toBeHidden()
    await expect(page.getByText(PAPER_SEED.availableCash, { exact: true })).toBeVisible()
  })
})
