import assert from 'node:assert/strict'
import test from 'node:test'

import { createDefiLlamaClient } from './lib/domain/defillama/client.js'
import { createDefiLlamaService } from './lib/domain/defillama/service.js'

const AAVE = '0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9'
const ANTS = '0xa87EE81b2C0Bc659307ca2D9ffdC38514DD85263'
const START = Date.parse('2026-12-26T12:00:00.000Z')

const aave = (version, tvl, change) => ({
  name: `Aave V${version}`,
  slug: `aave-v${version}`,
  symbol: 'AAVE',
  address: AAVE,
  category: 'Lending',
  chains: version === 3 ? ['Ethereum', 'Base'] : ['Ethereum'],
  parentProtocol: 'parent#aave',
  methodology: `Method ${version}`,
  tvl,
  change_1d: change,
  change_7d: null,
})
const LIST = [
  aave(2, 100, 100),
  aave(3, 300, 0),
  {
    name: 'Antseed',
    slug: 'antseed',
    symbol: '-',
    address: `base:${ANTS}`,
    category: 'Decentralized AI',
    chains: ['Base'],
    tvl: null,
  },
  { name: 'Aavegotchi', slug: 'aavegotchi', address: null, tvl: 5, chains: ['Base'] },
  { broken: true },
]
const SUMMARY = { total24h: 1, total7d: 7, total30d: 30, total1y: 365, name: 'Aave' }
const ORIGIN = { Fees: 'Paid by borrowers', HoldersRevenue: 'Buybacks' }
const NOT_FOUND = { status: 400, body: 'Fees for x not found, please visit /overview/fees' }

function setup(answerFor = () => ({ body: SUMMARY })) {
  const urls = []
  const clock = { ms: START }
  const client = createDefiLlamaClient(
    async (input) => {
      const url = new URL(input)
      urls.push(url)
      const { status = 200, body } = url.pathname === '/protocols' ? { body: LIST } : answerFor(url)
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
    },
    () => new Date(clock.ms),
  )
  return { service: createDefiLlamaService({ client }), urls, clock }
}

test('versions of one project are added up', async () => {
  const { service, urls } = setup((url) =>
    url.pathname.startsWith('/summary/dexs/')
      ? NOT_FOUND
      : { body: { ...SUMMARY, methodology: ORIGIN } },
  )
  const result = await service.getProtocol({
    contractAddress: AAVE.toUpperCase().replace('0X', '0x'),
  })
  const metric = {
    last24hUsd: 1,
    last7dUsd: 7,
    last30dUsd: 30,
    last1yUsd: 365,
    averageMonthBeforeUsd: null,
    activeDays: null,
  }
  assert.deepEqual(result, {
    source: 'DefiLlama',
    asOf: '2026-12-26T12:00:00.000Z',
    found: true,
    protocol: {
      name: 'Aave',
      slug: 'aave',
      url: 'https://defillama.com/protocol/aave',
      symbol: 'AAVE',
      address: AAVE,
      category: 'Lending',
      chains: ['Ethereum', 'Base'],
      tvlUsd: 400,
      // 300 stayed 300 and 50 became 100.
      tvlChange1dPercent: 14.29,
      tvlChange7dPercent: null,
      tvlMethodology: 'Method 3',
      versions: [
        { name: 'Aave V3', tvlUsd: 300 },
        { name: 'Aave V2', tvlUsd: 100 },
      ],
      fees: { ...metric, methodology: 'Paid by borrowers' },
      revenue: { ...metric, methodology: null },
      holdersRevenue: { ...metric, methodology: 'Buybacks' },
      dexVolume: null,
      failedMetrics: [],
    },
    otherMatches: [],
  })
  assert.deepEqual(
    urls.slice(1).map((url) => `${url.pathname} ${url.searchParams.get('dataType')}`),
    [
      '/summary/fees/aave dailyFees',
      '/summary/fees/aave dailyRevenue',
      '/summary/fees/aave dailyHoldersRevenue',
      '/summary/dexs/aave null',
      // Without a figure for the whole project its versions are asked.
      '/summary/dexs/aave-v3 null',
      '/summary/dexs/aave-v2 null',
    ],
  )
  assert.equal(urls[1].searchParams.get('excludeTotalDataChartBreakdown'), 'true')
})

test('the 90 days before the last month give an average month', async () => {
  const averageOf = async (days) => {
    const DAY_SECONDS = 86_400
    const totalDataChart = days.map((usd, index) => [1_790_000_000 + index * DAY_SECONDS, usd])
    const { service } = setup(() => ({ body: { ...SUMMARY, totalDataChart } }))
    return (await service.getProtocol({ name: 'Aave' })).protocol.fees.averageMonthBeforeUsd
  }
  const daysOf = (count, usd) => Array(count).fill(usd)
  // Older days and the last 30 do not count.
  assert.equal(await averageOf([...daysOf(50, 999), ...daysOf(90, 10), ...daysOf(30, 1)]), 300)
  // A young project is measured by the days it has, a very young one not at all.
  assert.equal(await averageOf([...daysOf(40, 10), ...daysOf(30, 1)]), 300)
  assert.equal(await averageOf([...daysOf(29, 10), ...daysOf(30, 1)]), null)
  assert.equal(await averageOf([...daysOf(45, 10), ...daysOf(45, null), ...daysOf(30, 1)]), 150)
  assert.equal(await averageOf([]), null)
})

test('an address with a chain prefix matches, and missing figures stay null', async () => {
  const { service } = setup(() => NOT_FOUND)
  const { protocol } = await service.getProtocol({ contractAddress: ANTS })
  assert.equal(protocol.name, 'Antseed')
  assert.equal(protocol.symbol, null)
  assert.equal(protocol.tvlUsd, null)
  assert.equal(protocol.fees, null)
  assert.deepEqual(protocol.failedMetrics, [])
})

test('leading zeros do not make another address', async () => {
  const { service } = setup()
  LIST.push({ name: 'Ekubo', slug: 'ekubo', address: 'starknet:0x75afe64', tvl: 1 })
  try {
    const { protocol } = await service.getProtocol({ contractAddress: '0x00075AFE64' })
    assert.equal(protocol.slug, 'ekubo')
  } finally {
    LIST.pop()
  }
})

test('a group without own figures gets the sum of its versions', async () => {
  const DAY = 86_400
  const chart = (days) => days.map((day) => [1_790_000_000 + day * DAY, 5])
  const range = (from, to) => Array.from({ length: to - from }, (_, index) => from + index)
  const answers = {
    '/summary/fees/aave-v3': {
      total30d: 30,
      total7d: 7,
      totalDataChart: chart(range(0, 90)),
      methodology: { Fees: 'V3' },
    },
    '/summary/fees/aave-v2': {
      total30d: 12,
      totalDataChart: chart(range(60, 90)),
      methodology: { Fees: 'V2' },
    },
  }
  const { service } = setup(({ pathname, searchParams }) =>
    answers[pathname] && searchParams.get('dataType') === 'dailyFees'
      ? { body: answers[pathname] }
      : NOT_FOUND,
  )
  const { protocol } = await service.getProtocol({ name: 'Aave' })
  assert.deepEqual(protocol.fees, {
    last24hUsd: null,
    last7dUsd: 7,
    last30dUsd: 42,
    last1yUsd: null,
    averageMonthBeforeUsd: 150,
    activeDays: 90,
    methodology: 'V3 | V2',
  })
  assert.equal(protocol.revenue, null)

  // Half a sum would look like a collapse.
  const partly = setup(({ pathname }) =>
    pathname === '/summary/fees/aave-v2'
      ? { status: 500, body: 'oops' }
      : pathname === '/summary/fees/aave-v3'
        ? { body: SUMMARY }
        : NOT_FOUND,
  )
  const broken = (await partly.service.getProtocol({ name: 'Aave' })).protocol
  assert.equal(broken.fees, null)
  assert.ok(broken.failedMetrics.includes('fees'))
})

test('only days with a figure above 0 count as active', async () => {
  const totalDataChart = [0, 3, null, 4].map((usd, day) => [1_790_000_000 + day * 86_400, usd])
  const { service } = setup(() => ({ body: { ...SUMMARY, totalDataChart } }))
  assert.equal((await service.getProtocol({ name: 'Aave' })).protocol.fees.activeDays, 2)
})

test('a metric that fails is named and does not hide the others', async () => {
  const { service } = setup((url) =>
    url.searchParams.get('dataType') === 'dailyRevenue'
      ? { status: 500, body: 'oops' }
      : { body: SUMMARY },
  )
  const { protocol } = await service.getProtocol({ name: 'Aave' })
  assert.equal(protocol.revenue, null)
  assert.equal(protocol.fees.last24hUsd, 1)
  assert.deepEqual(protocol.failedMetrics, ['revenue'])
})

test('only an exact name matches; similar names are suggestions', async () => {
  const { service } = setup()
  const exact = await service.getProtocol({ name: 'aave v3' })
  assert.equal(exact.protocol.slug, 'aave')
  const vague = await service.getProtocol({ name: 'aav' })
  assert.equal(vague.found, false)
  assert.equal(vague.protocol, null)
  assert.deepEqual(vague.otherMatches, [
    { name: 'Aave', slug: 'aave', symbol: 'AAVE', address: AAVE },
    { name: 'Aavegotchi', slug: 'aavegotchi', symbol: null, address: null },
  ])
})

test('the list is downloaded again only after 10 minutes', async () => {
  const { service, urls, clock } = setup()
  const lists = () => urls.filter((url) => url.pathname === '/protocols').length
  await service.getProtocol({ name: 'Nothing' })
  await service.getProtocol({ name: 'Nothing' })
  assert.equal(lists(), 1)
  clock.ms += 10 * 60 * 1000
  await service.getProtocol({ name: 'Nothing' })
  assert.equal(lists(), 2)
})

test('wrong input and an unusable list are clear errors', async () => {
  const { service, urls } = setup()
  for (const input of [{}, { name: ' ' }, { name: 'a', contractAddress: AAVE }]) {
    await assert.rejects(() => service.getProtocol(input), /exactly one of/)
  }
  assert.equal(urls.length, 0)
  const cases = [
    [async () => new Response('x', { status: 429 }), /answered with status 429/],
    [async () => new Response('<html>'), /unexpected answer/],
    [async () => Promise.reject(new TypeError('x')), /could not be reached/],
  ]
  for (const [fetchImpl, expected] of cases) {
    const broken = createDefiLlamaService({ client: createDefiLlamaClient(fetchImpl) })
    await assert.rejects(() => broken.getProtocol({ name: 'Aave' }), expected)
  }
})
