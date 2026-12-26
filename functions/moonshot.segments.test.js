/** Small caps and mid caps: two searches that must not disturb each other. */
import assert from 'node:assert/strict'
import test from 'node:test'

import { markCoin, refreshAllCoins, saveNote } from './lib/domain/moonshot/coins.js'
import { MOONSHOT_TOOLS as TOOL } from './lib/mcp/constants.js'
import {
  ACME,
  coinInput,
  connectMcp,
  COPY,
  createTestContext,
  OTHER,
  otherCoinInput,
  searchInput,
} from './moonshot.testkit.js'

const MID = { segment: 'MID_CAP' }
const SMALL = { segment: 'SMALL_CAP' }

async function setup(t) {
  const environment = createTestContext()
  const mcp = await connectMcp(environment.ctx)
  t.after(() => mcp.close())
  const setCap = (marketCapUsd, address = ACME) =>
    Object.assign(environment.tokens[address].market, {
      marketCapUsd,
      fdvUsd: null,
      liquidityUsd: 3_000_000,
    })
  return {
    ...environment,
    mcp,
    setCap,
    save: (input = coinInput()) => mcp.call(TOOL.saveCoin, input),
    list: (input) => mcp.call(TOOL.listCoins, input),
  }
}

test('a new coin must have the size of its group', async (t) => {
  const { mcp, save, setCap, ctx } = await setup(t)
  const refused = async (input, reason) =>
    assert.match(await mcp.callError(TOOL.saveCoin, coinInput(input)), reason)
  setCap(100_000_000)
  await refused({}, /VALIDATION.*100,000,000 USD.*small caps.*TOO_LARGE/)
  setCap(99_999_999)
  await refused(MID, /VALIDATION.*mid caps.*TOO_SMALL/)
  setCap(1_000_000_000)
  await refused(MID, /TOO_LARGE/)
  setCap(null)
  await refused(MID, /No source knows the market cap/)
  assert.deepEqual(await ctx.store.listCoins(), [])

  setCap(100_000_000)
  const { coin } = await save(coinInput(MID))
  assert.equal(coin.segment, 'MID_CAP')
})

test('CoinMarketCap can name the size when DEX Screener does not', async (t) => {
  const { save, setCap, tokens } = await setup(t)
  setCap(null)
  tokens[ACME].coinMarketCap = { marketCapUsd: 300_000_000, selfReportedMarketCapUsd: null }
  assert.equal((await save(coinInput(MID))).coin.segment, 'MID_CAP')
})

test('a coin moves only when it is clearly larger or smaller', async (t) => {
  const { save, setCap, ctx, tokens, advance } = await setup(t)
  const { id } = (await save()).coin
  await markCoin(ctx, { coinId: id, mark: 'FAVORITE' })
  await saveNote(ctx, 'app', { coinId: id, text: 'Mine', baseVersion: 0 })
  const segmentAt = async (marketCapUsd) => {
    setCap(marketCapUsd)
    await refreshAllCoins(ctx)
    return (await ctx.store.getCoin(id)).segment
  }
  assert.equal(await segmentAt(119_999_999), 'SMALL_CAP')
  assert.equal(await segmentAt(120_000_000), 'MID_CAP')
  assert.equal(await segmentAt(80_000_000), 'MID_CAP')
  assert.equal(await segmentAt(null), 'MID_CAP')
  assert.equal(await segmentAt(2_000_000_000), 'MID_CAP')
  const moved = await ctx.store.getCoin(id)
  assert.deepEqual([moved.mark, moved.note.text], ['FAVORITE', 'Mine'])
  assert.equal(ctx.store.scores().at(-1).segment, 'MID_CAP')
  assert.equal(await segmentAt(79_999_999), 'SMALL_CAP')

  // Nobody knows which market cap is right, so the coin stays.
  tokens[ACME].coinMarketCap = { marketCapUsd: 20_000_000, selfReportedMarketCapUsd: null }
  advance(24 * 60 * 60 * 1000)
  assert.equal(await segmentAt(300_000_000), 'SMALL_CAP')
})

test('a move is no warning about the score', async (t) => {
  const { save, setCap, ctx } = await setup(t)
  await save()
  setCap(300_000_000)
  await refreshAllCoins(ctx)
  assert.deepEqual((await ctx.store.getDataCheck()).warnings, [])
})

test('mid caps have to show more', async (t) => {
  const { save, setCap, tokens } = await setup(t)
  setCap(300_000_000)
  // A listed coin stays when it gets weaker.
  await save(coinInput(MID))
  const { usage } = tokens[ACME]
  tokens[ACME].usage = { ...usage, fees: { last7dUsd: 25_000, last30dUsd: 99_999 } }
  assert.deepEqual((await save(coinInput(MID))).coin.openPoints, ['LITTLE_USAGE', 'LOW_SCORE'])
  tokens[ACME].usage = { ...usage, fees: { last7dUsd: 25_000, last30dUsd: 100_000 } }
  assert.deepEqual((await save(coinInput(MID))).coin.openPoints, ['LOW_SCORE'])
  tokens[ACME].market.liquidityUsd = 499_999
  assert.deepEqual((await save(coinInput(MID))).coin.score.exclusions, ['LOW_LIQUIDITY'])
})

test('a search sees and changes only its own coins', async (t) => {
  const { mcp, save, setCap, list, ctx } = await setup(t)
  setCap(300_000_000)
  const mid = (await save(coinInput(MID))).coin
  const small = (await save(otherCoinInput())).coin
  const [forSmall, forMid] = [await list(SMALL), await list(MID)]
  assert.deepEqual(
    [forSmall, forMid].map(({ coins }) => coins.map(({ id }) => id)),
    [[small.id], [mid.id]],
  )
  assert.deepEqual(forSmall.coinsOfOtherSegments, [
    { name: 'Acme Proofs', chain: 'base', contractAddress: ACME },
  ])
  const message = await mcp.callError(TOOL.saveCoin, coinInput({ ...SMALL, thesis: 'Mine now' }))
  assert.match(message, /CONFLICT.*belongs to the mid caps/)
  assert.notEqual((await ctx.store.getCoin(mid.id)).thesis, 'Mine now')

  await markCoin(ctx, { coinId: mid.id, mark: 'HIDDEN' })
  assert.match(await mcp.callError(TOOL.saveCoin, coinInput(SMALL)), /FORBIDDEN/)
})

test('reports, rejections and candidates stay with their search', async (t) => {
  const { mcp, list, advance } = await setup(t)
  const reject = (code, contractAddress) => ({
    ...searchInput().rejected[0],
    code,
    tokens: [{ name: code, chain: 'base', contractAddress }],
  })
  const candidate = (name, digit) => ({
    name,
    chain: 'base',
    contractAddress: `0x${digit.repeat(40)}`,
    reason: 'No time.',
  })
  await mcp.call(
    TOOL.finishSearch,
    searchInput({
      summary: 'Small',
      rejected: [reject('TOO_LARGE', ACME), reject('CONFIRMED_SCAM', COPY)],
      openCandidates: [candidate('Small candidate', '5')],
    }),
  )
  advance(1000)
  await mcp.call(
    TOOL.finishSearch,
    searchInput({
      ...MID,
      summary: 'Mid',
      rejected: [reject('TOO_SMALL', OTHER)],
      openCandidates: [candidate('Mid candidate', '6')],
    }),
  )
  const view = ({ lastSearches, rejectedTokens, openCandidates }) => [
    lastSearches.map(({ summary }) => summary),
    rejectedTokens.map(({ code }) => code),
    openCandidates.map(({ name }) => name),
  ]
  assert.deepEqual(view(await list(MID)), [
    ['Mid'],
    ['TOO_SMALL', 'CONFIRMED_SCAM'],
    ['Mid candidate'],
  ])
  assert.deepEqual(view(await list(SMALL)), [
    ['Small'],
    ['TOO_LARGE', 'CONFIRMED_SCAM'],
    ['Small candidate'],
  ])
})

test('coins and reports without a group are small caps', async (t) => {
  const { mcp, save, list, ctx, setCap } = await setup(t)
  const { id } = (await save()).coin
  await mcp.call(TOOL.finishSearch, searchInput())
  await ctx.store.changeCoin(id, [], (stored) => {
    delete stored.segment
    return { coin: stored, result: null }
  })
  const [search] = await ctx.store.listSearches(1)
  delete search.segment
  await ctx.store.saveSearch(search)
  const small = await list()
  assert.deepEqual([small.coins.length, small.lastSearches.length], [1, 1])
  const mid = await list(MID)
  assert.deepEqual([mid.coins.length, mid.lastSearches.length], [0, 0])

  // The next refresh sorts out coins that are large already.
  setCap(400_000_000)
  await refreshAllCoins(ctx)
  assert.equal((await list(MID)).coins.length, 1)
})
