import assert from 'node:assert/strict'
import test from 'node:test'

import { createDefiLlamaClient } from './lib/domain/defillama/client.js'
import { createDefiLlamaService } from './lib/domain/defillama/service.js'

const FEES = {
  protocolType: 'protocol',
  category: 'Lending',
  total30d: 40_000,
  total60dto30d: 20_000,
  total7d: 10_000,
  monthlyAverage1y: 15_000,
}
const fees = (id, more = {}) => ({ ...FEES, defillamaId: id, slug: `p${id}`, ...more })
const listed = (id, more = {}) => ({
  id,
  name: `Project ${id}`,
  slug: `p${id}`,
  symbol: `P${id}`,
  address: `base:0x${id}`,
  category: 'Lending',
  chains: ['Base'],
  url: `https://p${id}.example`,
  tvl: 1000,
  mcap: 5_000_000,
  ...more,
})

const UNRELATED = { id: 'parent#other', name: 'Other' }

function setup(overview, protocols, parents = [UNRELATED]) {
  const paths = []
  const answers = {
    '/overview/fees': { protocols: overview },
    '/protocols': protocols,
    '/lite/protocols2': { parentProtocols: parents },
  }
  const client = createDefiLlamaClient(async (input) => {
    const { pathname } = new URL(input)
    paths.push(pathname)
    const body = answers[pathname]
    return new Response(JSON.stringify(body), { status: body === undefined ? 500 : 200 })
  })
  return { service: createDefiLlamaService({ client }), paths, answers }
}
const slugsOf = ({ projects }) => projects.map(({ slug }) => slug)

test('a growing project comes with everything needed to check it', async () => {
  const { service } = setup([fees('1')], [listed('1')])
  const { projects, ...rest } = await service.listGrowing({})
  assert.deepEqual(projects, [
    {
      name: 'Project 1',
      slug: 'p1',
      url: 'https://defillama.com/protocol/p1',
      website: 'https://p1.example',
      symbol: 'P1',
      chain: 'base',
      contractAddress: '0x1',
      category: 'Lending',
      chains: ['Base'],
      marketCapUsd: 5_000_000,
      tvlUsd: 1000,
      fees7dUsd: 10_000,
      fees30dUsd: 40_000,
      feesMonthBeforeUsd: 20_000,
      averageMonth1yUsd: 15_000,
      growthPercent: 100,
      // 5 million compared with 486,667 USD fees per year.
      feeMultiple: 10.27,
    },
  ])
  assert.equal(rest.source, 'DefiLlama')
  assert.deepEqual(rest.failedSources, [])
})

test('only real growth of small projects with a token counts', async () => {
  const cases = {
    small: [{ total30d: 9999 }],
    flat: [{ total60dto30d: 33_000 }],
    // The last week brings less than 70 percent of the pace of the month.
    fading: [{ total7d: 6000 }],
    // A week cannot bring more than the month that contains it.
    broken: [{ total7d: 50_000 }],
    chain: [{ protocolType: 'chain' }],
    large: [{}, { mcap: 100_000_001 }],
    tokenless: [{}, { address: null, gecko_id: null }],
    fine: [{}, { mcap: null }],
    // Without an address the token can still be found by name.
    named: [{ total30d: 30_000 }, { address: null, gecko_id: 'named' }],
  }
  const ids = Object.keys(cases)
  const { service } = setup(
    ids.map((id) => fees(id, cases[id][0])),
    ids.map((id) => listed(id, cases[id][1])),
  )
  const result = await service.listGrowing({})
  assert.deepEqual(slugsOf(result), ['pfine', 'pnamed'])
  assert.equal(result.projects[0].feeMultiple, null)
  assert.equal(result.withoutToken, 1)
})

test('a project without earlier fees is new, not infinitely growing', async () => {
  const { service } = setup(
    [fees('1', { total60dto30d: null }), fees('2')],
    [listed('1'), listed('2')],
  )
  const { projects } = await service.listGrowing({})
  assert.deepEqual(
    projects.map(({ slug, growthPercent }) => [slug, growthPercent]),
    [
      ['p1', null],
      ['p2', 100],
    ],
  )
})

test('versions of one project are added up, double counted ones left out', async () => {
  const parentProtocol = 'parent#group'
  const { service } = setup(
    [
      fees('1', { parentProtocol }),
      fees('2', { parentProtocol }),
      fees('3', { parentProtocol, doublecounted: true }),
    ],
    [
      listed('1', { parentProtocol, mcap: null, address: null }),
      listed('2', { parentProtocol, mcap: null }),
    ],
    [{ id: parentProtocol, name: 'Group', symbol: 'GRP', address: '0xAB', mcap: 7_000_000 }],
  )
  const { projects } = await service.listGrowing({})
  assert.equal(projects.length, 1)
  const [group] = projects
  assert.deepEqual(
    [group.name, group.slug, group.symbol, group.chain, group.contractAddress],
    ['Group', 'group', 'GRP', 'ethereum', '0xAB'],
  )
  assert.deepEqual([group.fees30dUsd, group.marketCapUsd, group.tvlUsd], [80_000, 7_000_000, 2000])
})

test('with a lower limit small and unknown market caps are left out', async () => {
  const caps = [99_999_999, 100_000_000, null]
  const { service } = setup(
    caps.map((_cap, index) => fees(String(index))),
    caps.map((mcap, index) => listed(String(index), { mcap })),
  )
  const range = { minMarketCapUsd: 100_000_000, maxMarketCapUsd: 1_000_000_000 }
  assert.deepEqual(slugsOf(await service.listGrowing(range)), ['p1'])
})

test('limits can be changed and the strongest growth comes first', async () => {
  const { service, paths } = setup(
    [fees('1', { total60dto30d: 33_000 }), fees('2'), fees('3', { total60dto30d: 10_000 })],
    [listed('1'), listed('2'), listed('3')],
  )
  assert.deepEqual(slugsOf(await service.listGrowing({ minGrowthPercent: 20 })), ['p3', 'p2', 'p1'])
  const short = await service.listGrowing({ limit: 1, minFees30dUsd: 20_000 })
  assert.deepEqual([slugsOf(short), short.matches], [['p3'], 2])
  assert.deepEqual(slugsOf(await service.listGrowing({ minFees30dUsd: 40_001 })), [])
  // The lists are large, so they are shared.
  assert.equal(paths.length, 3)
})

test('an unclear chain and a market cap of 0 are unknown', async () => {
  const address = 'SATqS9DYpLQsM2z51P4QCo'
  const { service } = setup(
    [fees('1'), fees('2', { total30d: 39_000 })],
    [listed('1', { address, mcap: 0 }), listed('2', { address: '0xCD' })],
  )
  const [unclear, plain] = (await service.listGrowing({})).projects
  assert.deepEqual([unclear.chain, unclear.contractAddress], [null, address])
  assert.deepEqual([unclear.marketCapUsd, unclear.feeMultiple], [null, null])
  // DefiLlama writes addresses on Ethereum without a chain.
  assert.deepEqual([plain.chain, plain.contractAddress], ['ethereum', '0xCD'])
})

test('the CoinGecko id comes from the project or from its group', async () => {
  const parentProtocol = 'parent#group'
  const { service } = setup(
    [fees('1')],
    [listed('1', { gecko_id: 'one' }), listed('2', { parentProtocol }), listed('3')],
    [{ id: parentProtocol, name: 'Group', gecko_id: 'group-token' }],
  )
  assert.equal(await service.getCoinGeckoId('p1'), 'one')
  assert.equal(await service.getCoinGeckoId('group'), 'group-token')
  assert.equal(await service.getCoinGeckoId('p3'), null)
})

test('names of groups are optional, the fees are not', async () => {
  const { service, answers } = setup([fees('1')], [listed('1')])
  answers['/lite/protocols2'] = undefined
  const { projects, failedSources } = await service.listGrowing({})
  assert.equal(projects.length, 1)
  assert.match(failedSources[0], /groups/)
  const broken = setup(undefined, [listed('1')])
  broken.answers['/overview/fees'] = undefined
  await assert.rejects(() => broken.service.listGrowing({}), /status 500/)
})
