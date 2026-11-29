import { describe, expect, it } from 'vitest'

import { buildSpotOrderPlan } from './buildSpotOrderPlan'
import type { SpotOrderCapabilities } from './spotOrderCapabilities'
import { okxSpotCapabilities } from './spotOrderCapabilities'
import { validateOkxSpotPreview } from './validateOkxSpotPreview'

function btcPlan() {
  const plan = buildSpotOrderPlan({
    setup: {
      asset: 'BTC',
      direction: 'long',
      entryLow: 57010,
      entryHigh: 60755,
      stop: 57000,
      targets: [62088, 66000, 69700, 74400],
    },
    quoteAmount: 100,
    ladderCount: 3,
    quoteCurrency: 'USDT',
  })
  if (!plan.ok) throw new Error(plan.error)
  return plan
}

describe('validateOkxSpotPreview', () => {
  it('creates three entry buys and four TP legs for the BTC ladder', () => {
    const result = validateOkxSpotPreview({ plan: btcPlan() })
    expect(result.legs.filter((l) => l.kind === 'entry_limit_buy')).toHaveLength(3)
    expect(result.legs.filter((l) => l.kind === 'exit_take_profit_limit')).toHaveLength(4)
    expect(result.legs.filter((l) => l.kind === 'exit_stop_market')).toHaveLength(1)
  })

  it('marks entry limit buys as DOCUMENTED and resting', () => {
    const result = validateOkxSpotPreview({ plan: btcPlan() })
    for (const leg of result.legs.filter((l) => l.kind === 'entry_limit_buy')) {
      expect(leg.compatibility).toBe('DOCUMENTED')
      expect(leg.activation).toBe('resting')
    }
  })

  it('marks TP limit legs DOCUMENTED and conditional_after_fill', () => {
    const result = validateOkxSpotPreview({ plan: btcPlan() })
    for (const leg of result.legs.filter((l) => l.kind === 'exit_take_profit_limit')) {
      expect(leg.compatibility).toBe('DOCUMENTED')
      expect(leg.activation).toBe('conditional_after_fill')
    }
  })

  it('marks stop leg UNVERIFIED for OKX conditionalStopMarket knowledge', () => {
    const result = validateOkxSpotPreview({ plan: btcPlan() })
    const stop = result.legs.find((l) => l.kind === 'exit_stop_market')
    expect(stop?.compatibility).toBe('UNVERIFIED')
    expect(stop?.activation).toBe('conditional_after_fill')
  })

  it('sets strategyCompatibility UNVERIFIED and executionReady false for Paper-shaped exits', () => {
    const result = validateOkxSpotPreview({ plan: btcPlan() })
    expect(result.strategyCompatibility).toBe('UNVERIFIED')
    expect(result.executionReady).toBe(false)
  })

  it('does not infer strategy DOCUMENTED from all-documented leg capabilities', () => {
    const allDocumented: SpotOrderCapabilities = {
      ...okxSpotCapabilities,
      limitBuy: 'documented',
      limitSell: 'documented',
      conditionalStopMarket: 'documented',
      sharedInventoryAcrossMultipleOco: 'unverified',
    }
    const result = validateOkxSpotPreview({ plan: btcPlan(), capabilities: allDocumented })
    expect(result.legs.every((l) => l.compatibility === 'DOCUMENTED')).toBe(true)
    expect(result.strategyCompatibility).toBe('UNVERIFIED')
    expect(result.executionReady).toBe(false)
  })

  it('includes strategy notes about shared protection and Paper vs OKX OCO', () => {
    const result = validateOkxSpotPreview({ plan: btcPlan() })
    const joined = result.strategyNotes.join(' ')
    expect(joined.toLowerCase()).toMatch(/shared protection|shared-inventory|shared inventory/)
    expect(joined.toLowerCase()).toMatch(/paper/)
    expect(joined.toLowerCase()).toMatch(/independent.*oco|oco/)
  })

  it('does not emit executable OCO legs — keeps stop + N TPs', () => {
    const result = validateOkxSpotPreview({ plan: btcPlan() })
    expect(result.legs.some((l) => l.ordType === 'oco')).toBe(false)
  })

  it('TP allocation percentages total 100% of planned base before residual', () => {
    const plan = btcPlan()
    const result = validateOkxSpotPreview({ plan })
    const tps = result.legs.filter((l) => l.kind === 'exit_take_profit_limit')
    const sum = tps.reduce((a, l) => a + l.sz, 0)
    expect(sum + result.residualBase).toBeCloseTo(plan.totalBase, 8)
  })

  it('warns residual_base when residual is non-zero under coarse lot', () => {
    const plan = btcPlan()
    const result = validateOkxSpotPreview({
      plan,
      instrument: { instId: 'BTC-USDT', tickSz: '0.1', lotSz: '0.001', minSz: '0.001' },
    })
    expect(result.residualBase).toBeGreaterThan(0)
    expect(result.warnings).toContain('residual_base')
  })

  it('exit TP sizes never exceed a reduced filled-base plan total (fill-scenario unit)', () => {
    const full = btcPlan()
    const filledBase = full.totalBase / 2
    const partial = {
      ...full,
      totalBase: filledBase,
      takeProfits: full.takeProfits.map((tp) => ({
        ...tp,
        sz: filledBase / full.takeProfits.length,
      })),
      stop: { ...full.stop, sz: filledBase },
    }
    const result = validateOkxSpotPreview({ plan: partial })
    const tpSum = result.legs
      .filter((l) => l.kind === 'exit_take_profit_limit')
      .reduce((a, l) => a + l.sz, 0)
    expect(tpSum).toBeLessThanOrEqual(filledBase + 1e-12)
  })
})
