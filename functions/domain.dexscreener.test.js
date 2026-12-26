import assert from 'node:assert/strict'
import test from 'node:test'

import { createDexScreenerClient } from './lib/domain/dexscreener/client.js'
import { createDexScreenerService } from './lib/domain/dexscreener/service.js'

const TOKEN = '0x311935Cd80B76769bF2ecC9D8Ab7635b2139cf82'
const OTHER = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'
const NOW = '2026-12-26T12:00:00.000Z'

function pair(overrides = {}) {
  return {
    chainId: 'base',
    dexId: 'aero',
    url: 'https://dexscreener.com/base/0xpool',
    pairAddress: '0xpool',
    baseToken: { address: TOKEN, name: 'Acme', symbol: 'ACME' },
    quoteToken: { address: OTHER, name: 'USD Coin', symbol: 'USDC' },
    priceNative: '2',
    priceUsd: '2.00',
    txns: { h24: { buys: 10, sells: 5 } },
    volume: { h24: 1000 },
    liquidity: { usd: 5000, base: 1, quote: 1 },
    fdv: 900,
    marketCap: 800,
    pairCreatedAt: Date.parse('2026-12-20T00:00:00.000Z'),
    ...overrides,
  }
}

function serviceWith(body, { status = 200, urls = [] } = {}) {
  return createDexScreenerService({
    now: () => new Date(NOW),
    client: createDexScreenerClient(async (url) => {
      urls.push(String(url))
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
    }),
  })
}

test('market sums pools and takes the price from the most liquid one', async () => {
  const urls = []
  const service = serviceWith(
    [
      pair(),
      pair({
        url: 'https://dexscreener.com/base/0xbig',
        priceUsd: '2.10',
        liquidity: { usd: 20000 },
        volume: { h24: 500 },
        txns: { h24: { buys: 1, sells: 2 } },
        marketCap: 840,
        fdv: 945,
        pairCreatedAt: Date.parse('2026-12-10T00:00:00.000Z'),
      }),
    ],
    { urls },
  )

  const result = await service.getTokenMarket({ chain: 'Base', contractAddress: TOKEN })

  assert.deepEqual(urls, [`https://api.dexscreener.com/token-pairs/v1/base/${TOKEN}`])
  assert.deepEqual(result, {
    source: 'DEX Screener',
    asOf: NOW,
    found: true,
    token: {
      chain: 'base',
      contractAddress: TOKEN,
      name: 'Acme',
      symbol: 'ACME',
      url: 'https://dexscreener.com/base/0xbig',
      priceUsd: 2.1,
      marketCapUsd: 840,
      fdvUsd: 945,
      liquidityUsd: 25000,
      volume24hUsd: 1500,
      buys24h: 11,
      sells24h: 7,
      oldestPoolCreatedAt: '2026-12-10T00:00:00.000Z',
      poolCount: 2,
    },
    poolsMayBeMissing: false,
    poolAddresses: ['0xpool', '0xpool'],
  })
})

test('market ignores pools in which the token is only the quote token', async () => {
  const service = serviceWith([
    pair(),
    pair({
      pairAddress: '0xquote',
      baseToken: { address: OTHER, name: 'Whale', symbol: 'WHL' },
      quoteToken: { address: TOKEN, name: 'Acme', symbol: 'ACME' },
      priceUsd: '999',
      liquidity: { usd: 9_000_000 },
    }),
  ])
  const { token, poolAddresses } = await service.getTokenMarket({
    chain: 'base',
    contractAddress: TOKEN,
  })
  // These pools hold the token too, so they are no single seller.
  assert.deepEqual(poolAddresses, ['0xpool', '0xquote'])
  assert.equal(token.priceUsd, 2)
  assert.equal(token.liquidityUsd, 5000)
  assert.equal(token.poolCount, 1)
})

test('missing figures stay null and never become 0', async () => {
  const service = serviceWith([
    pair({
      priceUsd: null,
      txns: {},
      volume: {},
      liquidity: null,
      fdv: null,
      marketCap: undefined,
      pairCreatedAt: null,
    }),
  ])
  const { token } = await service.getTokenMarket({ chain: 'base', contractAddress: TOKEN })
  for (const field of [
    'priceUsd',
    'marketCapUsd',
    'fdvUsd',
    'liquidityUsd',
    'volume24hUsd',
    'buys24h',
    'sells24h',
    'oldestPoolCreatedAt',
  ]) {
    assert.equal(token[field], null, field)
  }
})

test('sums carry no floating-point noise', async () => {
  const service = serviceWith([0.1, 0.2].map((usd) => pair({ liquidity: { usd } })))
  const { token } = await service.getTokenMarket({ chain: 'base', contractAddress: TOKEN })
  assert.equal(token.liquidityUsd, 0.3)
})

test('30 pools mean that more may exist', async () => {
  const service = serviceWith(Array.from({ length: 30 }, () => pair()))
  const result = await service.getTokenMarket({ chain: 'base', contractAddress: TOKEN })
  assert.equal(result.poolsMayBeMissing, true)
})

test('no pool is an answer, not an error', async () => {
  const result = await serviceWith([]).getTokenMarket({ chain: 'eth', contractAddress: TOKEN })
  assert.deepEqual(result, {
    source: 'DEX Screener',
    asOf: NOW,
    found: false,
    token: null,
    poolsMayBeMissing: false,
    poolAddresses: [],
  })
})

test('a chain that is not listed uses its own name', async () => {
  const urls = []
  await serviceWith([], { urls }).getTokenMarket({
    chain: 'other:pulsechain',
    contractAddress: TOKEN,
  })
  assert.equal(urls[0], `https://api.dexscreener.com/token-pairs/v1/pulsechain/${TOKEN}`)
})

test('a wrong address is rejected before any request', async () => {
  const urls = []
  const service = serviceWith([], { urls })
  await assert.rejects(
    () => service.getTokenMarket({ chain: 'base', contractAddress: 'nope' }),
    /not a valid contract address on base/,
  )
  assert.equal(urls.length, 0)
})

test('search groups pools by chain and address, most liquid token first', async () => {
  const urls = []
  const service = serviceWith(
    {
      schemaVersion: '1.0.0',
      pairs: [
        pair({ liquidity: { usd: 10 } }),
        pair({ chainId: 'pulsechain', liquidity: { usd: 70 } }),
        pair({ baseToken: { address: TOKEN.toLowerCase(), name: 'Acme', symbol: 'ACME' } }),
        pair({ baseToken: { address: OTHER, name: 'Fake Acme', symbol: 'ACME' }, liquidity: null }),
      ],
    },
    { urls },
  )

  const result = await service.searchTokens({ query: ' ACME & co ' })

  assert.equal(urls[0], 'https://api.dexscreener.com/latest/dex/search?q=ACME+%26+co')
  assert.deepEqual(
    result.tokens.map((token) => [token.chain, token.name, token.liquidityUsd, token.poolCount]),
    [
      ['base', 'Acme', 5010, 2],
      ['other:pulsechain', 'Acme', 70, 1],
      ['base', 'Fake Acme', null, 1],
    ],
  )
  assert.equal((await service.searchTokens({ query: 'ACME', limit: 1 })).tokens.length, 1)
})

test('search rejects an empty query and accepts no match', async () => {
  await assert.rejects(() => serviceWith({ pairs: [] }).searchTokens({ query: '  ' }), /query/)
  assert.deepEqual((await serviceWith({ pairs: null }).searchTokens({ query: 'x' })).tokens, [])
})

test('failures give a clear message', async () => {
  const input = { chain: 'base', contractAddress: TOKEN }
  await assert.rejects(
    () => serviceWith('busy', { status: 429 }).getTokenMarket(input),
    /DEX Screener answered with status 429/,
  )
  await assert.rejects(
    () => serviceWith('<html>').getTokenMarket(input),
    /DEX Screener sent an unexpected answer/,
  )
  await assert.rejects(
    () => serviceWith({ pairs: 'x' }).searchTokens({ query: 'x' }),
    /DEX Screener sent an unexpected answer/,
  )
  const offline = createDexScreenerService({
    client: createDexScreenerClient(async () => {
      throw new TypeError('fetch failed')
    }),
  })
  await assert.rejects(() => offline.getTokenMarket(input), /DEX Screener could not be reached/)
})

test('a pool with an absurd price changes nothing', async () => {
  // Real case: 531,768 USD and 24 million USD liquidity, while all other pools said 53 USD.
  const broken = pair({
    url: 'https://dexscreener.com/base/0xbroken',
    priceUsd: '20000',
    liquidity: { usd: 24_000_000 },
    volume: { h24: 6_000_000 },
    marketCap: 17_000_000_000,
  })
  const input = { chain: 'base', contractAddress: TOKEN }
  const { token } = await serviceWith([broken, pair(), pair({ priceUsd: '2.1' })]).getTokenMarket(
    input,
  )
  assert.equal(token.priceUsd, 2)
  assert.equal(token.marketCapUsd, 800)
  assert.equal(token.liquidityUsd, 10_000)
  assert.equal(token.volume24hUsd, 2000)
  assert.equal(token.poolCount, 2)
  // With only two pools the lower price counts.
  const { token: careful } = await serviceWith([broken, pair()]).getTokenMarket(input)
  assert.equal(careful.liquidityUsd, 5000)
})
