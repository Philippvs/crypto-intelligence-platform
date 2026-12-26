import assert from 'node:assert/strict'
import test from 'node:test'

import { refreshAllCoins } from './lib/domain/moonshot/coins.js'
import { findWarnings } from './lib/domain/moonshot/dataCheck.js'
import { MOONSHOT_TOOLS as TOOL } from './lib/mcp/constants.js'
import { ACME, coinInput, connectMcp, createTestContext } from './moonshot.testkit.js'

const HOUR_MS = 60 * 60 * 1000
const NOW = new Date('2026-12-26T12:00:00.000Z')

async function savedCoin() {
  const { ctx } = createTestContext()
  const mcp = await connectMcp(ctx)
  const { coin } = await mcp.call(TOOL.saveCoin, coinInput())
  await mcp.close()
  return ctx.store.getCoin(coin.id)
}
/** Loaded just now, unless a test says otherwise. */
function fresh(coin, changes = {}) {
  const copy = structuredClone({ ...coin, ...changes })
  for (const key of ['market', 'security', 'usage', 'trading']) {
    if (copy.figures[key]) copy.figures[key].asOf = NOW.toISOString()
  }
  return copy
}
const total = (fees30dUsd, more = {}) => ({
  name: 'Acme Proofs',
  symbol: 'ACME',
  url: 'https://defillama.com/protocol/acme',
  chain: 'base',
  contractAddress: ACME,
  fees30dUsd,
  ...more,
})
const check = (input) =>
  findWarnings({
    before: [],
    after: [],
    failedIds: [],
    feeTotals: [],
    previous: null,
    startedAt: NOW,
    now: NOW,
    ...input,
  })
const codes = (warnings) => warnings.map(({ code }) => code)

test('figures that fit together give no warning', async () => {
  const coin = fresh(await savedCoin())
  assert.deepEqual(check({ before: [coin], after: [coin], feeTotals: [total(1_420_000)] }), [])
})

test('fees that DefiLlama knows but the coin does not have are found', async () => {
  const coin = fresh(await savedCoin())
  coin.figures.usage = null
  const [warning, ...rest] = check({ after: [coin], feeTotals: [total(540_000)] })
  assert.deepEqual(rest, [])
  assert.equal(warning.code, 'USAGE_NOT_FOUND')
  assert.equal(warning.coinId, coin.id)
  assert.equal(warning.firstSeenAt, NOW.toISOString())
  assert.match(warning.detail, /540,000 USD.*defillama\.com\/protocol\/acme.*base:0x1111/)

  // The same project under the address of another chain.
  const moved = total(540_000, { contractAddress: 'elsewhere' })
  assert.deepEqual(codes(check({ after: [coin], feeTotals: [moved] })), ['USAGE_NOT_FOUND'])
  const copy = { ...moved, symbol: 'OTHR' }
  assert.deepEqual(check({ after: [coin], feeTotals: [copy] }), [])
  assert.deepEqual(check({ after: [coin], feeTotals: [total(9_999)] }), [])
})

test('fees that differ by more than a factor of 2 are found', async () => {
  const coin = fresh(await savedCoin())
  coin.figures.usage.fees30dUsd = 100_000
  const codesFor = (fees) => codes(check({ after: [coin], feeTotals: [total(fees)] }))
  assert.deepEqual(codesFor(200_000), [])
  assert.deepEqual(codesFor(200_001), ['FEES_DIFFER'])
  assert.deepEqual(codesFor(49_999), ['FEES_DIFFER'])
})

test('a score that jumps is found and stays visible for three days', async () => {
  const before = fresh(await savedCoin())
  const after = structuredClone(before)
  after.score.total = before.score.total - 20
  after.score.parts.usage.criteria[0].points = 0
  after.score.parts.usage.criteria[0].value = null
  const [warning] = check({ before: [before], after: [after] })
  assert.equal(warning.code, 'SCORE_JUMP')
  assert.match(warning.detail, /from \d+ to \d+.*fees/)

  const later = (hours) =>
    codes(
      check({
        before: [after],
        after: [after],
        previous: { checkedAt: NOW.toISOString(), coins: 1, warnings: [warning] },
        now: new Date(NOW.getTime() + hours * HOUR_MS),
      }),
    )
  assert.deepEqual(later(71), ['SCORE_JUMP'])
  assert.deepEqual(later(72), [])

  // Another formula is meant to give another score.
  assert.deepEqual(
    check({ before: [{ ...before, score: { ...before.score, formula: 0 } }], after: [after] }),
    [],
  )
  after.score.total = before.score.total - 19
  assert.deepEqual(check({ before: [before], after: [after] }), [])
})

test('a source that stops answering for many coins is found', async () => {
  const coin = await savedCoin()
  const coins = (old) =>
    Array.from({ length: 6 }, (_, index) => {
      const copy = fresh(coin, { id: `coin_${index}` })
      if (index < old) copy.figures.security.asOf = '2026-12-26T05:00:00.000Z'
      return copy
    })
  assert.deepEqual(check({ after: coins(2) }), [])
  const [warning] = check({ after: coins(3) })
  assert.deepEqual([warning.code, warning.coinId], ['SOURCE_SILENT', null])
  assert.match(warning.detail, /GoPlus.*3 of 6/)
})

test('a failed refresh is named, and an unchanged warning keeps its first date', async () => {
  const coin = fresh(await savedCoin())
  const [first] = check({ before: [coin], failedIds: [coin.id] })
  assert.deepEqual([first.code, first.coinName], ['REFRESH_FAILED', 'Acme Proofs'])
  const now = new Date(NOW.getTime() + 6 * HOUR_MS)
  const previous = { checkedAt: NOW.toISOString(), coins: 1, warnings: [first] }
  const [second] = check({ before: [coin], failedIds: [coin.id], previous, now })
  assert.equal(second.firstSeenAt, NOW.toISOString())
})

test('every refresh stores the result of the check, and Grok sees it', async (t) => {
  const { ctx, tokens, sources, advance } = createTestContext()
  const mcp = await connectMcp(ctx)
  t.after(() => mcp.close())
  const { coin } = await mcp.call(TOOL.saveCoin, coinInput())
  sources.defiLlama.feeTotals = [total(1_420_000)]
  await refreshAllCoins(ctx)
  assert.deepEqual((await ctx.store.getDataCheck()).warnings, [])

  sources.defiLlama.feeTotals = [total(90_000_000)]
  advance(6 * HOUR_MS)
  await refreshAllCoins(ctx)
  const stored = await ctx.store.getDataCheck()
  assert.deepEqual([stored.coins, codes(stored.warnings)], [1, ['FEES_DIFFER']])
  const { dataWarnings } = await mcp.call(TOOL.listCoins, {})
  assert.deepEqual(dataWarnings, [{ coinId: coin.id, detail: stored.warnings[0].detail }])

  // Without the list the comparison is missing. That must be visible and break nothing.
  sources.defiLlama.listFeeTotals = async () => Promise.reject(new Error('status 500'))
  assert.deepEqual(await refreshAllCoins(ctx), { refreshed: 1, failed: 0 })
  assert.deepEqual(codes((await ctx.store.getDataCheck()).warnings), ['CHECK_INCOMPLETE'])
  assert.ok(tokens[ACME])
})
