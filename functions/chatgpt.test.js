import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import http from 'node:http'
import test from 'node:test'

import { auth } from '@modelcontextprotocol/sdk/client/auth.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

import { CHATGPT_CLIENT, createChatGptConfig } from './lib/chatgpt/config.js'
import { handleChatGptRequest } from './lib/chatgpt/http.js'
import { answerAuthorization, disconnect, getConnection } from './lib/chatgpt/oauth.js'
import { saveNote } from './lib/domain/moonshot/coins.js'
import { MOONSHOT_TOOLS } from './lib/mcp/constants.js'
import { handleMcpHttpRequest } from './lib/mcp/handler.js'
import {
  ACME,
  ADMIN,
  coinInput,
  connectMcp,
  createMemoryStore,
  createTestContext,
  searchInput,
  VISITOR,
} from './moonshot.testkit.js'

const MINUTE = 60_000
const clone = (value) => JSON.parse(JSON.stringify(value))

function createMemoryGrants() {
  const rows = new Map()
  return {
    rows,
    async create(grant) {
      assert.ok(!rows.has(grant.id))
      rows.set(grant.id, clone(grant))
    },
    async get(id) {
      return rows.has(id) ? clone(rows.get(id)) : null
    },
    async listByUser(userId) {
      return [...rows.values()].filter((row) => row.userId === userId).map(clone)
    },
    async update(id, change) {
      const { next, result } = change(rows.has(id) ? clone(rows.get(id)) : null)
      if (next !== undefined) rows.set(id, clone(next))
      return result
    },
  }
}

/** Parses the body like the Functions runtime does. */
async function parseBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const text = Buffer.concat(chunks).toString('utf8')
  if (text === '') return undefined
  return req.headers['content-type']?.includes('urlencoded')
    ? Object.fromEntries(new URLSearchParams(text))
    : JSON.parse(text)
}

async function setup(t) {
  const roles = { [ADMIN]: 'admin', [VISITOR]: 'user' }
  const environment = createTestContext(createMemoryStore(roles))
  const { ctx } = environment
  const grants = createMemoryGrants()
  let oauth
  const server = http.createServer(async (req, res) => {
    req.body = await parseBody(req)
    await handleChatGptRequest(req, res, { oauth, moonshot: ctx })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const origin = `http://127.0.0.1:${server.address().port}`
  oauth = { grants, config: createChatGptConfig(origin), now: ctx.now }

  const verifier = randomBytes(32).toString('base64url')
  const authorize = (overrides = {}) => {
    const url = new URL('/oauth/authorize', origin)
    const params = {
      response_type: 'code',
      client_id: CHATGPT_CLIENT.id,
      redirect_uri: CHATGPT_CLIENT.redirectUri,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      state: '12345678901234567890',
      resource: `${origin}/chatgpt/mcp`,
      ...overrides,
    }
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) url.searchParams.set(key, value)
    }
    return fetch(url, { redirect: 'manual' })
  }
  const consent = async (userId = ADMIN, allow = true) => {
    const page = new URL((await authorize()).headers.get('location'))
    assert.equal(page.pathname, '/connect/chatgpt')
    return new URL(
      await answerAuthorization(oauth, userId, page.searchParams.get('request'), allow),
    )
  }
  const token = async (params) => {
    const response = await fetch(`${origin}/oauth/token`, {
      method: 'POST',
      body: new URLSearchParams({ client_id: CHATGPT_CLIENT.id, ...params }),
    })
    return { status: response.status, body: await response.json() }
  }
  const redeem = (code, overrides = {}) =>
    token({
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      redirect_uri: CHATGPT_CLIENT.redirectUri,
      resource: `${origin}/chatgpt/mcp`,
      ...overrides,
    })
  const refresh = (refreshToken) =>
    token({ grant_type: 'refresh_token', refresh_token: refreshToken })
  const login = async (userId) => {
    const code = (await consent(userId)).searchParams.get('code')
    return (await redeem(code)).body
  }
  const post = (accessToken) =>
    fetch(`${origin}/chatgpt/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        ...(accessToken === undefined ? {} : { Authorization: `Bearer ${accessToken}` }),
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    })
  const chatGpt = async (userId = ADMIN) => {
    const { access_token: accessToken } = await login(userId)
    const client = new Client({ name: 'chatgpt-test', version: '0.0.0' })
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${origin}/chatgpt/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${accessToken}` } },
      }),
    )
    t.after(() => client.close())
    return {
      client,
      async call(name, args = {}) {
        const result = await client.callTool({ name, arguments: args })
        assert.ok(!result.isError, `${name}: ${result.content[0]?.text}`)
        return JSON.parse(result.content[0].text)
      },
      async callError(name, args = {}) {
        const result = await client.callTool({ name, arguments: args })
        assert.equal(result.isError, true)
        return result.content[0].text
      },
    }
  }
  return {
    ...environment,
    roles,
    grants,
    oauth,
    origin,
    authorize,
    consent,
    redeem,
    refresh,
    login,
    post,
    chatGpt,
    token,
  }
}

/* Signing in */

test('the official MCP client finds its way from the bare address to a token', async (t) => {
  const { origin, oauth } = await setup(t)
  const saved = {}
  const provider = {
    redirectUrl: CHATGPT_CLIENT.redirectUri,
    clientMetadataUrl: CHATGPT_CLIENT.id,
    clientMetadata: {
      client_name: 'ChatGPT',
      redirect_uris: [CHATGPT_CLIENT.redirectUri],
      token_endpoint_auth_method: 'none',
    },
    state: () => 'state-1',
    clientInformation: () => saved.client,
    saveClientInformation: (value) => void (saved.client = value),
    tokens: () => saved.tokens,
    saveTokens: (value) => void (saved.tokens = value),
    codeVerifier: () => saved.verifier,
    saveCodeVerifier: (value) => void (saved.verifier = value),
    redirectToAuthorization: (url) => void (saved.url = url),
  }
  const serverUrl = `${origin}/chatgpt/mcp`
  assert.equal(await auth(provider, { serverUrl }), 'REDIRECT')

  const page = await fetch(saved.url, { redirect: 'manual' })
  const request = new URL(page.headers.get('location')).searchParams.get('request')
  const answer = new URL(await answerAuthorization(oauth, ADMIN, request, true))
  assert.equal(answer.searchParams.get('state'), 'state-1')

  const authorizationCode = answer.searchParams.get('code')
  assert.equal(await auth(provider, { serverUrl, authorizationCode }), 'AUTHORIZED')
  const first = saved.tokens
  assert.equal(await auth(provider, { serverUrl }), 'AUTHORIZED')
  assert.notEqual(saved.tokens.access_token, first.access_token)

  const client = new Client({ name: 'chatgpt-test', version: '0.0.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(serverUrl), { authProvider: provider }),
  )
  assert.ok((await client.listTools()).tools.length > 0)
  await client.close()
})

test('a call without a token points to the metadata', async (t) => {
  const { post, origin } = await setup(t)
  const response = await post()
  assert.equal(response.status, 401)
  const [, metadataUrl] = /resource_metadata="([^"]+)"/.exec(
    response.headers.get('www-authenticate'),
  )
  const resource = await (await fetch(metadataUrl)).json()
  assert.equal(resource.resource, `${origin}/chatgpt/mcp`)
  const [issuer] = resource.authorization_servers
  const server = await (await fetch(`${issuer}/.well-known/oauth-authorization-server`)).json()
  assert.equal(server.issuer, issuer)
  assert.deepEqual(server.code_challenge_methods_supported, ['S256'])
  assert.equal(server.authorization_response_iss_parameter_supported, true)
  // Must not be answered with the app's HTML page.
  assert.equal((await fetch(`${origin}/.well-known/openid-configuration`)).status, 404)
})

test('only ChatGPT with its own redirect address can ask', async (t) => {
  const { authorize } = await setup(t)
  for (const overrides of [
    { client_id: 'https://evil.example/client.json' },
    { client_id: undefined },
    { redirect_uri: 'https://evil.example/' },
    { redirect_uri: `${CHATGPT_CLIENT.redirectUri}/../x` },
  ]) {
    const response = await authorize(overrides)
    assert.equal(response.status, 400)
    assert.equal(response.headers.get('location'), null)
  }
})

test('other mistakes go back to ChatGPT with state and issuer', async (t) => {
  const { authorize, origin } = await setup(t)
  for (const [overrides, error] of [
    [{ response_type: 'token' }, 'unsupported_response_type'],
    [{ code_challenge_method: 'plain' }, 'invalid_request'],
    [{ code_challenge: 'short' }, 'invalid_request'],
    [{ resource: 'https://other.example/mcp' }, 'invalid_target'],
  ]) {
    const url = new URL((await authorize(overrides)).headers.get('location'))
    assert.equal(url.origin + url.pathname, CHATGPT_CLIENT.redirectUri)
    assert.equal(url.searchParams.get('error'), error)
    assert.equal(url.searchParams.get('state'), '12345678901234567890')
    assert.equal(url.searchParams.get('iss'), origin)
  }
})

test('refusing gives no code, and a broken request is not answered', async (t) => {
  const { consent, grants, oauth } = await setup(t)
  const url = await consent(ADMIN, false)
  assert.equal(url.searchParams.get('error'), 'access_denied')
  assert.equal(url.searchParams.has('code'), false)
  for (const broken of ['', 'xxx', Buffer.from('{"challenge":"x"}').toString('base64url')]) {
    assert.equal(await answerAuthorization(oauth, ADMIN, broken, true), null)
  }
  assert.equal(grants.rows.size, 0)
})

test('a code works once, for five minutes, with the right verifier', async (t) => {
  const { consent, redeem, post, advance } = await setup(t)
  const newCode = async () => (await consent()).searchParams.get('code')

  const code = await newCode()
  for (const overrides of [
    { code_verifier: randomBytes(32).toString('base64url') },
    { redirect_uri: 'https://evil.example/' },
    { client_id: 'https://evil.example/client.json' },
    { resource: 'https://other.example/mcp' },
    { code_verifier: undefined },
    { code: 'nonsense' },
  ]) {
    const { status, body } = await redeem(code, overrides)
    assert.ok(status === 400 || status === 401)
    assert.equal(body.access_token, undefined)
  }
  const first = await redeem(code)
  assert.equal(first.status, 200)
  assert.equal((await post(first.body.access_token)).status, 200)

  // Second use: the code was stolen, so the first tokens end as well.
  assert.equal((await redeem(code)).body.error, 'invalid_grant')
  assert.equal((await post(first.body.access_token)).status, 401)

  const late = await newCode()
  advance(6 * MINUTE)
  assert.equal((await redeem(late)).body.error, 'invalid_grant')
})

test('tokens expire, rotate, and end when an old one is reused', async (t) => {
  const { login, refresh, post, advance } = await setup(t)
  const first = await login(ADMIN)
  advance(61 * MINUTE)
  assert.equal((await post(first.access_token)).status, 401)

  const second = (await refresh(first.refresh_token)).body
  assert.equal((await post(second.access_token)).status, 200)

  // The answer got lost on the way: asking again at once is fine.
  advance(MINUTE / 2)
  const retried = await refresh(first.refresh_token)
  assert.equal(retried.status, 200)
  assert.equal((await post(second.access_token)).status, 200)

  advance(MINUTE)
  assert.equal((await refresh(first.refresh_token)).body.error, 'invalid_grant')
  assert.equal((await post(retried.body.access_token)).status, 401)
  assert.equal((await refresh(retried.body.refresh_token)).body.error, 'invalid_grant')

  const unused = await login(ADMIN)
  advance(31 * 24 * 60 * MINUTE)
  assert.equal((await refresh(unused.refresh_token)).body.error, 'invalid_grant')
})

test('no code or token is stored in plain text', async (t) => {
  const { login, grants } = await setup(t)
  const { access_token: access, refresh_token: refresh } = await login(ADMIN)
  const stored = JSON.stringify([...grants.rows.values()])
  for (const secret of [access, refresh]) assert.ok(!stored.includes(secret.split('.')[1]))
})

test('disconnecting ends access for this user only', async (t) => {
  const { login, post, refresh, oauth, roles } = await setup(t)
  roles[VISITOR] = 'admin'
  const mine = await login(ADMIN)
  const other = await login(VISITOR)
  assert.notEqual((await getConnection(oauth, ADMIN)).connectedAt, null)
  await disconnect(oauth, ADMIN)
  assert.equal((await getConnection(oauth, ADMIN)).connectedAt, null)
  assert.equal((await post(mine.access_token)).status, 401)
  assert.equal((await refresh(mine.refresh_token)).body.error, 'invalid_grant')
  assert.equal((await post(other.access_token)).status, 200)
})

test('without the role admin a valid token opens nothing', async (t) => {
  const { login, post, roles } = await setup(t)
  assert.equal((await post((await login(VISITOR)).access_token)).status, 403)
  const { access_token: token } = await login(ADMIN)
  assert.equal((await post(token)).status, 200)
  roles[ADMIN] = 'user'
  assert.equal((await post(token)).status, 403)
})

test('the token for Grok and the tokens for ChatGPT do not open each other', async (t) => {
  const { login, post, ctx } = await setup(t)
  assert.equal((await post('grok-token')).status, 401)
  const { access_token: token } = await login(ADMIN)
  const server = http.createServer((req, res) =>
    handleMcpHttpRequest(req, res, {
      expectedBearerToken: 'grok-token',
      deps: { moonshot: ctx },
    }),
  )
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const response = await fetch(`http://127.0.0.1:${server.address().port}/`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: '{}',
  })
  assert.equal(response.status, 401)
})

/* Tools */

test('ChatGPT gets its five tools and none of Grok', async (t) => {
  const { chatGpt } = await setup(t)
  const { client } = await chatGpt()
  const { tools } = await client.listTools()
  const names = (readOnly) =>
    tools
      .filter((tool) => tool.annotations.readOnlyHint === readOnly)
      .map((tool) => tool.name)
      .sort()
  assert.deepEqual(names(false), ['mark_coin', 'refresh_coin', 'save_note'])
  assert.deepEqual(names(true), ['get_coin', 'list_coins'])
  const guide = await readFile(new URL('../docs/moonshot-lab/README.md', import.meta.url), 'utf8')
  const grokTools = new Set(Object.values(MOONSHOT_TOOLS))
  for (const tool of tools) {
    assert.ok(!grokTools.has(tool.name))
    assert.ok(guide.includes(`\`${tool.name}\``), `${tool.name} is not documented`)
    assert.deepEqual(tool._meta.securitySchemes, [{ type: 'oauth2', scopes: ['moonshot'] }])
  }
})

test('from the list to a note that the app shows', async (t) => {
  const { chatGpt, ctx } = await setup(t)
  const chat = await chatGpt()
  assert.deepEqual((await chat.call('list_coins')).coins, [])

  const grok = await connectMcp(ctx)
  t.after(() => grok.close())
  await grok.call(MOONSHOT_TOOLS.saveCoin, coinInput())
  await grok.call(MOONSHOT_TOOLS.finishSearch, searchInput())

  const { coins, lastSearches } = await chat.call('list_coins')
  assert.equal(coins[0].name, 'Acme Proofs')
  assert.equal(coins[0].hasNote, false)
  assert.equal(coins[0].segment, 'SMALL_CAP')
  assert.equal(lastSearches.SMALL_CAP.rejected.length, 1)
  assert.equal(lastSearches.MID_CAP, null)

  const coinId = coins[0].id
  const saved = await chat.call('save_note', { coinId, text: 'Fees are real.', baseVersion: 0 })
  assert.equal(saved.persisted, true)
  assert.equal(saved.note.author, 'chatgpt')
  assert.equal((await ctx.store.getCoin(coinId)).note.text, 'Fees are real.')

  await saveNote(ctx, 'app', { coinId, text: 'Fees are real. Ask about unlocks!', baseVersion: 1 })
  assert.match(
    await chat.callError('save_note', { coinId, text: 'Lost update', baseVersion: 1 }),
    /\[CONFLICT\].*version 2.*Nothing was saved/,
  )
  const details = await chat.call('get_coin', { coinId })
  assert.equal(details.coin.note.version, 2)
  assert.deepEqual(
    details.olderNotes.map((note) => note.text),
    ['Fees are real.'],
  )
})

test('ChatGPT can load current figures and set marks', async (t) => {
  const { chatGpt, ctx, tokens } = await setup(t)
  const grok = await connectMcp(ctx)
  t.after(() => grok.close())
  const { coin } = await grok.call(MOONSHOT_TOOLS.saveCoin, coinInput())
  const chat = await chatGpt()
  tokens[ACME].market.priceUsd = 0.75
  const { figures } = await chat.call('refresh_coin', { coinId: coin.id })
  assert.equal(figures.market.priceUsd, 0.75)
  await chat.call('mark_coin', { coinId: coin.id, mark: 'HIDDEN' })
  assert.equal((await ctx.store.getCoin(coin.id)).mark, 'HIDDEN')
  assert.match(await chat.callError('get_coin', { coinId: 'coin_missing' }), /\[NOT_FOUND\]/)
})
