import assert from 'node:assert/strict'
import test from 'node:test'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'

import {
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  MCP_TOOL_COMPARE_ZONES_TO_MARKET,
  MCP_TOOL_FETCH_ANALYST_VIDEOS,
  MCP_TOOL_FETCH_TELEGRAM_MESSAGES,
  MCP_TOOL_GET_APP_INFO,
  MCP_TOOL_GET_SPOT_PRICE,
  MCP_TOOL_LIST_ANALYSES,
  MCP_TOOL_LIST_TELEGRAM_MESSAGES,
  MCP_TOOL_LIST_TRADE_SETUPS,
  MCP_TOOL_SAVE_ANALYSIS,
  MCP_TOOL_SAVE_TRADE_SETUPS,
  MOONSHOT_TOOLS,
} from './lib/mcp/constants.js'
import { createMcpServer } from './lib/mcp/server.js'

function createTestDeps() {
  return {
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
        MCP_TOOL_COMPARE_ZONES_TO_MARKET,
        MCP_TOOL_FETCH_ANALYST_VIDEOS,
        MCP_TOOL_FETCH_TELEGRAM_MESSAGES,
        MCP_TOOL_GET_APP_INFO,
        MCP_TOOL_GET_SPOT_PRICE,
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
