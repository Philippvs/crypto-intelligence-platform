import assert from 'node:assert/strict'
import test from 'node:test'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'

import {
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  MCP_TOOL_CHECK_TOKEN_SECURITY,
  MCP_TOOL_COMPARE_ZONES_TO_MARKET,
  MCP_TOOL_FETCH_ANALYST_VIDEOS,
  MCP_TOOL_FETCH_TELEGRAM_MESSAGES,
  MCP_TOOL_GET_APP_INFO,
  MCP_TOOL_GET_CMC_MARKET,
  MCP_TOOL_GET_DEFI_PROTOCOL,
  MCP_TOOL_LIST_GROWING_PROTOCOLS,
  MCP_TOOL_GET_DEX_TOKEN_MARKET,
  MCP_TOOL_GET_DEX_PRICE_HISTORY,
  MCP_TOOL_GET_GITHUB_ACTIVITY,
  MCP_TOOL_GET_TOKEN_PROFILE,
  MCP_TOOL_LIST_DEX_POOLS,
  MCP_TOOL_GET_SPOT_PRICE,
  MCP_TOOL_LIST_ANALYSES,
  MCP_TOOL_LIST_TELEGRAM_MESSAGES,
  MCP_TOOL_LIST_TRADE_SETUPS,
  MCP_TOOL_SAVE_ANALYSIS,
  MCP_TOOL_SAVE_TRADE_SETUPS,
  MCP_TOOL_SEARCH_DEX_TOKENS,
  MOONSHOT_TOOLS,
} from './lib/mcp/constants.js'
import { createMcpServer } from './lib/mcp/server.js'

function createTestDeps() {
  return {
    goPlusService: {
      async checkToken(input) {
        if (input.chain === 'near') throw new Error('GoPlus cannot check tokens on near')
        return { found: true, input }
      },
    },
    defiLlamaService: {
      async listGrowing(input) {
        if (input.limit === 13) throw new Error('DefiLlama answered with status 500')
        return { projects: [], input }
      },
      async getProtocol(input) {
        if (input.name === undefined) throw new Error('Give exactly one')
        return { found: true, input }
      },
    },
    coinMarketCapService: {
      async getMarket(input) {
        if (input.symbol === undefined) throw new Error('Give exactly one')
        return { found: true, input }
      },
    },
    gitHubService: {
      async getActivity(input) {
        if (input.url === 'limit') throw new Error('The GitHub limit is used up.')
        return { found: true, input }
      },
    },
    geckoTerminalService: {
      async listPools(input) {
        return { pools: [], input }
      },
      async getTokenProfile(input) {
        return { found: false, input }
      },
      async getPriceHistory() {
        throw new Error('Wait one minute, then repeat this call.')
      },
    },
    dexScreenerService: {
      async searchTokens({ query, limit }) {
        return { tokens: [{ symbol: query }], limit }
      },
      async getTokenMarket() {
        throw new Error('DEX Screener answered with status 429')
      },
    },
    youtubeService: {
      async fetchAndStoreAnalystVideos({ query }) {
        return {
          stored: 1,
          videos: [
            {
              videoId: 'vid1',
              channelId: 'UCngIhBkikUe6e7tZTjpKK7Q',
              title: `${query} video`,
              description: 'desc',
              publishedAt: '2026-11-20T00:00:00Z',
              channelTitle: 'More Crypto',
              query,
              fetchedAt: '2026-11-22T21:00:00.000Z',
              updatedAt: '2026-11-22T21:00:00.000Z',
            },
          ],
        }
      },
    },
    telegramService: {
      async fetchAndStoreChannelMessages({ channel }) {
        return {
          stored: 1,
          messages: [
            {
              id: '12345_1',
              channelId: '12345',
              channelTitle: 'Signals',
              messageId: 1,
              text: `signal from ${channel}`,
              date: '2026-11-23T19:00:00.000Z',
              channelQuery: channel,
              fetchedAt: '2026-11-23T20:00:00.000Z',
              updatedAt: '2026-11-23T20:00:00.000Z',
            },
          ],
        }
      },
      async listStoredChannelMessages({ channelId }) {
        return {
          messages: [
            {
              id: `${channelId}_1`,
              channelId,
              channelTitle: 'Signals',
              messageId: 1,
              text: 'stored signal',
              date: '2026-11-23T19:00:00.000Z',
              channelQuery: '@signals',
              fetchedAt: '2026-11-23T20:00:00.000Z',
              updatedAt: '2026-11-23T20:00:00.000Z',
            },
          ],
        }
      },
    },
    tradeSetupService: {
      async listTradeSetups() {
        return []
      },
      async saveTradeSetups(raw) {
        return { saved: Array.isArray(raw) ? raw.map((row, i) => ({ id: `s${i}`, ...row })) : [] }
      },
    },
    analysisService: {
      async listAnalyses({ asset }) {
        return [
          {
            id: 'a1',
            schemaVersion: 1,
            asset,
            createdAt: '2026-11-21T00:00:00.000Z',
            createdBy: 'grok_mcp',
          },
        ]
      },
      async saveAnalysis(raw) {
        return { id: 'new-analysis', ...(typeof raw === 'object' ? raw : {}) }
      },
    },
    marketService: {
      async getSpotPrice({ asset }) {
        return {
          spot: {
            asset: asset.toUpperCase(),
            quote: 'USDT',
            symbol: `${asset.toUpperCase()}USDT`,
            price: 0.82,
            source: 'binance_public',
            fetchedAt: '2026-11-22T21:30:00.000Z',
          },
          snapshotId: null,
        }
      },
      async compareZonesToMarket({ asset }) {
        return {
          asset: asset.toUpperCase(),
          analysisId: 'a1',
          spot: {
            asset: asset.toUpperCase(),
            quote: 'USDT',
            symbol: `${asset.toUpperCase()}USDT`,
            price: 0.82,
            source: 'binance_public',
            fetchedAt: '2026-11-22T21:30:00.000Z',
          },
          zones: [],
          summary: { insideKinds: [], nearestSupport: null, nearestResistance: null },
        }
      },
    },
  }
}

async function connectClient() {
  const server = createMcpServer(createTestDeps())
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'poc-test-client', version: '0.0.0' })
  await server.connect(serverTransport)
  await client.connect(clientTransport)
  return { client, server }
}

test('MCP initialize exposes server metadata', async () => {
  const { client, server } = await connectClient()
  try {
    const init = client.getServerVersion()
    assert.equal(init?.name, MCP_SERVER_NAME)
    assert.equal(init?.version, MCP_SERVER_VERSION)
  } finally {
    await client.close()
    await server.close()
  }
})

test('tools/list returns all tools', async () => {
  const { client, server } = await connectClient()
  try {
    const listed = await client.listTools()
    const names = listed.tools.map((tool) => tool.name).sort()
    assert.deepEqual(
      names,
      [
        MCP_TOOL_CHECK_TOKEN_SECURITY,
        MCP_TOOL_COMPARE_ZONES_TO_MARKET,
        MCP_TOOL_FETCH_ANALYST_VIDEOS,
        MCP_TOOL_FETCH_TELEGRAM_MESSAGES,
        MCP_TOOL_GET_APP_INFO,
        MCP_TOOL_GET_CMC_MARKET,
        MCP_TOOL_GET_DEFI_PROTOCOL,
        MCP_TOOL_LIST_GROWING_PROTOCOLS,
        MCP_TOOL_GET_DEX_TOKEN_MARKET,
        MCP_TOOL_GET_SPOT_PRICE,
        MCP_TOOL_LIST_DEX_POOLS,
        MCP_TOOL_GET_TOKEN_PROFILE,
        MCP_TOOL_GET_DEX_PRICE_HISTORY,
        MCP_TOOL_GET_GITHUB_ACTIVITY,
        MCP_TOOL_SEARCH_DEX_TOKENS,
        MCP_TOOL_LIST_ANALYSES,
        MCP_TOOL_LIST_TELEGRAM_MESSAGES,
        MCP_TOOL_LIST_TRADE_SETUPS,
        MCP_TOOL_SAVE_ANALYSIS,
        MCP_TOOL_SAVE_TRADE_SETUPS,
        ...Object.values(MOONSHOT_TOOLS),
      ].sort(),
    )
  } finally {
    await client.close()
    await server.close()
  }
})

test('get_app_info returns platform metadata', async () => {
  const { client, server } = await connectClient()
  try {
    const result = await client.callTool({ name: MCP_TOOL_GET_APP_INFO, arguments: {} })
    assert.equal(result.isError ?? false, false)
    const text = result.content.find((part) => part.type === 'text')
    assert.ok(text && text.type === 'text')
    const parsed = JSON.parse(text.text)
    assert.equal(parsed.name, MCP_SERVER_NAME)
    assert.equal(parsed.version, MCP_SERVER_VERSION)
  } finally {
    await client.close()
    await server.close()
  }
})

test('fetch_analyst_videos returns stored videos from the service', async () => {
  const { client, server } = await connectClient()
  try {
    const result = await client.callTool({
      name: MCP_TOOL_FETCH_ANALYST_VIDEOS,
      arguments: { query: 'XRP', limit: 5 },
    })
    assert.equal(result.isError ?? false, false)
    const text = result.content.find((part) => part.type === 'text')
    const parsed = JSON.parse(text.text)
    assert.equal(parsed.stored, 1)
    assert.equal(parsed.videos[0].title, 'XRP video')
  } finally {
    await client.close()
    await server.close()
  }
})

test('fetch_telegram_messages returns stored messages from the service', async () => {
  const { client, server } = await connectClient()
  try {
    const result = await client.callTool({
      name: MCP_TOOL_FETCH_TELEGRAM_MESSAGES,
      arguments: { channel: '@signals', limit: 10 },
    })
    assert.equal(result.isError ?? false, false)
    const text = result.content.find((part) => part.type === 'text')
    const parsed = JSON.parse(text.text)
    assert.equal(parsed.stored, 1)
    assert.equal(parsed.messages[0].text, 'signal from @signals')
  } finally {
    await client.close()
    await server.close()
  }
})

test('DEX tools pass on results and errors of the service', async () => {
  const { client, server } = await connectClient()
  try {
    const found = await client.callTool({
      name: MCP_TOOL_SEARCH_DEX_TOKENS,
      arguments: { query: 'ACME', limit: 3 },
    })
    assert.equal(found.isError ?? false, false)
    assert.deepEqual(JSON.parse(found.content[0].text), {
      tokens: [{ symbol: 'ACME' }],
      limit: 3,
    })

    const failed = await client.callTool({
      name: MCP_TOOL_GET_DEX_TOKEN_MARKET,
      arguments: { chain: 'base', contractAddress: '0x1' },
    })
    assert.equal(failed.isError, true)
    assert.match(failed.content[0].text, /status 429/)
  } finally {
    await client.close()
    await server.close()
  }
})

test('get_cmc_market passes on results and errors of the service', async () => {
  const { client, server } = await connectClient()
  try {
    const name = MCP_TOOL_GET_CMC_MARKET
    const found = await client.callTool({ name, arguments: { symbol: 'ACME' } })
    assert.deepEqual(JSON.parse(found.content[0].text), { found: true, input: { symbol: 'ACME' } })
    const failed = await client.callTool({ name, arguments: {} })
    assert.equal(failed.isError, true)
    assert.match(failed.content[0].text, /exactly one/)
  } finally {
    await client.close()
    await server.close()
  }
})

test('get_defi_protocol passes on results and errors of the service', async () => {
  const { client, server } = await connectClient()
  try {
    const name = MCP_TOOL_GET_DEFI_PROTOCOL
    const found = await client.callTool({ name, arguments: { name: 'Aave' } })
    assert.deepEqual(JSON.parse(found.content[0].text), { found: true, input: { name: 'Aave' } })
    const failed = await client.callTool({ name, arguments: {} })
    assert.equal(failed.isError, true)
    assert.match(failed.content[0].text, /exactly one/)
  } finally {
    await client.close()
    await server.close()
  }
})

test('list_growing_protocols passes on results and errors of the service', async () => {
  const { client, server } = await connectClient()
  try {
    const name = MCP_TOOL_LIST_GROWING_PROTOCOLS
    const found = await client.callTool({ name, arguments: { limit: 5 } })
    assert.deepEqual(JSON.parse(found.content[0].text), { projects: [], input: { limit: 5 } })
    const failed = await client.callTool({ name, arguments: { limit: 13 } })
    assert.equal(failed.isError, true)
    assert.match(failed.content[0].text, /status 500/)
    const wrong = await client.callTool({ name, arguments: { limit: 500 } })
    assert.equal(wrong.isError, true)
  } finally {
    await client.close()
    await server.close()
  }
})

test('check_token_security passes on results and errors of the service', async () => {
  const { client, server } = await connectClient()
  try {
    const name = MCP_TOOL_CHECK_TOKEN_SECURITY
    const input = { chain: 'base', contractAddress: '0x1' }
    const found = await client.callTool({ name, arguments: input })
    assert.deepEqual(JSON.parse(found.content[0].text), { found: true, input })
    const failed = await client.callTool({ name, arguments: { ...input, chain: 'near' } })
    assert.equal(failed.isError, true)
    assert.match(failed.content[0].text, /cannot check tokens on near/)
  } finally {
    await client.close()
    await server.close()
  }
})

test('GeckoTerminal tools pass on results and errors of the service', async () => {
  const { client, server } = await connectClient()
  try {
    const list = { list: 'trending', chain: 'base' }
    const pools = await client.callTool({ name: MCP_TOOL_LIST_DEX_POOLS, arguments: list })
    assert.deepEqual(JSON.parse(pools.content[0].text), { pools: [], input: list })
    const token = { chain: 'base', contractAddress: '0x1' }
    const profile = await client.callTool({ name: MCP_TOOL_GET_TOKEN_PROFILE, arguments: token })
    assert.deepEqual(JSON.parse(profile.content[0].text), { found: false, input: token })
    const failed = await client.callTool({
      name: MCP_TOOL_GET_DEX_PRICE_HISTORY,
      arguments: token,
    })
    assert.equal(failed.isError, true)
    assert.match(failed.content[0].text, /Wait one minute/)
  } finally {
    await client.close()
    await server.close()
  }
})

test('get_github_activity passes on results and errors of the service', async () => {
  const { client, server } = await connectClient()
  try {
    const name = MCP_TOOL_GET_GITHUB_ACTIVITY
    const input = { url: 'https://github.com/acme' }
    const good = await client.callTool({ name, arguments: input })
    assert.deepEqual(JSON.parse(good.content[0].text), { found: true, input })
    const failed = await client.callTool({ name, arguments: { url: 'limit' } })
    assert.equal(failed.isError, true)
    assert.match(failed.content[0].text, /limit is used up/)
  } finally {
    await client.close()
    await server.close()
  }
})
