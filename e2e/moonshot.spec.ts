import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

import { expect, test, type APIRequestContext, type APIResponse, type Page } from '@playwright/test'

import { EMULATOR_PORTS, PROJECT_ID } from '../scripts/emulator-ports.mjs'
import { signInAsDemo, signInAsOther } from './helpers'

function grok(...args: string[]): Record<string, string> {
  const output = execFileSync(
    process.execPath,
    [join(process.cwd(), 'scripts/moonshot-e2e-grok.mjs'), ...args],
    { encoding: 'utf8', env: process.env },
  )
  return JSON.parse(output) as Record<string, string>
}

async function openMoonshot(page: Page): Promise<void> {
  await page.getByRole('banner').getByRole('button', { name: 'Moonshot Lab' }).click()
  await expect(page).toHaveURL(/\/moonshot/)
  await expect(page.getByRole('heading', { name: 'Moonshot Lab' })).toBeVisible()
}

const projectRow = (page: Page, name: string) =>
  page.getByRole('list', { name: 'Projects' }).getByRole('listitem', { name })

async function idToken(request: APIRequestContext, email: string): Promise<string> {
  const response = await request.post(
    `http://127.0.0.1:${EMULATOR_PORTS.auth}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`,
    { data: { email, password: 'password123', returnSecureToken: true } },
  )
  return ((await response.json()) as { idToken: string }).idToken
}

/** Calls a decision function directly, past the app. */
function decide(
  request: APIRequestContext,
  token: string | null,
  name: string,
  data: Record<string, unknown>,
): Promise<APIResponse> {
  return request.post(
    `http://127.0.0.1:${EMULATOR_PORTS.functions}/${PROJECT_ID}/europe-west8/${name}`,
    { data: { data }, headers: token === null ? {} : { Authorization: `Bearer ${token}` } },
  )
}

async function approveAsDemo(request: APIRequestContext, projectId: string): Promise<void> {
  const token = await idToken(request, 'demo@example.com')
  const response = await decide(request, token, 'approveMoonshotProject', { projectId })
  expect(response.status()).toBe(200)
}

test.describe('moonshot lab @smoke', () => {
  let ids: Record<string, string>
  test.beforeEach(() => {
    ids = grok('reset-and-discover')
  })

  test('from discovery through research to an approved proposal', async ({ page }) => {
    await signInAsDemo(page)
    await openMoonshot(page)

    await expect(page.getByText('Partly completed')).toBeVisible()
    await expect(page.getByText('Failed sources: dune')).toBeVisible()
    const row = projectRow(page, 'Acme Proofs')
    await expect(row.getByText('Waiting for you')).toBeVisible()
    await row.getByRole('button', { name: 'Approve for research' }).click()
    await expect(row.getByText('In research')).toBeVisible()
    await expect(row.getByRole('button', { name: 'Approve for research' })).toHaveCount(0)

    await page.getByRole('tab', { name: 'Research' }).click()
    await expect(page.getByText('Waiting for Grok')).toBeVisible()
    await expect(page.getByText(/No Grok webhook is configured/)).toBeVisible()

    grok('research', ids.projectId)
    await page.reload()
    await expect(page.getByText('Investment proposed')).toBeVisible()
    await page.getByRole('button', { name: 'Acme Proofs' }).click()
    await expect(page.getByRole('heading', { name: 'Investment thesis' })).toBeVisible()
    await expect(page.getByText('Verified fact').first()).toBeVisible()

    await page.getByRole('tab', { name: 'Proposals' }).click()
    await page.getByRole('button', { name: 'Approve investment' }).click()
    const dialog = page.getByRole('dialog', { name: 'Approve this proposal?' })
    await expect(dialog.getByText(/Nothing is bought/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Approve proposal' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText('Approved, not executed')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Approve investment' })).toHaveCount(0)

    await page.getByRole('tab', { name: 'Activity' }).click()
    await expect(page.getByText(/Nothing was bought: execution is disabled/)).toBeVisible()
    await page.getByRole('tab', { name: 'AI agents' }).click()
    await expect(page.getByText('Disabled')).toBeVisible()
  })

  test('rejecting asks for a reason and keeps the project', async ({ page }) => {
    await signInAsDemo(page)
    await openMoonshot(page)
    const row = projectRow(page, 'Hype Only')
    await expect(row).toBeHidden()
    await page.getByText('Not tradable yet (1)').click()
    await expect(row.getByText('No data').first()).toBeVisible()
    await row.getByRole('button', { name: 'Reject' }).click()
    const dialog = page.getByRole('dialog', { name: 'Reject Hype Only?' })
    await expect(dialog.getByRole('button', { name: 'Reject project' })).toBeDisabled()
    await dialog.getByLabel('Reason').fill('No product')
    await dialog.getByRole('button', { name: 'Reject project' }).click()
    await expect(dialog).toBeHidden()
    await expect(projectRow(page, 'Hype Only')).toHaveCount(0)

    await page.goto(`/moonshot/projects/${ids.weakProjectId}`)
    await expect(page.getByText('No product').first()).toBeVisible()
    await expect(page.getByText('No token is known.')).toBeVisible()
  })

  test('filters stay in the URL and the watchlist follows', async ({ page }) => {
    await signInAsDemo(page)
    await openMoonshot(page)
    await page.getByLabel('Phase').click()
    await page.getByRole('option', { name: 'No token yet' }).click()
    await expect(page).toHaveURL(/phase=PRE_TOKEN/)
    await expect(projectRow(page, 'Acme Proofs')).toHaveCount(0)
    const row = projectRow(page, 'Hype Only')
    await row.getByRole('button', { name: 'Add to watchlist' }).click()
    await expect(row.getByText('Watching')).toBeVisible()
    await page.getByRole('tab', { name: 'Watchlist' }).click()
    await expect(page.getByRole('listitem', { name: 'Hype Only' })).toBeVisible()
  })

  test('an account without the admin role can read but not decide', async ({ page }) => {
    await signInAsOther(page)
    await openMoonshot(page)
    await expect(projectRow(page, 'Acme Proofs')).toBeVisible()
    await expect(page.getByText(/Decisions need an account/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Approve for research' })).toHaveCount(0)
  })

  test('a proposal that changed in the meantime cannot be approved', async ({ page, request }) => {
    await approveAsDemo(request, ids.projectId)
    grok('research', ids.projectId)
    await signInAsDemo(page)
    await page.goto('/moonshot/proposals')
    await page.getByRole('button', { name: 'Approve investment' }).click()
    const dialog = page.getByRole('dialog', { name: 'Approve this proposal?' })
    await expect(dialog.getByText(/\$1,000\.00/)).toBeVisible()

    grok('propose-again', ids.projectId)
    await dialog.getByRole('button', { name: 'Approve proposal' }).click()
    await expect(dialog.getByRole('alert')).toBeVisible()
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await page.reload()
    await expect(page.getByText('Replaced by a newer version')).toBeVisible()
    await expect(page.getByText('$5,000.00')).toBeVisible()
    await expect(page.getByText('Approved, not executed')).toHaveCount(0)
  })

  test('a proposal can be sent back with a question', async ({ page, request }) => {
    await approveAsDemo(request, ids.projectId)
    grok('research', ids.projectId)
    await signInAsDemo(page)
    await page.goto('/moonshot/proposals')
    await page.getByRole('button', { name: 'Request further research' }).click()
    const dialog = page.getByRole('dialog', { name: 'More research on Acme Proofs' })
    await dialog.getByLabel('Question').fill('Who audits the contract?')
    await dialog.getByRole('button', { name: 'Request research' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText('More research requested')).toBeVisible()
    await page.getByRole('tab', { name: 'Research' }).click()
    await expect(page.getByText('Waiting for Grok')).toBeVisible()
    await page.getByRole('button', { name: 'Acme Proofs' }).first().click()
    await expect(page.getByText('Your question: Who audits the contract?')).toBeVisible()
  })

  test('the server refuses decisions without the admin role', async ({ request }) => {
    const data = { projectId: ids.projectId }
    const signedOut = await decide(request, null, 'approveMoonshotProject', data)
    expect(signedOut.status()).toBe(401)
    const visitor = await idToken(request, 'other@example.com')
    for (const [name, input] of [
      ['approveMoonshotProject', data],
      ['rejectMoonshotProject', { ...data, reason: 'x' }],
      ['setMoonshotWatchlist', { ...data, watchlisted: true }],
    ] as const) {
      expect((await decide(request, visitor, name, input)).status(), name).toBe(403)
    }
  })

  test('says so when nothing was discovered yet', async ({ page }) => {
    grok('reset')
    await signInAsDemo(page)
    await openMoonshot(page)
    await expect(page.getByText(/No projects yet/)).toBeVisible()
    for (const [tab, text] of [
      ['Research', /No research yet/],
      ['Watchlist', /Your watchlist is empty/],
      ['Proposals', /No proposals yet/],
      ['Activity', /Nothing has happened yet/],
    ] as const) {
      await page.getByRole('tab', { name: tab }).click()
      await expect(page.getByText(text)).toBeVisible()
    }
  })

  test('demo data fills every page, on desktop and phone, without errors', async ({ page }) => {
    execFileSync(process.execPath, [join(process.cwd(), 'scripts/seed-moonshot.mjs')])
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await signInAsDemo(page)
    const pages = [
      ['/moonshot', 'Veridion Proofs'],
      ['/moonshot/research', 'Cipherfold'],
      ['/moonshot/watchlist', 'Gridlane'],
      ['/moonshot/proposals', 'Nullpay'],
      ['/moonshot/agents', 'Monitoring Agent'],
      ['/moonshot/activity', /Gridlane/],
    ] as const
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 })
      for (const [path, text] of pages) {
        await page.goto(path)
        await expect(page.getByText(text).first(), path).toBeVisible()
        await expect(page.getByText(/unknown format/), path).toHaveCount(0)
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        )
        expect(overflow, `${path} at ${width}px`).toBeLessThanOrEqual(0)
      }
    }
    expect(errors).toEqual([])
  })
})
