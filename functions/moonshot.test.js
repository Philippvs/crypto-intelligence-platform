import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

import { markCoin, refreshAllCoins, saveNote } from './lib/domain/moonshot/coins.js'
import { MOONSHOT_TOOLS as TOOL } from './lib/mcp/constants.js'
import {
  ACME,
  ACME_CODE,
  coinInput,
  connectMcp,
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
  assert.equal(coin.figures.usage.fees30dUsd, 14_200)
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
  const { figures } = (await save()).coin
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
    name: `${index} ${'Several coins with the same reason, '.repeat(7)}`,
    reason: 'Too little liquidity.',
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

test('the next search knows what was rejected before', async (t) => {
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
  tokens[ACME].usage.fees = { last7dUsd: 200_000, last30dUsd: 800_000 }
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

test('the routine names only tools and fields that exist', async (t) => {
  const { mcp } = await setup(t)
  const { tools } = await mcp.client.listTools()
  const names = new Set(tools.map((tool) => tool.name))
  const routine = await readFile(
    new URL('../docs/grok/moonshot-discovery-routine.md', import.meta.url),
    'utf8',
  )
  const prompt = routine.split('```text')[1].split('```')[0]
  const mentioned = prompt.match(/\b(?:get|list|save|search|check|finish)_[a-z_]+\b/g)
  for (const name of mentioned) assert.ok(names.has(name), `unknown tool ${name}`)
  for (const name of Object.values(TOOL)) assert.ok(prompt.includes(name), `${name} is missing`)
  for (const name of [TOOL.saveCoin, TOOL.finishSearch]) {
    const { required } = tools.find((tool) => tool.name === name).inputSchema
    for (const field of required) assert.match(prompt, new RegExp(`\\b${field}\\b`), field)
  }
})
