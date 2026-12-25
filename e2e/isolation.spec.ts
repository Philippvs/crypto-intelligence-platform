import { expect, test } from '@playwright/test'

import { OTHER_PAPER_SEED, PAPER_SEED } from '../scripts/paper-seed-data.mjs'
import { demoAccount, otherAccount, signInAsDemo, signInAsOther, signOut } from './helpers'

test.describe('cross-user isolation @smoke', () => {
  test('signed-out users see sign-in gates, not another user’s desk data', async ({ page }) => {
    await page.goto('/exchanges')
    await expect(page.getByText(/Sign in to manage exchanges/i)).toBeVisible()
    await expect(page.getByText(PAPER_SEED.exchangeLabel)).toHaveCount(0)
    await expect(page.getByText(OTHER_PAPER_SEED.exchangeLabel)).toHaveCount(0)

    await page.goto('/paper-trading')
    await expect(page.getByText(/Sign in to manage your simulated ledger/i)).toBeVisible()
    await expect(page.getByText(PAPER_SEED.availableCashText, { exact: true })).toHaveCount(0)
    await expect(page.getByText(OTHER_PAPER_SEED.availableCashText, { exact: true })).toHaveCount(0)
  })

  test('other user cannot see demo exchanges or paper ledger', async ({ page }) => {
    await signInAsOther(page)

    await page.getByRole('banner').getByRole('button', { name: 'Exchanges' }).click()
    await expect(page).toHaveURL(/\/exchanges/)
    await expect(page.getByText(OTHER_PAPER_SEED.exchangeLabel)).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText(PAPER_SEED.exchangeLabel)).toHaveCount(0)

    await page.getByRole('banner').getByRole('button', { name: 'Paper' }).click()
    await expect(page).toHaveURL(/\/paper-trading/)
    await expect(page.getByText(otherAccount.email)).toBeVisible()
    await expect(page.getByText(OTHER_PAPER_SEED.availableCashText, { exact: true })).toBeVisible({
      timeout: 20_000,
    })
    await expect(page.getByText(PAPER_SEED.availableCashText, { exact: true })).toHaveCount(0)
    await expect(page.getByText(PAPER_SEED.openOrderSymbol, { exact: true })).toHaveCount(0)
    await expect(page.getByText(PAPER_SEED.positionSymbol, { exact: true })).toHaveCount(0)
    await expect(page.getByText(OTHER_PAPER_SEED.openOrderSymbol, { exact: true })).toBeVisible()
  })

  test('demo user cannot see other user’s exchanges or paper ledger', async ({ page }) => {
    await signInAsDemo(page)

    await page.getByRole('banner').getByRole('button', { name: 'Exchanges' }).click()
    await expect(page).toHaveURL(/\/exchanges/)
    await expect(page.getByText(PAPER_SEED.exchangeLabel)).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText(OTHER_PAPER_SEED.exchangeLabel)).toHaveCount(0)

    await page.getByRole('banner').getByRole('button', { name: 'Paper' }).click()
    await expect(page).toHaveURL(/\/paper-trading/)
    await expect(page.getByText(demoAccount.email)).toBeVisible()
    await expect(page.getByText(PAPER_SEED.availableCashText, { exact: true })).toBeVisible({
      timeout: 20_000,
    })
    await expect(page.getByText(OTHER_PAPER_SEED.availableCashText, { exact: true })).toHaveCount(0)
    await expect(page.getByText(OTHER_PAPER_SEED.openOrderSymbol, { exact: true })).toHaveCount(0)
    await expect(page.getByText(OTHER_PAPER_SEED.positionSymbol, { exact: true })).toHaveCount(0)
  })

  test('switching accounts does not leak the previous user’s exchanges', async ({ page }) => {
    await signInAsDemo(page)
    await page.getByRole('banner').getByRole('button', { name: 'Exchanges' }).click()
    await expect(page.getByText(PAPER_SEED.exchangeLabel)).toBeVisible({ timeout: 20_000 })

    await signOut(page)
    await signInAsOther(page)
    await page.getByRole('banner').getByRole('button', { name: 'Exchanges' }).click()
    await expect(page.getByText(OTHER_PAPER_SEED.exchangeLabel)).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText(PAPER_SEED.exchangeLabel)).toHaveCount(0)
  })
})
