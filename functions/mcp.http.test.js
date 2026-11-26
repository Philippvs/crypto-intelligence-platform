import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'

import { MCP_TOOL_GET_APP_INFO } from './lib/mcp/constants.js'
import { handleMcpHttpRequest } from './lib/mcp/handler.js'

const EXPECTED_TOKEN = 'test-mcp-bearer-token'

function createTestDeps() {
  return {
    youtubeService: {
      async fetchAndStoreAnalystVideos() {
        return { videos: [], stored: 0 }
      },
    },
    telegramService: {
      async fetchAndStoreChannelMessages() {
        return { messages: [], stored: 0 }
      },
      async listStoredChannelMessages() {
        return { messages: [] }
      },
    },
    tradeSetupService: {
      async listTradeSetups() {
        return []
      },
      async saveTradeSetups() {
        return { saved: [] }
      },
    },
    analysisService: {
      async listAnalyses() {
        return []
      },
      async saveAnalysis(raw) {
        return raw
      },
    },
    marketService: {
      async getSpotPrice() {
        return {
          spot: {
            asset: 'XRP',
            quote: 'USDT',
            symbol: 'XRPUSDT',
            price: 0.82,
            source: 'binance_public',
            fetchedAt: '2026-11-22T21:30:00.000Z',
          },
          snapshotId: null,
        }
      },
      async compareZonesToMarket() {
        return {
          asset: 'XRP',
          analysisId: null,
          spot: {
            asset: 'XRP',
            quote: 'USDT',
            symbol: 'XRPUSDT',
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

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      assert.ok(address && typeof address === 'object')
      resolve(address.port)
    })
  })
}

function close(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error)
      else resolve()
    })
  })
}

async function postJson(port, body, headers = {}) {
  const payload = JSON.stringify(body)
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: '/',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          'Content-Length': Buffer.byteLength(payload),
          ...headers,
        },
      },
      (response) => {
        const chunks = []
        response.on('data', (chunk) => chunks.push(chunk))
        response.on('end', () => {
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          })
        })
      },
    )
    request.on('error', reject)
    request.write(payload)
    request.end()
  })
}

function createTestServer() {
  return http.createServer((req, res) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      const parsed = raw.length > 0 ? JSON.parse(raw) : undefined
      Object.defineProperty(req, 'body', { value: parsed, writable: false })
      void handleMcpHttpRequest(req, res, {
        expectedBearerToken: EXPECTED_TOKEN,
        deps: createTestDeps(),
      })
    })
  })
}

test('HTTP MCP rejects missing Bearer token', async () => {
  const server = createTestServer()
  const port = await listen(server)
  try {
    const response = await postJson(port, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'test', version: '0.0.0' },
      },
    })
    assert.equal(response.status, 401)
    assert.match(response.body, /Unauthorized/)
    assert.doesNotMatch(response.body, new RegExp(EXPECTED_TOKEN))
  } finally {
    await close(server)
  }
})

test('HTTP MCP rejects invalid Bearer token', async () => {
  const server = createTestServer()
  const port = await listen(server)
  try {
    const response = await postJson(
      port,
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'test', version: '0.0.0' },
        },
      },
      { Authorization: 'Bearer wrong-token' },
    )
    assert.equal(response.status, 401)
  } finally {
    await close(server)
  }
})

test('HTTP MCP initialize and tools/list succeed with valid Bearer token', async () => {
  const server = createTestServer()
  const port = await listen(server)
  const auth = { Authorization: `Bearer ${EXPECTED_TOKEN}` }
  try {
    const initialize = await postJson(
      port,
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'test', version: '0.0.0' },
        },
      },
      auth,
    )
    assert.equal(initialize.status, 200)
    const initializeBody = JSON.parse(initialize.body)
    assert.equal(initializeBody.result.serverInfo.name, 'crypto-intelligence-platform')

    const toolsList = await postJson(
      port,
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
        params: {},
      },
      auth,
    )
    assert.equal(toolsList.status, 200)
    const toolsBody = JSON.parse(toolsList.body)
    const names = toolsBody.result.tools.map((tool) => tool.name)
    assert.ok(names.includes(MCP_TOOL_GET_APP_INFO))
    assert.ok(names.includes('fetch_analyst_videos'))
    assert.ok(names.includes('list_analyses'))
    assert.ok(names.includes('save_analysis'))
    assert.ok(names.includes('get_spot_price'))
    assert.ok(names.includes('compare_zones_to_market'))
  } finally {
    await close(server)
  }
})
