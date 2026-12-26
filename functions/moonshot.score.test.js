import assert from 'node:assert/strict'
import test from 'node:test'

import { SCALES, scoreOf as scoreIn } from './lib/domain/moonshot/score.js'

const NO_FACTS = { fees30dUsd: null, revenue30dUsd: null, activeUsers30d: null }
const at = '2026-12-26T00:00:00.000Z'
const fact = (value) => ({ value, source: 'https://stats.example' })

const scoreOf = (figures, facts, segment = 'SMALL_CAP') => scoreIn(figures, facts, segment)

/** Every figure at its best. */
function best() {
  return {
    market: { priceUsd: 5, liquidityUsd: 1_000_000, marketCapUsd: 5_000_000, fdvUsd: 5_000_000 },
    security: {
      critical: [],
      sellTaxPercent: 0,
      unlockedTopHoldersPercent: 20,
      creatorPercent: 0,
    },
    usage: {
      tvlUsd: 50_000_000,
      fees7dUsd: 250_000,
      fees30dUsd: 1_000_000,
      feesAverageMonthBeforeUsd: 500_000,
      holdersRevenue30dUsd: 500_000,
    },
    trading: { uniqueTraders24h: 500, circulatingPercent: 100 },
    development: {
      asOf: at,
      isConfirmed: true,
      isFork: false,
      commits90d: 100,
      contributors: 10,
      latestReleaseAt: '2026-12-01T00:00:00.000Z',
    },
  }
}

function unknown() {
  return {
    market: { liquidityUsd: null, marketCapUsd: null, fdvUsd: null },
    security: null,
    usage: null,
    trading: null,
    development: null,
  }
}

const change = (part, values) => {
  const figures = best()
  return { ...figures, [part]: { ...figures[part], ...values } }
}
const criterion = (score, part, id) =>
  score.parts[part].criteria.find((candidate) => candidate.id === id)

test('the weights are 30, 25, 20, 15 and 10', () => {
  for (const parts of Object.values(SCALES)) {
    const weights = Object.values(parts).map((scales) =>
      Object.values(scales).reduce((sum, { max }) => sum + max, 0),
    )
    assert.deepEqual(weights, [30, 25, 20, 15, 10])
  }
})

test('best figures give 100, unknown ones 0 without data', () => {
  const top = scoreOf(best(), NO_FACTS)
  assert.deepEqual([top.total, top.dataPercent], [100, 100])
  const none = scoreOf(unknown(), NO_FACTS)
  assert.deepEqual([none.total, none.dataPercent, none.exclusions], [0, 0, []])
})

test('bad figures give 0 points but count as data', () => {
  const bad = scoreOf(
    {
      market: { liquidityUsd: 50_000, marketCapUsd: 900_000_000, fdvUsd: 900_000_000 },
      security: {
        critical: [],
        sellTaxPercent: 10,
        unlockedTopHoldersPercent: 95,
        creatorPercent: 40,
      },
      usage: {
        tvlUsd: 0,
        fees7dUsd: 0,
        fees30dUsd: 100,
        feesAverageMonthBeforeUsd: 1000,
        holdersRevenue30dUsd: 0,
      },
      trading: { uniqueTraders24h: 0, circulatingPercent: 5 },
      development: {
        asOf: at,
        isConfirmed: true,
        isFork: false,
        commits90d: 0,
        contributors: 50,
        latestReleaseAt: '2020-01-01T00:00:00.000Z',
      },
    },
    NO_FACTS,
  )
  assert.deepEqual([bad.total, bad.dataPercent, bad.exclusions], [0, 100, []])
})

test('values between the limits rise evenly', () => {
  const fees = (fees30dUsd) =>
    criterion(scoreOf(change('usage', { fees30dUsd }), NO_FACTS), 'usage', 'fees').points
  // Halfway between 10,000 and 1,000,000 when every step is a multiplication.
  assert.equal(fees(100_000), 6)
  assert.deepEqual([fees(9_000), fees(10_000), fees(5_000_000)], [0, 0, 12])
  const holders = scoreOf(change('security', { unlockedTopHoldersPercent: 45 }), NO_FACTS)
  assert.equal(criterion(holders, 'tokens', 'topHolders').points, 5)
})

test('the trend compares the last month with the 90 days before', () => {
  const trend = (feesAverageMonthBeforeUsd) => {
    const score = scoreOf(change('usage', { feesAverageMonthBeforeUsd }), NO_FACTS)
    const { value, points } = criterion(score, 'usage', 'feesTrend')
    return [value, points]
  }
  assert.deepEqual(trend(1_000_000), [0, 2.5])
  assert.deepEqual(trend(2_000_000), [-50, 0])
  assert.deepEqual(trend(500_000), [100, 5])
  // A bad week counts at once, a good one does not make up for a bad month.
  const week = (fees7dUsd) =>
    criterion(scoreOf(change('usage', { fees7dUsd }), NO_FACTS), 'usage', 'feesTrend').value
  assert.equal(week(70_000), -40)
  assert.equal(week(900_000), 100)
  assert.equal(week(null), 100)
  // Without a month before there is nothing to compare with.
  assert.deepEqual(trend(null), [null, 0])
  assert.deepEqual(trend(undefined), [null, 0])
  assert.deepEqual(trend(0), [null, 0])
})

test('a disputed market cap gives no points and is no data', () => {
  const score = scoreOf({ ...best(), hasMarketCapConflict: true }, NO_FACTS)
  assert.equal(score.parts.upside.points, 0)
  assert.equal(criterion(score, 'trading', 'liquidityShare').value, null)
  // Room to grow, income of the holders and share of the liquidity all need the value.
  assert.deepEqual([score.total, score.dataPercent], [62, 62])
})

test('disputed holders are unknown, not bad', () => {
  const figures = change('security', { unlockedTopHoldersPercent: 100 })
  const score = scoreOf({ ...figures, hasHolderConflict: true }, NO_FACTS)
  assert.equal(criterion(score, 'tokens', 'topHolders').value, null)
  assert.equal(criterion(score, 'tokens', 'creator').value, null)
  assert.deepEqual([score.total, score.dataPercent, score.isCapped], [87, 87, false])
})

test('each rule can exclude a coin alone', () => {
  for (const [part, values, reason] of [
    ['security', { critical: [{ check: 'x', meaning: 'x' }] }, 'CRITICAL_SECURITY'],
    ['security', { sellTaxPercent: 10.1 }, 'HIGH_SELL_TAX'],
    ['market', { liquidityUsd: 49_999 }, 'LOW_LIQUIDITY'],
  ]) {
    const score = scoreOf(change(part, values), NO_FACTS)
    assert.equal(score.total, null)
    assert.deepEqual(score.exclusions, [reason])
  }
})

test('a figure found by Grok counts half and never replaces a loaded one', () => {
  const facts = {
    fees30dUsd: fact(1_000_000),
    holdersRevenue30dUsd: fact(500_000),
    activeUsers30d: fact(50_000),
  }
  const { parts } = scoreOf({ ...best(), usage: null }, facts)
  assert.deepEqual(
    parts.usage.criteria.map(({ id, points, isHalf }) => [id, points, isHalf]),
    [
      ['fees', 6, true],
      ['holderIncome', 4, true],
      ['users', 2.5, true],
      ['feesTrend', 0, false],
    ],
  )
  assert.equal(parts.upside.criteria[0].points, 7.5)

  const loaded = scoreOf(change('usage', { fees30dUsd: 0 }), facts)
  assert.equal(criterion(loaded, 'usage', 'fees').points, 0)
  assert.equal(criterion(loaded, 'upside', 'feeMultiple').points, 0)
})

test('tokens that can still be created lower the score, never raise it', () => {
  // One million tokens are in circulation.
  const points = (value, circulatingPercent = 100) => {
    const score = scoreOf(change('trading', { circulatingPercent }), {
      ...NO_FACTS,
      maxSupply: value === null ? null : fact(value),
    })
    return criterion(score, 'tokens', 'circulating').points
  }
  assert.equal(points(null), 7)
  assert.equal(points(50_000_000), 0)
  assert.equal(points(1_000_000 / 0.6), 3.5)
  // A figure that is too small changes nothing.
  assert.equal(points(10, 60), 3.5)
  assert.equal(points(50_000_000, null), 0)
})

test('above 80 percent in few hands the total stops at 50', () => {
  const holders = (unlockedTopHoldersPercent) =>
    scoreOf(change('security', { unlockedTopHoldersPercent }), NO_FACTS)
  assert.deepEqual([holders(80).total, holders(80).isCapped], [90, false])
  assert.deepEqual([holders(80.1).total, holders(80.1).isCapped], [50, true])
  // A lower total stays as it is.
  const weak = scoreOf(
    { ...unknown(), security: { ...best().security, unlockedTopHoldersPercent: 95 } },
    NO_FACTS,
  )
  assert.deepEqual([weak.total, weak.isCapped], [3, false])
})

test('collapsed usage and nothing for token holders stop the total at 50', () => {
  const rated = (usage) => {
    const { total, isCapped, capReasons } = scoreOf(change('usage', usage), NO_FACTS)
    return [total, isCapped, capReasons]
  }
  // The month is fine, but the last week shows the fall.
  assert.deepEqual(rated({ fees7dUsd: 58_000 }), [50, true, ['USAGE_COLLAPSED']])
  assert.equal(rated({ fees7dUsd: 58_400 })[1], false)
  assert.deepEqual(rated({ holdersRevenue30dUsd: 0 }), [50, true, ['NO_HOLDER_INCOME']])
  // Unknown is not nothing: it costs the points, but there is no limit.
  assert.deepEqual(rated({ holdersRevenue30dUsd: null }), [92, false, []])
})

test('a found figure never replaces nothing for token holders', () => {
  const facts = { ...NO_FACTS, holdersRevenue30dUsd: fact(500_000) }
  const score = scoreOf(change('usage', { holdersRevenue30dUsd: 0 }), facts)
  assert.equal(criterion(score, 'usage', 'holderIncome').points, 0)
  assert.deepEqual(score.capReasons, ['NO_HOLDER_INCOME'])
})

test('the value of all tokens counts, not only of those in circulation', () => {
  const multiple = (market, maxSupply = null) =>
    criterion(
      scoreOf(change('market', market), {
        ...NO_FACTS,
        maxSupply: maxSupply === null ? null : fact(maxSupply),
      }),
      'upside',
      'size',
    ).value
  assert.equal(multiple({ fdvUsd: 40_000_000 }), 40_000_000)
  // DEX Screener often counts only the tokens of today; here one token costs 5 USD.
  assert.equal(multiple({ fdvUsd: 40_000_000 }, 20_000_000), 100_000_000)
  assert.equal(multiple({ fdvUsd: 40_000_000 }, 10), 40_000_000)
  assert.equal(multiple({ fdvUsd: null }, 10_000_000), 50_000_000)
  assert.equal(multiple({ fdvUsd: null }, 10), 5_000_000)
  assert.equal(multiple({ fdvUsd: null }), 5_000_000)
})

test('code of others counts half', () => {
  for (const values of [{ isConfirmed: false }, { isFork: true }]) {
    const score = scoreOf(change('development', values), NO_FACTS)
    assert.equal(score.parts.development.points, 7.5)
    assert.equal(score.dataPercent, 93)
  }
})

test('a mid cap is measured by mid caps', () => {
  // The best small cap is an average project among larger ones.
  const small = best()
  assert.equal(scoreOf(small, NO_FACTS).total, 100)
  const asMid = scoreOf(small, NO_FACTS, 'MID_CAP')
  assert.equal(criterion(asMid, 'usage', 'fees').points, 6)
  assert.equal(criterion(asMid, 'usage', 'tvl').points, 2.5)

  const large = change('market', { marketCapUsd: 300_000_000, liquidityUsd: 499_999 })
  assert.deepEqual(scoreOf(large, NO_FACTS, 'MID_CAP').exclusions, ['LOW_LIQUIDITY'])
  large.market.liquidityUsd = 500_000
  const { exclusions, parts } = scoreOf(large, NO_FACTS, 'MID_CAP')
  assert.deepEqual(exclusions, [])
  assert.equal(parts.upside.criteria[1].points, 5.2)
  assert.equal(criterion(scoreOf(large, NO_FACTS), 'upside', 'size').points, 0)
})
