import assert from 'node:assert/strict'
import test from 'node:test'

import { createCoinMarketCapClient } from './lib/domain/coinmarketcap/client.js'
import { createCoinMarketCapService } from './lib/domain/coinmarketcap/service.js'

const ADDRESS = '0xDcDd3A0425770Fea7f4D90FD8810e08FDe6b2CA9'

function coin(overrides = {}, usd = {}) {
  return {
    id: 7,
    name: 'Acme',
    symbol: 'ACME',
    slug: 'acme',
    platform: { id: 1, name: 'Base', symbol: 'ETH', slug: 'base', token_address: ADDRESS },
    cmc_rank: 300,
    num_market_pairs: 12,
    circulating_supply: 1000,
    self_reported_circulating_supply: null,
    self_reported_market_cap: null,
    total_supply: 2000,
    max_supply: null,
    infinite_supply: false,
    date_added: '2026-01-01T00:00:00.000Z',
    quote: [
      {
        id: 2781,
        symbol: 'USD',
        price: 2,
        volume_24h: 500,
        cex_volume_24h: 400,
        dex_volume_24h: 100,
        market_cap: 2000,
        fully_diluted_market_cap: 4000,
        percent_change_24h: -1.5,
        percent_change_7d: 3,
        percent_change_30d: 10,
        last_updated: '2026-12-26T10:00:00.000Z',
        ...usd,
      },
    ],
    ...overrides,
  }
}

/** Answers requests in order and records them. */
function setup(answers, key = 'secret-key') {
  const requests = []
  const service = createCoinMarketCapService({
    client: createCoinMarketCapClient(key, async (url, init) => {
      requests.push({ url: new URL(url), headers: init.headers })
      const { status = 200, body } = answers[requests.length - 1]
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
    }),
  })
  return { service, requests }
}

const failure = (status, code, message = 'x') => ({
  status,
  body: { status: { error_code: code, error_message: message } },
})

test('symbol lookup maps all figures and sends the trimmed key as a header', async () => {
  const { service, requests } = setup([{ body: { data: [coin()] } }], ' secret-key\n')
  const result = await service.getMarket({ symbol: ' ACME ' })

  const [{ url, headers }] = requests
  assert.equal(
    url.origin + url.pathname,
    'https://pro-api.coinmarketcap.com/v3/cryptocurrency/quotes/latest',
  )
  assert.equal(url.searchParams.get('symbol'), 'ACME')
  assert.equal(url.searchParams.get('convert'), 'USD')
  assert.equal(headers['X-CMC_PRO_API_KEY'], 'secret-key')
  assert.ok(!url.href.includes('secret-key'))
  assert.deepEqual(result, {
    source: 'Data provided by CoinMarketCap.com',
    found: true,
    coins: [
      {
        cmcId: 7,
        name: 'Acme',
        symbol: 'ACME',
        url: 'https://coinmarketcap.com/currencies/acme/',
        rank: 300,
        platform: { name: 'Base', contractAddress: ADDRESS },
        asOf: '2026-12-26T10:00:00.000Z',
        priceUsd: 2,
        marketCapUsd: 2000,
        fdvUsd: 4000,
        volume24hUsd: 500,
        cexVolume24hUsd: 400,
        dexVolume24hUsd: 100,
        circulatingSupply: 1000,
        selfReportedCirculatingSupply: null,
        selfReportedMarketCapUsd: null,
        totalSupply: 2000,
        maxSupply: null,
        hasInfiniteSupply: false,
        marketPairCount: 12,
        percentChange24h: -1.5,
        percentChange7d: 3,
        percentChange30d: 10,
        addedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
  })
})

test('an address is resolved to its id first', async () => {
  const { service, requests } = setup([
    { body: { data: { 7: { id: 7, name: 'Acme' } } } },
    { body: { data: [coin()] } },
  ])
  const result = await service.getMarket({ contractAddress: ADDRESS })
  assert.equal(requests[0].url.pathname, '/v2/cryptocurrency/info')
  assert.equal(requests[0].url.searchParams.get('address'), ADDRESS)
  assert.equal(requests[1].url.searchParams.get('id'), '7')
  assert.equal(result.coins[0].cmcId, 7)
})

test('an unknown address is an answer and costs no second request', async () => {
  const { service, requests } = setup([{ body: { data: {} } }])
  const result = await service.getMarket({ contractAddress: ADDRESS })
  assert.equal(result.found, false)
  assert.deepEqual(result.coins, [])
  assert.equal(requests.length, 1)
})

test('an unknown slug or address is not an error', async () => {
  const unknown = failure(400, 400, "Invalid value for 'slug': 'null'")
  for (const input of [{ slug: 'nope' }, { contractAddress: ADDRESS }]) {
    const result = await setup([unknown]).service.getMarket(input)
    assert.equal(result.found, false)
  }
})

test('unverified zeros become null, but a volume of 0 stays 0', async () => {
  const body = {
    data: [
      coin(
        { circulating_supply: 0, self_reported_circulating_supply: 900, platform: null },
        { market_cap: 0, volume_24h: 0 },
      ),
    ],
  }
  const { coins } = await setup([{ body }]).service.getMarket({ slug: 'acme' })
  assert.equal(coins[0].circulatingSupply, null)
  assert.equal(coins[0].marketCapUsd, null)
  assert.equal(coins[0].selfReportedCirculatingSupply, 900)
  assert.equal(coins[0].volume24hUsd, 0)
  assert.equal(coins[0].platform, null)
})

test('coins with the same symbol are sorted by rank and limited to 10', async () => {
  const data = Array.from({ length: 12 }, (_, index) => coin({ id: index + 1, cmc_rank: null }))
  data.push(coin({ id: 99, cmc_rank: 5 }))
  const { coins } = await setup([{ body: { data } }]).service.getMarket({ symbol: 'ACME' })
  assert.equal(coins.length, 10)
  assert.equal(coins[0].cmcId, 99)
  assert.equal(coins[1].cmcId, 1)
})

test('wrong input is refused before any request', async () => {
  const { service, requests } = setup([])
  for (const input of [{}, { symbol: ' ' }, { symbol: 'A', slug: 'a' }]) {
    await assert.rejects(() => service.getMarket(input), /exactly one of/)
  }
  await assert.rejects(() => service.getMarket({ symbol: 'A,B' }), /one coin per call/)
  assert.equal(requests.length, 0)
})

test('failures say what to do and never contain the key', async () => {
  const cases = [
    [failure(401, 1001), /rejected the API key/],
    [failure(429, '1008'), /Wait one minute/],
    [failure(429, 1010), /credits of this plan are used up/],
    [failure(400, 400, '"convert" is wrong'), /status 400: "convert" is wrong/],
    [{ status: 502, body: '<html>' }, /answered with status 502$/],
    [{ body: '<html>' }, /unexpected answer/],
  ]
  for (const [answer, expected] of cases) {
    await assert.rejects(
      () => setup([answer]).service.getMarket({ symbol: 'ACME' }),
      (error) => expected.test(error.message) && !error.message.includes('secret-key'),
    )
  }
  await assert.rejects(() => setup([], ' ').service.getMarket({ symbol: 'A' }), /not configured/)
})
