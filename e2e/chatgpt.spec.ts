import { createHash, randomBytes } from 'node:crypto'

import { expect, test, type Page } from '@playwright/test'

import { chooseFromAccountMenu, demoAccount, otherAccount, signInAsDemo } from './helpers'

const CLIENT_ID = 'https://chatgpt.com/oauth/client.json'
const REDIRECT_URI = 'https://chatgpt.com/connector_platform_oauth_redirect'
/** Only digits, because a router could turn it into a number. */
const STATE = '12345678901234567890'

/** Plays ChatGPT: opens the sign-in like ChatGPT does and catches the way back. */
async function startFromChatGpt(page: Page, baseURL: string) {
  await page.route('https://chatgpt.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Back in ChatGPT</h1>' }),
  )
  const verifier = randomBytes(32).toString('base64url')
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    state: STATE,
    resource: `${baseURL}/chatgpt/mcp`,
    scope: 'moonshot',
  })
  await page.goto(`/oauth/authorize?${params.toString()}`)
  return { verifier }
}

async function signInHere(page: Page, account: { email: string; password: string }) {
  await page.getByLabel('Email').fill(account.email)
  await page.getByLabel('Password').fill(account.password)
  await page.locator('form').getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Connect ChatGPT?' })).toBeVisible()
}

async function answerOf(page: Page): Promise<URLSearchParams> {
  await expect(page.getByRole('heading', { name: 'Back in ChatGPT' })).toBeVisible()
  return new URL(page.url()).searchParams
}

test.describe('ChatGPT connection', () => {
  test('sign in, allow, use the tools, disconnect', async ({ page, request, baseURL }) => {
    const origin = baseURL ?? ''
    const { verifier } = await startFromChatGpt(page, origin)
    await signInHere(page, demoAccount)
    await page.getByRole('button', { name: 'Allow' }).click()
    const answer = await answerOf(page)
    expect(answer.get('state')).toBe(STATE)
    expect(answer.get('iss')).toBe(origin)

    const tokens = await request.post('/oauth/token', {
      form: {
        grant_type: 'authorization_code',
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT_URI,
        code: answer.get('code') ?? '',
        code_verifier: verifier,
        resource: `${origin}/chatgpt/mcp`,
      },
    })
    expect(tokens.status()).toBe(200)
    const { access_token: token } = (await tokens.json()) as { access_token: string }
    const overview = () =>
      request.post('/chatgpt/mcp', {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json, text/event-stream',
        },
        data: {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'get_research_overview', arguments: {} },
        },
      })
    const result = await overview()
    expect(result.status()).toBe(200)
    expect(await result.text()).toContain('waitingForUserDecision')

    await page.goto('/moonshot/agents')
    const panel = page.getByRole('region', { name: 'ChatGPT' })
    await expect(panel).toContainText('Connected since')
    await panel.getByRole('button', { name: 'Disconnect ChatGPT' }).click()
    await expect(panel).toContainText('Not connected')
    expect((await overview()).status()).toBe(401)
  })

  test('an account without the role admin cannot connect, and Cancel gives no code', async ({
    page,
    baseURL,
  }) => {
    await startFromChatGpt(page, baseURL ?? '')
    await signInHere(page, otherAccount)
    await expect(page.getByText('needs the role “admin”')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Allow' })).toBeDisabled()
    await page.getByRole('button', { name: 'Cancel' }).click()
    const answer = await answerOf(page)
    expect(answer.get('error')).toBe('access_denied')
    expect(answer.has('code')).toBe(false)
  })

  test('the account menu leads to the guide, which fits a phone', async ({
    page,
    context,
    baseURL,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await signInAsDemo(page)
    await chooseFromAccountMenu(page, 'Connect ChatGPT')
    await expect(page.getByRole('heading', { name: 'Connect ChatGPT', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Copy address' }).click()
    await expect(page.getByText('Address copied.')).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${baseURL}/chatgpt/mcp`)
    await page.setViewportSize({ width: 360, height: 740 })
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBe(0)
  })
})
