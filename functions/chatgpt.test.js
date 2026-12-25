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
import { MOONSHOT_TOOLS } from './lib/mcp/constants.js'
import { handleMcpHttpRequest } from './lib/mcp/handler.js'
import {
  ADMIN,
  connectMcp,
  createMemoryStore,
  createTestContext,
  discoverProject,
  discoveryEnd,
  proposalInput,
  researchEnd,
  researchProject,
  silentDispatcher,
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
    await handleChatGptRequest(req, res, { oauth, moonshot: ctx, dispatcher: silentDispatcher })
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

test('ChatGPT gets reading and four decisions, never a proposal approval or a Grok tool', async (t) => {
  const { chatGpt } = await setup(t)
  const { client } = await chatGpt()
  const { tools } = await client.listTools()
  const names = (readOnly) =>
    tools
      .filter((tool) => tool.annotations.readOnlyHint === readOnly)
      .map((tool) => tool.name)
      .sort()
  assert.deepEqual(names(false), [
    'approve_research',
    'reject_project',
    'request_further_research',
    'set_watchlist',
  ])
  assert.deepEqual(names(true), [
    'get_discovery_run',
    'get_project',
    'get_research_overview',
    'get_research_run',
    'list_discovery_runs',
    'list_investment_proposals',
    'list_project_research',
    'list_projects',
  ])
  const guide = await readFile(new URL('../docs/moonshot-lab/chatgpt.md', import.meta.url), 'utf8')
  const grokTools = new Set(Object.values(MOONSHOT_TOOLS))
  for (const tool of tools) {
    if (!tool.annotations.readOnlyHint) assert.ok(!grokTools.has(tool.name))
    assert.ok(guide.includes(`\`${tool.name}\``), `${tool.name} is not documented`)
    assert.deepEqual(tool._meta.securitySchemes, [{ type: 'oauth2', scopes: ['moonshot'] }])
    // The user comes from the token, never from the model.
    assert.ok(!('userId' in (tool.inputSchema.properties ?? {})))
  }
})

test('from the overview through an approval to the finished research', async (t) => {
  const { chatGpt, ctx } = await setup(t)
  const review = await chatGpt()
  assert.equal((await review.call('get_research_overview')).latestRun, null)

  const grok = await connectMcp(ctx)
  t.after(() => grok.close())
  const { runId, projectId, tokenId } = await discoverProject(grok)
  await grok.call('complete_moonshot_discovery_run', discoveryEnd(runId))

  const overview = await review.call('get_research_overview')
  assert.equal(overview.latestRun.id, runId)
  assert.deepEqual(
    overview.projectsOfLatestRun.map((project) => project.id),
    [projectId],
  )
  assert.deepEqual(
    overview.waitingForUserDecision.map((project) => project.projectId),
    [projectId],
  )
  assert.equal((await review.call('get_discovery_run', { runId })).run.id, runId)
  assert.equal((await review.call('list_discovery_runs')).totalRuns, 1)
  assert.equal((await review.call('list_projects')).total, 1)
  assert.ok((await review.call('get_project', { projectId })).sources.length > 0)

  const approval = await review.call('approve_research', { projectId, reason: 'Good evidence' })
  assert.equal(approval.persisted, true)
  assert.equal(approval.created, true)
  assert.equal((await review.call('approve_research', { projectId })).created, false)
  const [decision] = await ctx.store.list('moonshotDecisions')
  assert.deepEqual(decision.actor, { type: 'user', id: ADMIN, via: 'chatgpt' })

  const research = await researchProject(grok, projectId)
  await grok.call('create_investment_proposal', proposalInput(research.runId, tokenId))
  await grok.call('complete_moonshot_research', researchEnd(research.runId))
  assert.ok((await review.call('get_research_run', { runId: research.runId })).findings.length > 0)
  assert.equal((await review.call('list_project_research', { projectId })).runs.length, 1)
  const { proposals } = await review.call('list_investment_proposals', { onlyPending: true })
  assert.equal(proposals.length, 1)
})

test('watchlist, question and rejection are stored as decisions of the user', async (t) => {
  const { chatGpt, ctx } = await setup(t)
  const grok = await connectMcp(ctx)
  t.after(() => grok.close())
  const { projectId } = await discoverProject(grok)
  const review = await chatGpt()

  const watched = await review.call('set_watchlist', { projectId, watchlisted: true })
  assert.equal(watched.project.watchlistedBy, 'user')
  const question = await review.call('request_further_research', {
    projectId,
    question: 'When do tokens unlock?',
  })
  assert.equal(question.run.focus, 'When do tokens unlock?')
  const rejected = await review.call('reject_project', { projectId, reason: 'Too early' })
  assert.equal(rejected.project.status, 'REJECTED')

  const decisions = await ctx.store.list('moonshotDecisions')
  assert.equal(decisions.length, 3)
  assert.ok(decisions.every((row) => row.actor.id === ADMIN && row.actor.via === 'chatgpt'))
  assert.match(
    await review.callError('approve_research', { projectId: 'prj_missing' }),
    /\[NOT_FOUND\].*Nothing was saved/,
  )
})
