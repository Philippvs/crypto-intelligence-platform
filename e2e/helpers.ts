import { expect, type Page } from '@playwright/test'

export const demoAccount = {
  email: 'demo@example.com',
  password: 'password123',
} as const

export const otherAccount = {
  email: 'other@example.com',
  password: 'password123',
} as const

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
  await expect(page.getByText(account.email)).toBeVisible()
}

export async function signInAsDemo(page: Page): Promise<void> {
  await signInAs(page, demoAccount)
}

export async function signInAsOther(page: Page): Promise<void> {
  await signInAs(page, otherAccount)
}

export async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('banner').getByRole('button', { name: 'Sign in' })).toBeVisible()
}
