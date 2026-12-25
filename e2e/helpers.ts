import { expect, type Page } from '@playwright/test'

export const demoAccount = {
  email: 'demo@example.com',
  password: 'password123',
} as const

export const otherAccount = {
  email: 'other@example.com',
  password: 'password123',
} as const

export async function expectSignedInAs(page: Page, email: string): Promise<void> {
  await expect(page.getByRole('button', { name: `Account menu for ${email}` })).toBeVisible()
}

export async function signInAs(
  page: Page,
  account: { email: string; password: string },
): Promise<void> {
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()

  await page.getByLabel('Email').fill(account.email)
  await page.getByLabel('Password').fill(account.password)
  await page.locator('form').getByRole('button', { name: 'Sign in' }).click()

  await expect(page.getByRole('banner').getByRole('button', { name: 'Cetus' })).toBeVisible()
  await expectSignedInAs(page, account.email)
}

export async function signInAsDemo(page: Page): Promise<void> {
  await signInAs(page, demoAccount)
}

export async function signInAsOther(page: Page): Promise<void> {
  await signInAs(page, otherAccount)
}

export async function chooseFromAccountMenu(
  page: Page,
  item: 'Exchanges' | 'Connect ChatGPT' | 'Sign out',
): Promise<void> {
  await page.getByRole('button', { name: /^Account menu/ }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

export async function signOut(page: Page): Promise<void> {
  await chooseFromAccountMenu(page, 'Sign out')
  await expect(page.getByRole('banner').getByRole('button', { name: 'Sign in' })).toBeVisible()
}
