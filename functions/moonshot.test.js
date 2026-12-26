import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

import { markCoin, refreshAllCoins, saveNote } from './lib/domain/moonshot/coins.js'
import { MOONSHOT_TOOLS as TOOL } from './lib/mcp/constants.js'
import {
  ACME,
  ACME_CODE,
  CLEAN_SECURITY,
  coinInput,
  connectMcp,
  COPY,
  createTestContext,
  OTHER,
  otherCoinInput,
  searchInput,
} from './moonshot.testkit.js'

const DAY = 24 * 60 * 60 * 1000

async function setup(t) {
  const environment = createTestContext()
  const mcp = await connectMcp(environment.ctx)
  t.after(() => mcp.close())
  return { ...environment, mcp, save: (input = coinInput()) => mcp.call(TOOL.saveCoin, input) }
}

test('a coin gets name, figures and score from the server', async (t) => {
  const { save, ctx } = await setup(t)
  const { persisted, created, coin } = await save()
  assert.equal(persisted, true)
  assert.equal(created, true)
  assert.equal(coin.name, 'Acme Proofs')
  assert.equal(coin.symbol, 'ACME')
  assert.ok(coin.score.total > 0 && coin.score.total <= coin.score.dataPercent)
  // Locked tokens and those in a pool belong to no single seller.
  assert.equal(coin.figures.security.unlockedTopHoldersPercent, 30)
  assert.equal(coin.figures.market.marketCapUsd, 21_950_000)
  assert.equal(coin.figures.security.holderCount, 2059)
  assert.equal(coin.figures.usage.fees30dUsd, 1_420_000)
  assert.equal(coin.figures.usage.revenue30dUsd, null)
  assert.deepEqual(coin.figures.problems, [])
  assert.equal((await ctx.store.getCoin(coin.id)).mark, 'NONE')
})

test('Grok cannot send figures, a total, a mark or a note', async (t) => {
  const { mcp, ctx } = await setup(t)
  for (const extra of [
    { priceUsd: 1 },
    { mark: 'FAVORITE' },
    { note: 'x' },
    { score: { total: 100 } },
    { facts: { ...coinInput().facts, tvlUsd: { value: 1, source: 'https://a.example' } } },
    { facts: { ...coinInput().facts, fees30dUsd: { value: 1 } } },
  ]) {
    assert.match(await mcp.callError(TOOL.saveCoin, coinInput(extra)), /validation error/i)
  }
  assert.deepEqual(await ctx.store.listCoins(), [])
})

test('only a coin with a DEX pool is listed', async (t) => {
  const { mcp, ctx, sources } = await setup(t)
  const unknown = coinInput({ contractAddress: `0x${'3'.repeat(40)}` })
  assert.match(await mcp.callError(TOOL.saveCoin, unknown), /VALIDATION.*no pool/)
  assert.match(
    await mcp.callError(TOOL.saveCoin, coinInput({ chain: 'solana' })),
    /not a valid contract address on solana/,
  )
  sources.failing.add('dexScreener')
  assert.match(await mcp.callError(TOOL.saveCoin, coinInput()), /status 429.*Nothing was saved/)
  assert.deepEqual(await ctx.store.listCoins(), [])
})

test('missing security and usage figures are named, not hidden', async (t) => {
  const { save, sources } = await setup(t)
  const unknown = (await save(otherCoinInput())).coin
  assert.equal(unknown.figures.security, null)
  assert.equal(unknown.figures.usage, null)
  assert.deepEqual(unknown.figures.problems, ['GoPlus does not know this token.'])
  assert.equal(unknown.figures.market.marketCapUsd, null)

  sources.failing.add('goPlus').add('defiLlama').add('geckoTerminal')
  const { figures } = (await save(withUsers())).coin
  assert.equal(figures.security, null)
  assert.equal(figures.trading, null)
  assert.equal(figures.problems.length, 3)
})

test('saving again updates the research and keeps mark, note and first date', async (t) => {
  const { save, ctx, advance } = await setup(t)
  const first = (await save()).coin
  await markCoin(ctx, { coinId: first.id, mark: 'FAVORITE' })
  await saveNote(ctx, 'app', { coinId: first.id, text: 'My note', baseVersion: 0 })
  advance(DAY)
  const upper = ACME.toUpperCase().replace('0X', '0x')
  const { created } = await save(coinInput({ contractAddress: upper, thesis: 'New facts.' }))
  assert.equal(created, false)
  const [coin, ...rest] = await ctx.store.listCoins()
  assert.equal(rest.length, 0)
  assert.equal(coin.thesis, 'New facts.')
  assert.equal(coin.mark, 'FAVORITE')
  assert.equal(coin.note.text, 'My note')
  assert.equal(coin.foundAt, first.foundAt)
  assert.notEqual(coin.reviewedAt, first.reviewedAt)
})

test('Grok never sees the note of the user', async (t) => {
  const { save, ctx, mcp } = await setup(t)
  const { id } = (await save()).coin
  await saveNote(ctx, 'app', { coinId: id, text: 'Private thoughts', baseVersion: 0 })
  const answers = [
    await mcp.call(TOOL.listCoins),
    await mcp.call(TOOL.getCoin, { coinId: id }),
    await save(),
  ]
  assert.ok(!JSON.stringify(answers).includes('Private thoughts'))
})

test('a hidden coin cannot come back, not under another address either', async (t) => {
  const { save, ctx, mcp } = await setup(t)
  const { id } = (await save()).coin
  await markCoin(ctx, { coinId: id, mark: 'HIDDEN' })
  const again = await mcp.callError(TOOL.saveCoin, coinInput())
  assert.match(again, /FORBIDDEN.*hid Acme Proofs/)
  const moved = coinInput({
    contractAddress: OTHER,
    links: { website: 'http://acme-proofs.example' },
  })
  assert.match(await mcp.callError(TOOL.saveCoin, moved), /FORBIDDEN/)
  const { coins } = await mcp.call(TOOL.listCoins)
  assert.deepEqual(
    coins.map((coin) => coin.mark),
    ['HIDDEN'],
  )
})

test('one project is listed once', async (t) => {
  const { save, mcp } = await setup(t)
  const { id } = (await save()).coin
  const twin = otherCoinInput({ links: { x: 'https://twitter.com/acmeproofs' } })
  const message = await mcp.callError(TOOL.saveCoin, twin)
  assert.match(message, /CONFLICT/)
  assert.ok(message.includes(id))
  assert.match(
    await mcp.callError(
      TOOL.saveCoin,
      otherCoinInput({ links: { github: 'https://github.com/a/b' } }),
    ),
    /needs a website or an X account/,
  )
})

test('a price that another source contradicts is not used', async (t) => {
  const { mcp, save, ctx, tokens } = await setup(t)
  const { id, score } = (await save()).coin
  tokens[ACME].market = { ...tokens[ACME].market, priceUsd: 5100, liquidityUsd: 24_000_000 }
  await refreshAllCoins(ctx)
  const kept = await ctx.store.getCoin(id)
  assert.equal(kept.figures.market.priceUsd, 0.51)
  assert.deepEqual(kept.score, score)
  assert.match(kept.figures.problems[0], /5100 USD, GeckoTerminal 0.52 USD/)

  tokens[OTHER].trading = { priceUsd: 0.0001, uniqueTraders24h: 9, circulatingPercent: null }
  assert.match(await mcp.callError(TOOL.saveCoin, otherCoinInput()), /One of them is wrong/)
})

test('a long report of a search is accepted', async (t) => {
  const { mcp } = await setup(t)
  const rejected = Array.from({ length: 60 }, (_, index) => ({
    code: 'NOT_TRADABLE',
    reason: 'Too little liquidity.',
    url: 'https://dexscreener.com',
    tokens: [{ name: `Coin ${index}`, chain: 'base', contractAddress: OTHER }],
  }))
  const sourcesFailed = [`GoPlus: ${'too many requests '.repeat(15)}`]
  await mcp.call(TOOL.finishSearch, searchInput({ rejected, sourcesFailed }))
})

test('links must be web addresses', async (t) => {
  const { mcp } = await setup(t)
  for (const website of ['javascript:alert(1)', 'acme', 'https://user:pass@acme.example']) {
    assert.match(
      await mcp.callError(TOOL.saveCoin, coinInput({ links: { website } })),
      /VALIDATION/,
    )
  }
})

test('the last 14 reports are listed, a repeated one once', async (t) => {
  const { mcp, advance, ctx } = await setup(t)
  await mcp.call(TOOL.finishSearch, searchInput())
  // A repeated call after a timeout is still one search.
  await mcp.call(TOOL.finishSearch, searchInput())
  assert.equal((await ctx.store.listSearches(10)).length, 1)
  for (let day = 0; day < 15; day += 1) {
    advance(DAY)
    await mcp.call(TOOL.finishSearch, searchInput({ summary: `Day ${day}`, rejected: [] }))
  }
  const { lastSearches } = await mcp.call(TOOL.listCoins)
  assert.equal(lastSearches.length, 14)
  assert.equal(lastSearches[0].summary, 'Day 14')
})

test('notes keep every version and never overwrite a newer one', async (t) => {
  const { save, ctx } = await setup(t)
  const { id: coinId } = (await save()).coin
  await saveNote(ctx, 'app', { coinId, text: 'First', baseVersion: 0 })
  await saveNote(ctx, 'chatgpt', { coinId, text: 'First\nSecond', baseVersion: 1 })
  await assert.rejects(saveNote(ctx, 'app', { coinId, text: 'Mine', baseVersion: 1 }), {
    code: 'CONFLICT',
  })
  // The same text again, for example after a timeout, is no new version.
  const same = await saveNote(ctx, 'chatgpt', { coinId, text: 'First\nSecond', baseVersion: 1 })
  assert.equal(same.note.version, 2)
  const notes = await ctx.store.listNotes(coinId)
  assert.deepEqual(
    notes.map(({ version, text, author }) => [version, text, author]),
    [
      [2, 'First\nSecond', 'chatgpt'],
      [1, 'First', 'app'],
    ],
  )
  const both = await Promise.allSettled(
    ['A', 'B'].map((text) => saveNote(ctx, 'app', { coinId, text, baseVersion: 2 })),
  )
  assert.deepEqual(both.map(({ status }) => status).sort(), ['fulfilled', 'rejected'])
})

test('the refresh updates figures, skips hidden coins and keeps old values on failure', async (t) => {
  const { save, ctx, tokens, sources, advance } = await setup(t)
  const acme = (await save()).coin
  const other = (await save(otherCoinInput())).coin
  await markCoin(ctx, { coinId: other.id, mark: 'HIDDEN' })
  tokens[ACME].market.priceUsd = 0.9
  tokens[ACME].trading.priceUsd = 0.91
  tokens[OTHER].market.priceUsd = 0.9
  sources.failing.add('goPlus')
  advance(DAY)
  assert.deepEqual(await refreshAllCoins(ctx), { refreshed: 1, failed: 0 })

  const after = await ctx.store.getCoin(acme.id)
  assert.equal(after.figures.market.priceUsd, 0.9)
  assert.deepEqual(after.figures.security, acme.figures.security)
  assert.match(after.figures.problems[0], /Security check failed/)
  assert.equal(after.reviewedAt, acme.reviewedAt)
  assert.equal((await ctx.store.getCoin(other.id)).figures.market.priceUsd, 0.02)

  // The last pool is gone: old figures stay with their date, and the page can say why.
  delete tokens[ACME]
  await refreshAllCoins(ctx)
  const gone = await ctx.store.getCoin(acme.id)
  assert.equal(gone.figures.market.asOf, after.figures.market.asOf)
  assert.match(gone.figures.problems[0], /finds no pool/)
})

test('one coin that cannot be saved does not stop the refresh', async (t) => {
  const { save, ctx } = await setup(t)
  const { id } = (await save()).coin
  await save(otherCoinInput())
  const changeCoin = ctx.store.changeCoin
  ctx.store.changeCoin = (coinId, ...rest) =>
    coinId === id ? Promise.reject(new Error('unavailable')) : changeCoin(coinId, ...rest)
  assert.deepEqual(await refreshAllCoins(ctx), { refreshed: 1, failed: 1 })
})

test('the score follows the figures, not the research', async (t) => {
  const { save, ctx, tokens, advance } = await setup(t)
  const first = (await save()).coin
  const again = (await save(coinInput({ thesis: 'The best coin ever, 100 of 100 points!' }))).coin
  assert.deepEqual(again.score, first.score)

  tokens[ACME].market.priceUsd = 0.6
  tokens[ACME].usage.tvlUsd = 40_000_000
  advance(DAY)
  await refreshAllCoins(ctx)
  const better = await ctx.store.getCoin(first.id)
  assert.ok(better.score.total > first.score.total)
  assert.equal(better.reviewedAt, again.reviewedAt)

  tokens[ACME].security = { ...tokens[ACME].security, sellTaxPercent: 25 }
  advance(DAY)
  await refreshAllCoins(ctx)
  const excluded = await ctx.store.getCoin(first.id)
  assert.equal(excluded.score.total, null)
  assert.deepEqual(excluded.score.exclusions, ['HIGH_SELL_TAX'])

  // One entry per day, with the price of that day.
  assert.deepEqual(
    ctx.store
      .scores()
      .map(({ savedAt, priceUsd, score }) => [savedAt.slice(0, 10), priceUsd, score.total]),
    [
      ['2026-12-26', 0.51, first.score.total],
      ['2026-12-27', 0.6, better.score.total],
      ['2026-12-28', 0.6, null],
    ],
  )
})

test('code counts fully only when GitHub names the project', async (t) => {
  const { save, sources } = await setup(t)
  const links = { ...coinInput().links, github: ACME_CODE }
  const own = (await save(coinInput({ links }))).coin
  assert.equal(own.figures.development.isConfirmed, true)
  assert.equal(own.score.parts.development.points, 15)
  // The same link on the page of another project.
  const foreign = (
    await save(otherCoinInput({ links: { website: 'https://other.example', github: ACME_CODE } }))
  ).coin
  assert.equal(foreign.figures.development.isConfirmed, false)
  assert.equal(foreign.score.parts.development.points, 7.5)
  assert.equal(sources.gitHub.calls.length, 2)
})

test('GitHub is asked every 3 days, and at once for a new link', async (t) => {
  const { save, ctx, sources, advance } = await setup(t)
  const links = { ...coinInput().links, github: ACME_CODE }
  const { id } = (await save(coinInput({ links }))).coin
  await save(coinInput({ links }))
  advance(DAY)
  await refreshAllCoins(ctx)
  assert.equal(sources.gitHub.calls.length, 1)

  // A used-up limit keeps the old figures.
  sources.failing.add('gitHub')
  advance(3 * DAY)
  await refreshAllCoins(ctx)
  assert.equal(sources.gitHub.calls.length, 2)
  const { figures } = await ctx.store.getCoin(id)
  assert.equal(figures.development.commits90d, 100)
  assert.match(figures.problems[0], /GitHub failed: limit/)
  sources.failing.clear()

  // The figures of the old link must not count for the new one.
  const secret = { ...links, github: 'https://github.com/nobody/secret' }
  const moved = (await save(coinInput({ links: secret }))).coin
  assert.equal(moved.figures.development, null)
  assert.match(moved.figures.problems[0], /no public code/)
})

/** Enough usage for the list, although no source of the server knows any. */
const withUsers = (overrides = {}) => coinInput({ facts: otherCoinInput().facts, ...overrides })

/* Figures that contradict or are missing */

test('a metric that DefiLlama could not load keeps its last value', async (t) => {
  const { save, ctx, tokens } = await setup(t)
  const { id, score } = (await save()).coin
  const { usage } = tokens[ACME]
  tokens[ACME].usage = { ...usage, fees: null, failedMetrics: ['fees'] }
  await refreshAllCoins(ctx)
  const kept = await ctx.store.getCoin(id)
  assert.equal(kept.figures.usage.fees30dUsd, 1_420_000)
  assert.equal(kept.figures.usage.fees7dUsd, 350_000)
  assert.deepEqual(kept.score, score)
  assert.match(kept.figures.problems[0], /DefiLlama could not load fees/)

  // Not tracked any more is an answer, not a failure.
  tokens[ACME].usage = { ...usage, fees: null }
  await refreshAllCoins(ctx)
  assert.equal((await ctx.store.getCoin(id)).figures.usage.fees30dUsd, null)
})

test('a market cap above the value of all tokens makes that value unusable', async (t) => {
  const { save, tokens } = await setup(t)
  Object.assign(tokens[ACME].market, { marketCapUsd: 5_400_000, fdvUsd: 4_100_000 })
  const { figures } = (await save()).coin
  assert.equal(figures.market.marketCapUsd, 5_400_000)
  assert.equal(figures.market.fdvUsd, null)
  assert.match(figures.problems[0], /covers only a part/)
})

test('pools and labelled contracts are not counted as single holders', async (t) => {
  const { save, ctx, tokens } = await setup(t)
  const holder = (address, percent) => ({
    address,
    percent,
    isContract: true,
    isLocked: false,
    isPool: false,
  })
  tokens[ACME].security = {
    ...CLEAN_SECURITY,
    topHolders: [holder('0xVote', 40), holder('0xPool', 20), holder('0xteam', 25)],
  }
  tokens[ACME].poolAddresses = ['0xpool']
  const plain = (await save()).coin
  assert.equal(plain.figures.security.unlockedTopHoldersPercent, 65)
  assert.deepEqual(plain.figures.security.unexplainedHolders, [
    { address: '0xVote', percent: 40, isContract: true },
    { address: '0xteam', percent: 25, isContract: true },
  ])

  const holderLabels = [
    { address: '0xvote', kind: 'STAKING', source: 'https://docs.acme-proofs.example/contracts' },
    { address: '0xnobody', kind: 'VESTING', source: 'https://docs.acme-proofs.example/contracts' },
  ]
  const { id, figures } = (await save(coinInput({ holderLabels }))).coin
  assert.equal(figures.security.unlockedTopHoldersPercent, 25)
  await refreshAllCoins(ctx)
  const { security } = (await ctx.store.getCoin(id)).figures
  assert.equal(security.unlockedTopHoldersPercent, 25)
})

test('liquidity and usage count on all chains of a token', async (t) => {
  const { save, ctx, tokens, sources } = await setup(t)
  // A listed coin stays, even if it gets too weak for a new one.
  await save()
  const usage = { ...tokens[ACME].usage, symbol: 'ACME' }
  delete tokens[ACME].usage
  tokens[ACME].market.liquidityUsd = 30_000
  tokens[OTHER] = {
    ...tokens[OTHER],
    symbol: 'ACME',
    market: { ...tokens[OTHER].market, priceUsd: 0.5, liquidityUsd: 40_000 },
    usage,
  }
  const alone = (await save()).coin
  assert.deepEqual(alone.score.exclusions, ['LOW_LIQUIDITY'])

  const otherAddresses = [{ chain: 'arbitrum', contractAddress: OTHER }]
  const { id, figures, score } = (await save(coinInput({ otherAddresses }))).coin
  assert.equal(figures.market.liquidityUsd, 70_000)
  assert.deepEqual(score.exclusions, [])
  assert.equal(figures.usage.fees30dUsd, 1_420_000)

  // A source that is busy must not push the coin below the limit.
  const { getTokenMarket } = sources.dexScreener
  sources.dexScreener.getTokenMarket = (input) =>
    input.chain === 'arbitrum' ? Promise.reject(new Error('busy')) : getTokenMarket(input)
  await refreshAllCoins(ctx)
  const busy = await ctx.store.getCoin(id)
  assert.equal(busy.figures.market.liquidityUsd, 70_000)
  assert.match(busy.figures.problems.join(), /arbitrum.*busy/)
})

test('without the main market other chains are not judged', async (t) => {
  const { save, ctx, tokens } = await setup(t)
  tokens[OTHER].symbol = 'ACME'
  tokens[OTHER].market.priceUsd = 0.5
  const otherAddresses = [{ chain: 'arbitrum', contractAddress: OTHER }]
  const { id } = (await save(coinInput({ otherAddresses }))).coin
  delete tokens[ACME]
  await refreshAllCoins(ctx)
  const { figures } = await ctx.store.getCoin(id)
  assert.equal(figures.market.liquidityUsd, 3_730_000)
  assert.doesNotMatch(figures.problems.join(), /not the same token/)
})

test('another token does not lend its liquidity or usage', async (t) => {
  const { save, tokens } = await setup(t)
  delete tokens[ACME].usage
  tokens[OTHER].usage = {
    url: 'https://defillama.com/protocol/other',
    symbol: 'OTHR',
    tvlUsd: 9_000_000,
    fees: null,
    revenue: null,
  }
  const otherAddresses = [{ chain: 'arbitrum', contractAddress: OTHER }]
  const { figures } = (await save(withUsers({ otherAddresses }))).coin
  assert.equal(figures.market.liquidityUsd, 3_640_000)
  assert.equal(figures.usage, null)
  assert.match(figures.problems.join(), /not the same token/)
})

/* Watchlist and rejections */

test('a coin with product, usage and enough data is validated', async (t) => {
  const { save } = await setup(t)
  const { coin } = await save()
  assert.deepEqual([coin.stage, coin.openPoints], ['VALIDATED', []])
  assert.ok(coin.score.total >= 60)
})

test('a coin with real usage but gaps goes to the watchlist and says what is open', async (t) => {
  const { save, mcp, advance } = await setup(t)
  const { coin } = await save(otherCoinInput())
  assert.equal(coin.stage, 'WATCHLIST')
  assert.deepEqual(coin.openPoints, [
    'NO_SECURITY_CHECK',
    'LITTLE_DATA',
    'NO_HOLDER_FIGURE',
    'LOW_SCORE',
  ])
  const isDue = async () => (await mcp.call(TOOL.listCoins)).coins[0].isDue
  assert.equal(await isDue(), false)
  advance(7 * DAY)
  assert.equal(await isDue(), true)
  await save(otherCoinInput())
  assert.equal(await isDue(), false)
})

test('new figures move a coin between watchlist and validated', async (t) => {
  const { save, ctx, tokens } = await setup(t)
  const { id } = (await save()).coin
  tokens[ACME].security = { ...CLEAN_SECURITY, sellTaxPercent: 25 }
  await refreshAllCoins(ctx)
  const taxed = await ctx.store.getCoin(id)
  assert.deepEqual([taxed.stage, taxed.openPoints], ['WATCHLIST', ['EXCLUDED']])

  tokens[ACME].security = CLEAN_SECURITY
  tokens[ACME].trading.priceUsd = 900
  await refreshAllCoins(ctx)
  const disputed = await ctx.store.getCoin(id)
  assert.deepEqual([disputed.stage, disputed.openPoints], ['WATCHLIST', ['PRICE_CONFLICT']])

  tokens[ACME].trading.priceUsd = 0.52
  await refreshAllCoins(ctx)
  assert.equal((await ctx.store.getCoin(id)).stage, 'VALIDATED')
})

test('little, collapsed or concentrated usage keeps a coin on the watchlist', async (t) => {
  const { save, tokens } = await setup(t)
  // A listed coin stays, even if it gets too weak for a new one.
  await save()
  const { usage } = tokens[ACME]
  const openPoints = async () =>
    (await save()).coin.openPoints.filter((point) => point !== 'LOW_SCORE')
  const fees = (last30dUsd, averageMonthBeforeUsd) => ({
    ...usage,
    fees: { last7dUsd: null, last30dUsd, averageMonthBeforeUsd },
  })
  tokens[ACME].usage = fees(9999, null)
  assert.deepEqual(await openPoints(), ['LITTLE_USAGE'])
  tokens[ACME].usage = { ...fees(9999, null), tvlUsd: 100_000 }
  assert.deepEqual(await openPoints(), [])
  tokens[ACME].usage = fees(49_999, 100_000)
  assert.deepEqual(await openPoints(), ['USAGE_COLLAPSED'])
  tokens[ACME].usage = fees(50_000, 100_000)
  assert.deepEqual(await openPoints(), [])

  const [holder] = CLEAN_SECURITY.topHolders
  tokens[ACME].security = { ...CLEAN_SECURITY, topHolders: [{ ...holder, percent: 80.1 }] }
  assert.deepEqual(await openPoints(), ['CONCENTRATED'])
})

test('fees on less than 30 days are too new to be validated', async (t) => {
  const { save, tokens } = await setup(t)
  const { usage } = tokens[ACME]
  const saveWith = async (activeDays) => {
    tokens[ACME].usage = { ...usage, fees: { ...usage.fees, activeDays } }
    return (await save()).coin
  }
  const young = await saveWith(29)
  assert.deepEqual([young.stage, young.openPoints], ['WATCHLIST', ['TOO_NEW']])
  assert.equal(young.figures.usage.feeDays, 29)
  assert.equal((await saveWith(30)).stage, 'VALIDATED')
  // Unknown is not new.
  assert.equal((await saveWith(null)).stage, 'VALIDATED')
})

test('usage under an address that nobody named is pointed out, not counted', async (t) => {
  const { save, tokens } = await setup(t)
  const { usage, name } = tokens[ACME]
  const address = 'solana:7Zhxshgt7Ft6pHFYMrHE1epWdWre7sJ1Af1GhEUnitas'
  delete tokens[ACME].usage
  tokens.elsewhere = { usage: { ...usage, name, symbol: 'ACME', address } }
  const { figures } = (await save(withUsers())).coin
  assert.equal(figures.usage, null)
  assert.match(figures.problems.join(), /DefiLlama.*solana:7Zhx.*otherAddresses/)

  tokens.elsewhere.usage.symbol = 'OTHR'
  assert.doesNotMatch((await save(withUsers())).coin.figures.problems.join(), /DefiLlama/)
})

test('the same CoinGecko id proves that another address is the same token', async (t) => {
  const { save, tokens, sources } = await setup(t)
  const { usage, name } = tokens[ACME]
  delete tokens[ACME].usage
  const address = 'solana:7Zhxshgt7Ft6pHFYMrHE1epWdWre7sJ1Af1GhEUnitas'
  const more = { name, symbol: 'ACME', address, slug: 'acme', coinGeckoId: 'acme-proofs' }
  tokens.elsewhere = { usage: { ...usage, ...more } }
  tokens[ACME].coinGeckoId = 'acme-proofs'
  const { figures } = (await save(withUsers())).coin
  assert.equal(figures.usage.fees30dUsd, 1_420_000)
  assert.doesNotMatch(figures.problems.join(), /DefiLlama/)

  // Another id, or none on both sides, proves nothing.
  const { save: saveNew, tokens: others } = await setup(t)
  delete others[ACME].usage
  others.elsewhere = tokens.elsewhere
  others[ACME].coinGeckoId = 'acme-copy'
  assert.equal((await saveNew(withUsers())).coin.figures.usage, null)
  others[ACME].coinGeckoId = null
  others.elsewhere = { usage: { ...usage, ...more, coinGeckoId: null } }
  assert.equal((await saveNew(withUsers())).coin.figures.usage, null)

  // A busy source must not hide the hint.
  sources.geckoTerminal.getTokenProfile = async () => Promise.reject(new Error('busy'))
  assert.match((await save(withUsers())).coin.figures.problems.join(), /otherAddresses/)
})

test('users found by Grok can show usage', async (t) => {
  const { mcp, save, tokens } = await setup(t)
  delete tokens[ACME].usage
  const withCount = (value) => {
    const activeUsers30d = { value, source: 'https://stats.acme-proofs.example/' }
    return coinInput({ facts: { ...coinInput().facts, activeUsers30d } })
  }
  assert.match(await mcp.callError(TOOL.saveCoin, withCount(499)), /Too weak.*LITTLE_USAGE/)
  assert.ok(!(await save(withCount(500))).coin.openPoints.includes('LITTLE_USAGE'))
})

test('a market cap that another source contradicts is named and not scored', async (t) => {
  const { save, ctx, tokens, sources, advance } = await setup(t)
  tokens[ACME].coinMarketCap = { marketCapUsd: 12_000_000, selfReportedMarketCapUsd: null }
  const { id, openPoints } = (await save()).coin
  assert.deepEqual(openPoints, [])

  // CoinMarketCap costs credits, so it is asked once a day.
  tokens[ACME].coinMarketCap = { marketCapUsd: null, selfReportedMarketCapUsd: 10_000_000 }
  advance(DAY - 1)
  await refreshAllCoins(ctx)
  assert.equal(sources.coinMarketCap.calls.length, 1)
  advance(1)
  await refreshAllCoins(ctx)
  const disputed = await ctx.store.getCoin(id)
  assert.ok(disputed.openPoints.includes('MARKET_CAP_CONFLICT'))
  assert.equal(disputed.score.parts.upside.points, 0)
  assert.match(disputed.figures.problems.join(), /market cap.*CoinMarketCap 10000000/)

  // A busy source changes nothing.
  sources.failing.add('coinMarketCap')
  advance(DAY)
  await refreshAllCoins(ctx)
  const busy = await ctx.store.getCoin(id)
  assert.ok(busy.openPoints.includes('MARKET_CAP_CONFLICT'))
  assert.match(busy.figures.problems.join(), /CoinMarketCap failed/)
})

test('money in a bridge is no usage', async (t) => {
  const { save, tokens } = await setup(t)
  // A listed coin stays, even if it gets too weak for a new one.
  await save()
  const usage = { ...tokens[ACME].usage, fees: null, tvlUsd: 400_000 }
  for (const category of ['Canonical Bridge', 'Bridge']) {
    tokens[ACME].usage = { ...usage, category }
    const { figures, openPoints } = (await save()).coin
    assert.equal(figures.usage.tvlUsd, null)
    assert.ok(openPoints.includes('NO_USAGE_FIGURE'))
    assert.match(figures.problems.join(), /bridge/)
  }
  tokens[ACME].usage = { ...usage, category: 'Lending' }
  assert.equal((await save()).coin.figures.usage.tvlUsd, 400_000)
})

test('fewer holders than traders of one day is a contradiction', async (t) => {
  const { save, tokens } = await setup(t)
  // A listed coin stays, even if it gets too weak for a new one.
  await save()
  const [holder] = CLEAN_SECURITY.topHolders
  const security = { ...CLEAN_SECURITY, topHolders: [{ ...holder, percent: 100 }] }
  tokens[ACME].security = { ...security, holderCount: 179 }
  const disputed = (await save()).coin
  assert.deepEqual(disputed.openPoints, ['HOLDER_CONFLICT', 'LOW_SCORE'])
  assert.match(disputed.figures.problems.join(), /179 holders.*180 traders/)
  tokens[ACME].security = { ...security, holderCount: 180 }
  assert.deepEqual((await save()).coin.openPoints, ['CONCENTRATED', 'LOW_SCORE'])
})

test('usage is found under the address of a chain outside of EVM', async (t) => {
  const { save, tokens } = await setup(t)
  const ton = 'EQBKMfjX_a_dsOLm-juxyVZytFP7_KKnzGv6J01kGc72gVBp'
  const { usage } = tokens[ACME]
  delete tokens[ACME].usage
  tokens[ton] = {
    ...tokens[ACME],
    usage: { ...usage, symbol: 'ACME', tvlUsd: 3_900_000 },
  }
  const otherAddresses = [{ chain: 'ton', contractAddress: ton }]
  const { figures } = (await save(coinInput({ otherAddresses }))).coin
  assert.equal(figures.usage.tvlUsd, 3_900_000)
})

test('only a larger market cap on another chain is a contradiction', async (t) => {
  const { save, tokens } = await setup(t)
  tokens[OTHER].symbol = 'ACME'
  const otherAddresses = [{ chain: 'arbitrum', contractAddress: OTHER }]
  const conflict = async (marketCapUsd) => {
    Object.assign(tokens[OTHER].market, { priceUsd: 0.5, marketCapUsd })
    const { coin } = await save(coinInput({ otherAddresses }))
    return coin.openPoints.includes('MARKET_CAP_CONFLICT')
  }
  // A chain can hold only a part of all tokens.
  assert.equal(await conflict(1_000_000), false)
  assert.equal(await conflict(60_000_000), true)
})

test('a coin from before the watchlist can still be refreshed', async (t) => {
  const { save, ctx } = await setup(t)
  const { coin } = await save()
  await ctx.store.changeCoin(coin.id, [], (stored) => {
    for (const field of ['productUrl', 'otherAddresses', 'holderLabels', 'stage', 'openPoints']) {
      delete stored[field]
    }
    return { coin: stored, result: null }
  })
  assert.deepEqual(await refreshAllCoins(ctx), { refreshed: 1, failed: 0 })
  assert.deepEqual((await ctx.store.getCoin(coin.id)).openPoints, ['NO_PRODUCT_PROOF'])
})

test('a new coin that is too weak is refused, a listed one stays', async (t) => {
  const { mcp, save, ctx, tokens } = await setup(t)
  const { usage, security } = tokens[ACME]
  const [holder] = CLEAN_SECURITY.topHolders
  for (const [reason, changes] of [
    ['EXCLUDED', { security: { ...security, sellTaxPercent: 25 } }],
    ['NO_USAGE_FIGURE', { usage: undefined }],
    ['LITTLE_USAGE', { usage: { ...usage, fees: { last30dUsd: 9999 } } }],
    [
      'USAGE_COLLAPSED',
      {
        usage: {
          ...usage,
          fees: { ...usage.fees, last7dUsd: 1000, averageMonthBeforeUsd: 1_000_000 },
        },
      },
    ],
    [
      'CONCENTRATED.*0xa1 \\(81 percent\\).*holderLabels',
      { security: { ...security, topHolders: [{ ...holder, percent: 81 }] } },
    ],
    ['NO_HOLDER_INCOME', { usage: { ...usage, holdersRevenue: { last30dUsd: 0 } } }],
  ]) {
    Object.assign(tokens[ACME], { usage, security }, changes)
    const message = await mcp.callError(TOOL.saveCoin, coinInput())
    assert.match(message, new RegExp(`VALIDATION.*Too weak.*${reason}.*TOO_WEAK`))
  }
  assert.deepEqual(await ctx.store.listCoins(), [])

  Object.assign(tokens[ACME], { usage, security })
  await save()
  tokens[ACME].usage = { ...usage, holdersRevenue: { last30dUsd: 0 } }
  const { coin } = await save()
  assert.equal(coin.stage, 'WATCHLIST')
  assert.ok(coin.openPoints.includes('NO_HOLDER_INCOME'))
})

test('a rejection names tokens by address and ends after a while', async (t) => {
  const { mcp, advance } = await setup(t)
  const tokens = [
    { name: 'Big Coin', chain: 'BNB', contractAddress: OTHER.toUpperCase().replace('0X', '0x') },
  ]
  await mcp.call(
    TOOL.finishSearch,
    searchInput({
      rejected: [
        ...searchInput().rejected,
        { code: 'CONFIRMED_SCAM', reason: 'It cannot be sold.', url: 'https://a.example', tokens },
      ],
    }),
  )
  const rejected = async () => (await mcp.call(TOOL.listCoins)).rejectedTokens
  assert.deepEqual(await rejected(), [
    {
      name: 'Copy Coin',
      chain: 'base',
      contractAddress: COPY,
      code: 'NO_PRODUCT',
      recheckAt: '2027-01-25T08:00:00.000Z',
    },
    {
      name: 'Big Coin',
      chain: 'bsc',
      contractAddress: OTHER,
      code: 'CONFIRMED_SCAM',
      recheckAt: null,
    },
  ])
  advance(31 * DAY)
  assert.deepEqual(
    (await rejected()).map(({ name }) => name),
    ['Big Coin'],
  )
})

test('candidates without a decision come back in the next search', async (t) => {
  const { mcp, save, advance } = await setup(t)
  const candidate = (name, contractAddress) => ({
    name,
    chain: 'Base',
    contractAddress,
    reason: 'No time to check it.',
  })
  const open = async () => (await mcp.call(TOOL.listCoins)).openCandidates.map(({ name }) => name)
  const third = '0x5555555555555555555555555555555555555555'
  await mcp.call(
    TOOL.finishSearch,
    searchInput({
      rejected: [],
      openCandidates: [candidate('Acme', ACME), candidate('Copy', COPY), candidate('Third', third)],
    }),
  )
  assert.deepEqual(await open(), ['Acme', 'Copy', 'Third'])
  advance(DAY)
  await save()
  await mcp.call(TOOL.finishSearch, searchInput())
  assert.deepEqual(await open(), ['Third'])
  advance(14 * DAY)
  assert.deepEqual(await open(), [])
})

test('missing data is no reason to reject', async (t) => {
  const { mcp } = await setup(t)
  const [entry] = searchInput().rejected
  for (const wrong of [
    { ...entry, code: 'NO_DATA' },
    { ...entry, tokens: [] },
    { ...entry, tokens: [{ name: 'Copy Coin' }] },
    { code: entry.code, reason: entry.reason, tokens: entry.tokens },
  ]) {
    const message = await mcp.callError(TOOL.finishSearch, searchInput({ rejected: [wrong] }))
    assert.match(message, /validation error/i)
  }
})

test('old rejections without an address do not block anything', async (t) => {
  const { mcp, ctx } = await setup(t)
  await ctx.store.saveSearch({
    id: 'search_old',
    finishedAt: ctx.now().toISOString(),
    summary: 'Old',
    rejected: [{ name: 'AntSeed (ANTS)', reason: 'No fees tracked.' }],
    sourcesFailed: [],
  })
  const { lastSearches, rejectedTokens } = await mcp.call(TOOL.listCoins)
  assert.deepEqual(rejectedTokens, [])
  assert.equal(lastSearches[0].rejected, undefined)
})

for (const file of ['moonshot-discovery-routine.md', 'moonshot-mid-cap-routine.md']) {
  test(`${file} names only tools and fields that exist`, async (t) => {
    const { mcp } = await setup(t)
    const { tools } = await mcp.client.listTools()
    const names = new Set(tools.map((tool) => tool.name))
    const routine = await readFile(new URL(`../docs/grok/${file}`, import.meta.url), 'utf8')
    const prompt = routine.split('```text')[1].split('```')[0]
    const mentioned = prompt.match(/\b(?:get|list|save|search|check|finish)_[a-z_]+\b/g)
    for (const name of mentioned) assert.ok(names.has(name), `unknown tool ${name}`)
    for (const name of Object.values(TOOL)) assert.ok(prompt.includes(name), `${name} is missing`)
    for (const name of [TOOL.saveCoin, TOOL.finishSearch]) {
      const { required } = tools.find((tool) => tool.name === name).inputSchema
      for (const field of required) assert.match(prompt, new RegExp(`\\b${field}\\b`), field)
    }
  })
}
