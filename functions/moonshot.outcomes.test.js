import assert from 'node:assert/strict'
import test from 'node:test'

import { trackOutcomes } from './lib/domain/moonshot/outcomes.js'
import { MOONSHOT_TOOLS as TOOL } from './lib/mcp/constants.js'
import {
  ACME,
  coinInput,
  connectMcp,
  COPY,
  createMemoryStore,
  createTestContext,
  OTHER,
  searchInput,
  testTokens,
} from './moonshot.testkit.js'

const BITCOIN = '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599'
const DAY_MS = 24 * 60 * 60 * 1000
const market = (priceUsd, liquidityUsd = 1_000_000) => ({ market: { priceUsd, liquidityUsd } })
const candidate = (contractAddress) => ({
  name: 'Open Coin',
  chain: 'base',
  contractAddress,
  reason: 'No time.',
})

/** One listed, one rejected and one open coin. */
async function setup(search = {}) {
  const store = createMemoryStore()
  const tokens = {
    ...testTokens(),
    [BITCOIN]: market(50_000),
    [COPY]: market(2),
    [OTHER]: market(4),
  }
  const lab = createTestContext(store, tokens)
  const mcp = await connectMcp(lab.ctx)
  const { coin } = await mcp.call(TOOL.saveCoin, coinInput())
  await mcp.call(TOOL.finishSearch, searchInput({ openCandidates: [candidate(OTHER)], ...search }))
  await mcp.close()
  const groupsOf = () => {
    const { segments } = store.outcomeSummary()
    return Object.fromEntries(segments[0].groups.map((entry) => [entry.group, entry]))
  }
  return { ...lab, store, coin, groupsOf }
}

test('every decision is remembered once, with its price and that of Bitcoin', async () => {
  const { ctx, store, coin, advance } = await setup()
  assert.deepEqual(await trackOutcomes(ctx), { started: 3, checked: 0 })
  const outcomes = await store.listOutcomes()
  assert.deepEqual(
    outcomes.map(({ group, reason, priceUsd, bitcoinUsd }) => [
      group,
      reason,
      priceUsd,
      bitcoinUsd,
    ]),
    [
      [coin.stage, coin.stage, 0.51, 50_000],
      ['NOT_LISTED', 'NO_PRODUCT', 2, 50_000],
      ['NOT_LISTED', 'OPEN', 4, 50_000],
    ],
  )
  advance(DAY_MS)
  assert.deepEqual(await trackOutcomes(ctx), { started: 0, checked: 0 })
})

test('after 30 days the groups are compared with each other and with Bitcoin', async () => {
  const { ctx, tokens, advance, groupsOf, coin } = await setup()
  await trackOutcomes(ctx)
  advance(30 * DAY_MS)
  tokens[BITCOIN] = market(100_000)
  tokens[ACME].market.priceUsd = 1.02
  tokens[COPY] = market(1)
  tokens[OTHER] = market(3)
  assert.deepEqual(await trackOutcomes(ctx), { started: 0, checked: 3 })
  assert.deepEqual(groupsOf()[coin.stage].results[0], {
    days: 30,
    count: 1,
    medianPercent: 100,
    againstBitcoinPercent: 0,
    doubled: 1,
    halved: 0,
  })
  assert.deepEqual(groupsOf().NOT_LISTED.results, [
    // Half of 2 USD and three quarters of 4 USD, while Bitcoin doubled.
    {
      days: 30,
      count: 2,
      medianPercent: -37.5,
      againstBitcoinPercent: -68.8,
      doubled: 0,
      halved: 1,
    },
    {
      days: 90,
      count: 0,
      medianPercent: null,
      againstBitcoinPercent: null,
      doubled: 0,
      halved: 0,
    },
  ])
  assert.equal((await trackOutcomes(ctx)).checked, 0)
  advance(60 * DAY_MS)
  assert.equal((await trackOutcomes(ctx)).checked, 3)
})

test('a vanished token is a total loss, a silent source is not', async () => {
  const { ctx, tokens, sources, advance, groupsOf } = await setup()
  await trackOutcomes(ctx)
  advance(31 * DAY_MS)
  delete tokens[COPY]
  assert.equal((await trackOutcomes(ctx)).checked, 2)
  advance(6 * DAY_MS)
  assert.equal((await trackOutcomes(ctx)).checked, 1)
  const [month] = groupsOf().NOT_LISTED.results
  assert.deepEqual([month.count, month.halved, month.medianPercent], [2, 1, -50])

  sources.failing.add('dexScreener')
  await assert.rejects(trackOutcomes(ctx), /Bitcoin/)
})

test('a price that comes much too late does not count', async () => {
  const { ctx, store, advance, groupsOf } = await setup()
  await trackOutcomes(ctx)
  advance(60 * DAY_MS)
  await trackOutcomes(ctx)
  assert.equal(groupsOf().NOT_LISTED.results[0].count, 0)
  assert.ok((await store.listOutcomes()).every(({ checks }) => checks[0].status === 'UNKNOWN'))
})

test('only coins that could be bought and were judged by quality are compared', async () => {
  const [entry] = searchInput().rejected
  const { ctx, tokens, store } = await setup({ rejected: [{ ...entry, code: 'TOO_LARGE' }] })
  tokens[OTHER] = market(4, 10_000)
  assert.equal((await trackOutcomes(ctx)).started, 1)
  assert.equal((await store.listOutcomes())[0].contractAddress, ACME)
})

test('an old decision would start at a wrong price', async () => {
  const { ctx, advance } = await setup()
  advance(4 * DAY_MS)
  assert.equal((await trackOutcomes(ctx)).started, 1)
})
