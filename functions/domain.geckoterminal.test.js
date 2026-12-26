import assert from 'node:assert/strict'
import test from 'node:test'

import { createGeckoTerminalClient } from './lib/domain/geckoterminal/client.js'
import { createGeckoTerminalService } from './lib/domain/geckoterminal/service.js'

const TOKEN = '0xa87ee81b2c0bc659307ca2d9ffdc38514dd85263'
const NOW = '2026-12-26T12:00:00.000Z'

/** `answers` are used one after the other; a number stands for an error status. */
function setup(...answers) {
  const calls = []
  const waits = []
  const clock = { ms: 0 }
  const service = createGeckoTerminalService({
    now: () => new Date(NOW),
    client: createGeckoTerminalClient(
      async (url, init) => {
        calls.push({ url: new URL(url), init })
        const answer = answers.shift()
        if (answer instanceof Error) throw answer
        return typeof answer === 'number'
          ? new Response('{}', { status: answer })
          : new Response(typeof answer === 'string' ? answer : JSON.stringify(answer))
      },
      async (ms) => waits.push(ms),
      () => clock.ms,
    ),
  })
  return { service, calls, waits, clock }
}

function pool({ network = 'eth', address = '0xpool', token = TOKEN, ...attributes } = {}) {
  return {
    id: `${network}_${address}`,
    type: 'pool',
    attributes: {
      address,
      name: 'ACME / USDC',
      base_token_price_usd: '0.5',
      market_cap_usd: null,
      fdv_usd: '3599907.09',
      reserve_in_usd: '149236.28',
      pool_created_at: '2026-12-24T00:53:47Z',
      volume_usd: { h24: '1151796.06' },
      price_change_percentage: { h1: '-21.434', h24: '54.579' },
      transactions: { h24: { buys: 1200, sells: 779, unique_traders: 400 } },
      ...attributes,
    },
    relationships: {
      base_token: { data: { id: `${network}_${token}`, type: 'token' } },
      network: { data: { id: network, type: 'network' } },
    },
  }
}

const included = (network = 'eth') => [
  {
    id: `${network}_${TOKEN}`,
    type: 'token',
    attributes: { address: TOKEN, name: 'Acme', symbol: 'ACME' },
  },
  { id: network, type: 'network', attributes: { name: 'Any' } },
]

const info = (attributes = {}) => ({
  data: {
    attributes: {
      address: TOKEN,
      name: 'Acme',
      symbol: 'ACME',
      description: '',
      websites: ['https://acme.example'],
      twitter_handle: 'acme',
      gt_score: 80.9,
      gt_verified: true,
      is_honeypot: false,
      holders: { count: 2064, distribution_percentage: { top_10: '42.1', rest: '30.2' } },
      ...attributes,
    },
  },
})

test('trending pools over all chains name chain and token', async () => {
  const { service, calls } = setup({ data: [pool()], included: included() })
  const result = await service.listPools({ list: 'trending' })
  assert.equal(calls[0].url.pathname, '/api/v2/networks/trending_pools')
  assert.equal(calls[0].url.searchParams.get('include'), 'base_token,network')
  assert.match(calls[0].init.headers.Accept, /version=20230203/)
  assert.equal(result.asOf, NOW)
  assert.deepEqual(result.pools, [
    {
      chain: 'ethereum',
      contractAddress: TOKEN,
      name: 'Acme',
      symbol: 'ACME',
      pool: 'ACME / USDC',
      url: 'https://www.geckoterminal.com/eth/pools/0xpool',
      priceUsd: 0.5,
      marketCapUsd: null,
      fdvUsd: 3599907.09,
      liquidityUsd: 149236.28,
      volume24hUsd: 1151796.06,
      priceChange1hPercent: -21.434,
      priceChange24hPercent: 54.579,
      trades24h: 1979,
      uniqueTraders24h: 400,
      poolCreatedAt: '2026-12-24T00:53:47Z',
    },
  ])
})

test('chains are translated in both directions', async () => {
  for (const [chain, network, expected] of [
    ['Polygon', 'polygon_pos', 'polygon'],
    ['robinhood', 'robinhood', 'robinhood'],
    ['other:kaspa', 'kaspa', 'other:kaspa'],
  ]) {
    const { service, calls } = setup({ data: [pool({ network })], included: included(network) })
    const { pools } = await service.listPools({ list: 'new', chain, page: 2 })
    assert.equal(calls[0].url.pathname, `/api/v2/networks/${network}/new_pools`)
    assert.equal(calls[0].url.searchParams.get('page'), '2')
    assert.equal(pools[0].chain, expected)
  }
})

test('pools with little or unknown liquidity are left out and counted', async () => {
  const answer = () => ({
    data: [pool(), pool({ reserve_in_usd: '900' }), pool({ reserve_in_usd: null })],
    included: included(),
  })
  const strict = await setup(answer()).service.listPools({ list: 'new' })
  assert.equal(strict.pools.length, 1)
  assert.equal(strict.belowMinLiquidity, 2)
  const all = await setup(answer()).service.listPools({ list: 'new', minLiquidityUsd: 0 })
  assert.equal(all.pools.length, 3)
})

test('top pools need a chain', async () => {
  const { service, calls } = setup()
  await assert.rejects(service.listPools({ list: 'top' }), /needs a chain/)
  assert.equal(calls.length, 0)
})

test('the profile has links, and drops shares that cannot be true', async () => {
  const input = { chain: 'base', contractAddress: TOKEN }
  const good = await setup(info()).service.getTokenProfile(input)
  assert.equal(good.token.x, 'https://x.com/acme')
  assert.equal(good.token.description, null)
  assert.equal(good.token.top10HoldersPercent, 42.1)
  assert.equal(good.token.holderCount, 2064)

  const holders = { count: 2064, distribution_percentage: { top_10: '96.2', rest: '-9.4' } }
  const broken = info({ holders, is_honeypot: 'unknown' })
  const { token } = await setup(broken).service.getTokenProfile(input)
  assert.equal(token.top10HoldersPercent, null)
  assert.equal(token.isHoneypot, null)

  const missing = await setup(404).service.getTokenProfile(input)
  assert.deepEqual([missing.found, missing.token], [false, null])
})

test('the price history comes from the most liquid pool, oldest first', async () => {
  const candles = {
    data: {
      attributes: {
        ohlcv_list: [
          [1798243200, 0.6, 0.7, 0.5, 0.65, 337299.7],
          [1798156800, 0.5, 0.9, 0.4, 0.6, 1000],
        ],
      },
    },
  }
  const pools = [
    pool({ address: '0xsmall', reserve_in_usd: '5' }),
    pool({ address: '0xbig', reserve_in_usd: '500' }),
  ]
  const { service, calls } = setup({ data: pools }, candles)
  const { history } = await service.getPriceHistory({
    chain: 'base',
    contractAddress: TOKEN.toUpperCase().replace('0X', '0x'),
    limit: 2,
  })
  assert.equal(calls[1].url.pathname, '/api/v2/networks/base/pools/0xbig/ohlcv/day')
  // Needed when the token is the second one of the pool.
  assert.equal(calls[1].url.searchParams.get('token'), TOKEN)
  assert.equal(history.changePercent, 30)
  assert.equal(history.highUsd, 0.9)
  assert.equal(history.lowUsd, 0.4)
  assert.deepEqual(
    history.candles.map(({ at }) => at),
    ['2026-12-25T00:00:00.000Z', '2026-12-26T00:00:00.000Z'],
  )
})

test('a token without pools or trades has no history', async () => {
  const input = { chain: 'base', contractAddress: TOKEN }
  assert.equal((await setup(404).service.getPriceHistory(input)).found, false)
  const empty = { data: { attributes: { ohlcv_list: [] } } }
  const { service } = setup({ data: [pool()] }, empty)
  assert.equal((await service.getPriceHistory(input)).history, null)
})

test('a used-up limit is tried once more after a pause, then explained', async () => {
  const blocked = setup(429, 429)
  await assert.rejects(blocked.service.listPools({ list: 'trending' }), /Wait one minute/)
  assert.equal(blocked.calls.length, 2)
  const { service, waits } = setup(429, { data: [pool()], included: included() })
  assert.equal((await service.listPools({ list: 'trending' })).pools.length, 1)
  assert.deepEqual(waits, [20_000])
})

test('the same question within a minute needs no second call', async () => {
  const answer = { data: [pool()], included: included() }
  const { service, calls, clock } = setup(answer, 500, answer)
  await service.listPools({ list: 'trending' })
  clock.ms = 59_000
  await service.listPools({ list: 'trending' })
  assert.equal(calls.length, 1)
  clock.ms = 60_000
  // Errors are not kept.
  await assert.rejects(service.listPools({ list: 'trending' }), /status 500/)
  await service.listPools({ list: 'trending' })
  assert.equal(calls.length, 3)
})

test('errors are readable', async () => {
  for (const [answer, message] of [
    [new Error('offline'), /could not be reached/],
    [500, /status 500/],
    ['<html>', /unexpected answer/],
    [{ data: [{}] }, /unexpected answer/],
    [404, /does not know this chain/],
  ]) {
    const { service } = setup(answer)
    await assert.rejects(service.listPools({ list: 'new', chain: 'other:nope' }), message)
  }
})

test('trading figures come from pools that price the token itself', async () => {
  const input = { chain: 'base', contractAddress: TOKEN }
  const traders = (unique_traders) => ({ h24: { unique_traders } })
  const { service, calls } = setup({
    data: [
      // Here the token is only the second one, so the market cap is that of another token.
      pool({
        network: 'base',
        token: '0xother',
        base_token_price_usd: '99',
        market_cap_usd: '1',
        fdv_usd: '100',
        transactions: traders(700),
      }),
      pool({
        network: 'base',
        market_cap_usd: '30',
        fdv_usd: '100',
        transactions: traders(400),
      }),
    ],
  })
  const { trading } = await service.getTokenTrading(input)
  assert.deepEqual(trading, { priceUsd: 0.5, uniqueTraders24h: 700, circulatingPercent: 30 })
  assert.equal(calls.length, 1)

  // More than all tokens cannot be in circulation, so one of the two figures is wrong.
  const impossible = pool({ network: 'base', market_cap_usd: '120', fdv_usd: '100' })
  const wrong = await setup({ data: [impossible] }).service.getTokenTrading(input)
  assert.equal(wrong.trading.circulatingPercent, null)

  const unknown = await setup({ data: [pool({ network: 'base' })] }).service.getTokenTrading(input)
  assert.equal(unknown.trading.circulatingPercent, null)
  assert.equal((await setup(404).service.getTokenTrading(input)).trading, null)
})
