import { describe, expect, it } from 'vitest'

import { SCALES, USER_SCALES } from '../../../functions/src/domain/moonshot/score'
import { SEGMENT_RULES } from '../../../functions/src/domain/moonshot/segments'
import { coinFixture } from '../../data/moonshotCoin.fixture'
import { coinSegments } from '../../data/moonshotSchemas'
import { RATING_LIMITS, rateValue as rateIn, requirementsOf } from './coinRating'
import { SEGMENT_MINIMUMS } from './moonshotLabels'

const rateValue = (id: Parameters<typeof rateIn>[0], value: number | null) =>
  rateIn(id, value, 'SMALL_CAP')

const states = (coin: Parameters<typeof requirementsOf>[0]) =>
  Object.fromEntries(requirementsOf(coin).map(({ id, state }) => [id, state]))

describe('rateValue', () => {
  it('knows whether more or less is better', () => {
    expect([200_000, 199_999, 49_999].map((value) => rateValue('fees', value))).toEqual([
      'good',
      'fair',
      'weak',
    ])
    expect([15, 15.1, 35.1].map((value) => rateValue('feeMultiple', value))).toEqual([
      'good',
      'fair',
      'weak',
    ])
    expect(rateValue('creator', 0)).toBe('good')
  })

  it('does not call missing data weak', () => {
    expect(rateValue('releaseAge', null)).toBe('unknown')
  })

  it.each(coinSegments)('has limits near one and two thirds of the points: %s', (segment) => {
    const scales = Object.assign({}, ...Object.values(SCALES[segment])) as Record<
      string,
      { zero: number; full: number; steps: 'linear' | 'log' }
    >
    // The server keeps the scale for users apart, because it replaces the one for deposits.
    scales.users = USER_SCALES[segment]
    expect(Object.keys(RATING_LIMITS[segment]).sort()).toEqual(Object.keys(scales).sort())
    for (const [id, { good, weak }] of Object.entries(RATING_LIMITS[segment])) {
      const { zero, full, steps } = scales[id]
      const share = (value: number) =>
        steps === 'log'
          ? Math.log(value / zero) / Math.log(full / zero)
          : (value - zero) / (full - zero)
      expect(Math.abs(share(good) - 2 / 3), `${id} good`).toBeLessThan(0.04)
      expect(Math.abs(share(weak) - 1 / 3), `${id} weak`).toBeLessThan(0.04)
    }
  })
})

describe('requirementsOf', () => {
  it('names the minimums of the server for each group', () => {
    for (const segment of coinSegments) {
      const { minLiquidityUsd, minUsage } = SEGMENT_RULES[segment]
      expect(SEGMENT_MINIMUMS[segment]).toEqual({ liquidityUsd: minLiquidityUsd, ...minUsage })
    }
    const labels = requirementsOf(coinFixture({ segment: 'MID_CAP' })).map(({ label }) => label)
    expect(labels).toContain('At least $500,000 liquidity')
    expect(labels).toContain('$100,000 fees in 30 days, $5,000,000 deposits or 5,000 users')
  })

  it('tells apart met, not met and unknown', () => {
    const { score, figures } = coinFixture()
    const coin = coinFixture({
      stage: 'WATCHLIST',
      openPoints: ['EXCLUDED', 'NO_PRODUCT_PROOF', 'LITTLE_USAGE', 'NO_SECURITY_CHECK'],
      figures: { ...figures, market: { ...figures.market, liquidityUsd: 20_000 } },
      score: { ...score, total: null, exclusions: ['LOW_LIQUIDITY'] },
    })
    expect(states(coin)).toEqual({
      security: 'unknown',
      liquidity: 'failed',
      sellTax: 'unknown',
      product: 'unknown',
      usage: 'failed',
      feesTrend: 'met',
      feeDays: 'unknown',
      holderIncome: 'met',
      holders: 'unknown',
      agreement: 'met',
      data: 'met',
      score: 'failed',
    })
    expect(requirementsOf(coin).find(({ id }) => id === 'liquidity')?.value).toBe('$20K')
  })

  it('follows every open point of the server', () => {
    const failed = states(
      coinFixture({
        openPoints: ['PRICE_CONFLICT', 'TOO_NEW', 'USAGE_COLLAPSED', 'CONCENTRATED', 'LITTLE_DATA'],
      }),
    )
    expect(failed).toMatchObject({
      agreement: 'failed',
      feesTrend: 'failed',
      feeDays: 'failed',
      holders: 'failed',
      data: 'failed',
    })
    expect(states(coinFixture({ openPoints: ['NO_HOLDER_INCOME', 'LOW_SCORE'] }))).toMatchObject({
      holderIncome: 'failed',
      score: 'failed',
    })
    const unclear = states(
      coinFixture({ openPoints: ['NO_USAGE_FIGURE', 'HOLDER_CONFLICT', 'NO_HOLDER_FIGURE'] }),
    )
    expect(unclear).toMatchObject({
      usage: 'unknown',
      holders: 'unknown',
      holderIncome: 'unknown',
    })
  })
})
