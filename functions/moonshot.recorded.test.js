/**
 * Real answers of the sources for difficult coins, recorded with `scripts/record-sources.mjs`.
 * Invented data is cleaner than reality, so these tests run the real clients on real answers.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'

import { createDefiLlamaClient } from './lib/domain/defillama/client.js'
import { createDefiLlamaService } from './lib/domain/defillama/service.js'
import { createDexScreenerClient } from './lib/domain/dexscreener/client.js'
import { createDexScreenerService } from './lib/domain/dexscreener/service.js'
import { createGeckoTerminalClient } from './lib/domain/geckoterminal/client.js'
import { createGeckoTerminalService } from './lib/domain/geckoterminal/service.js'
import { createGoPlusClient } from './lib/domain/goplus/client.js'
import { createGoPlusService } from './lib/domain/goplus/service.js'
import { findWarnings } from './lib/domain/moonshot/dataCheck.js'
import { loadFigures } from './lib/domain/moonshot/figures.js'
import { scoreOf } from './lib/domain/moonshot/score.js'
import { stageOf } from './lib/domain/moonshot/stage.js'

const file = new URL('./fixtures/recorded-sources.json.gz', import.meta.url)
const { recordedAt, coins, answers } = JSON.parse(gunzipSync(readFileSync(file)))
const now = new Date(recordedAt)

const replay = async (input) => {
  const answer = answers[String(input)]
  assert.ok(answer, `Not recorded: ${input}. Record the answers again.`)
  const { status, body } = answer
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
}
const noWait = async () => {}
const sources = {
  dexScreener: createDexScreenerService({ client: createDexScreenerClient(replay) }),
  goPlus: createGoPlusService({ client: createGoPlusClient(replay, noWait) }),
  defiLlama: createDefiLlamaService({ client: createDefiLlamaClient(replay) }),
  geckoTerminal: createGeckoTerminalService({ client: createGeckoTerminalClient(replay, noWait) }),
  coinMarketCap: { getMarket: async () => ({ coins: [] }) },
  gitHub: { getActivity: async () => Promise.reject(new Error('not recorded')) },
}

async function rate(coin) {
  const listing = coin.coinMarketCap && { ...coin.coinMarketCap, asOf: recordedAt }
  const loaded = await loadFigures(sources, coin, null, now)
  const { figures } =
    listing === null
      ? loaded
      : await loadFigures(sources, coin, { ...loaded.figures, coinMarketCap: listing }, now)
  const rated = { ...coin, figures: { ...figures, development: coin.development } }
  const score = scoreOf(rated.figures, coin.facts, 'SMALL_CAP')
  return {
    ...rated,
    symbol: loaded.names.symbol,
    score,
    ...stageOf({ ...rated, score }, 'SMALL_CAP'),
  }
}

/* Checked by hand on the pages of the sources. Change a line only if the new value is right. */
const EXPECTED = {
  // Trades on several chains. DefiLlama does not say what token holders get.
  Dolomite: {
    score: 54,
    openPoints: ['NO_HOLDER_FIGURE', 'LOW_SCORE'],
    fees: 2049965,
    tvl: 19214226,
  },
  // The address has a leading zero that DefiLlama leaves out.
  'Ekubo Protocol': {
    score: 59,
    openPoints: ['NO_SECURITY_CHECK', 'LOW_SCORE'],
    fees: 539796,
    tvl: 21518715,
  },
  // GoPlus knows only 3 holders.
  Grove: {
    score: 39,
    openPoints: ['HOLDER_CONFLICT', 'NO_HOLDER_FIGURE', 'LOW_SCORE'],
    fees: 3243508,
    tvl: 1109371207,
  },
  // A hidden owner can change balances.
  'Impossible Cloud Network Token': {
    score: null,
    openPoints: ['EXCLUDED', 'NO_USAGE_FIGURE', 'LITTLE_DATA', 'NO_HOLDER_FIGURE'],
    fees: null,
    tvl: null,
  },
  // DefiLlama lists only its bridge.
  Keeta: {
    score: 35,
    openPoints: ['NO_USAGE_FIGURE', 'LITTLE_DATA', 'NO_HOLDER_FIGURE', 'LOW_SCORE'],
    fees: null,
    tvl: null,
  },
  // CoinMarketCap shows three times the market cap.
  Play: {
    score: 8,
    openPoints: [
      'MARKET_CAP_CONFLICT',
      'NO_USAGE_FIGURE',
      'LITTLE_DATA',
      'NO_HOLDER_FIGURE',
      'LOW_SCORE',
    ],
    fees: null,
    tvl: null,
  },
  // Fees fell by 88 percent, so the good rest does not help.
  STONK: { score: 50, openPoints: ['USAGE_COLLAPSED', 'LOW_SCORE'], fees: 1703904, tvl: null },
  // DefiLlama knows only the address on Solana; the CoinGecko id shows that it is the same token.
  Unitas: {
    score: 50,
    openPoints: ['CONCENTRATED', 'NO_HOLDER_INCOME', 'LOW_SCORE'],
    fees: 577253,
    tvl: 75022567,
  },
  // A plain case without open points.
  'Yield Basis': { score: 63, openPoints: [], fees: 3695505, tvl: 59690809 },
  // Fees on 11 days only.
  Yield: { score: 47, openPoints: ['TOO_NEW', 'LOW_SCORE'], fees: 287032, tvl: null },
  // Only the parts of the project have fees, not the project itself.
  'o1.exchange': {
    score: 27,
    openPoints: ['USAGE_COLLAPSED', 'CONCENTRATED', 'LOW_SCORE'],
    fees: 684169,
    tvl: 0,
  },
  // Most tokens lie in labelled contracts.
  'stake.link': { score: 59, openPoints: ['LOW_SCORE'], fees: 340531, tvl: 55104031 },
}

test('difficult coins are rated correctly from real answers', async (t) => {
  assert.deepEqual(coins.map(({ name }) => name).sort(), Object.keys(EXPECTED).sort())
  const rated = []
  for (const coin of coins) {
    await t.test(coin.name, async () => {
      const result = await rate(coin)
      rated.push(result)
      const { usage } = result.figures
      assert.deepEqual(
        {
          score: result.score.total,
          openPoints: result.openPoints,
          fees: usage?.fees30dUsd == null ? null : Math.round(usage.fees30dUsd),
          tvl: usage?.tvlUsd == null ? null : Math.round(usage.tvlUsd),
        },
        EXPECTED[coin.name],
      )
    })
  }
  await t.test('the check of the data finds no contradiction', async () => {
    const warnings = findWarnings({
      before: rated,
      after: rated,
      failedIds: [],
      feeTotals: await sources.defiLlama.listFeeTotals(),
      previous: null,
      startedAt: now,
      now,
    }).filter(({ code }) => code !== 'SOURCE_SILENT')
    assert.deepEqual(
      warnings.map(({ code, coinName }) => [code, coinName]),
      [],
    )
  })
})
