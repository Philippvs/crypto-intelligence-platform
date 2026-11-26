import { describe, expect, it } from 'vitest'

import { buildSpotOrderPlan, resolvePlanStop, stopPxFromEntryFloor } from './buildSpotOrderPlan'

const longSetup = {
  asset: 'BTC',
  direction: 'long' as const,
  entryLow: 100,
  entryHigh: 110,
  stop: 95,
  targets: [120, 130],
}

describe('resolvePlanStop', () => {
  it('keeps setup stop when below the floor', () => {
    expect(resolvePlanStop(100, 95)).toEqual({
      triggerPx: 95,
      rule: 'from_setup',
      warning: null,
    })
  })

  it('nudges 1% under when stop equals entryLow', () => {
    expect(resolvePlanStop(100, 100)).toEqual({
      triggerPx: 99,
      rule: 'floor_minus_1pct',
      warning: 'stop_nudged_off_floor',
    })
  })

  it('falls back to floor−1% when stop is missing', () => {
    expect(resolvePlanStop(1000, null)).toEqual({
      triggerPx: 990,
      rule: 'floor_minus_1pct',
      warning: 'missing_stop',
    })
  })
})

describe('buildSpotOrderPlan', () => {
  it('splits quote evenly and uses setup stop when distinct from floor', () => {
    const plan = buildSpotOrderPlan({
      setup: longSetup,
      quoteAmount: 300,
      ladderCount: 3,
      quoteCurrency: 'USDT',
    })

    expect(plan.ok).toBe(true)
    if (!plan.ok) return

    expect(plan.entries).toEqual([
      { side: 'buy', ordType: 'limit', px: 100, sz: 1, quote: 100 },
      { side: 'buy', ordType: 'limit', px: 105, sz: 100 / 105, quote: 100 },
      { side: 'buy', ordType: 'limit', px: 110, sz: 100 / 110, quote: 100 },
    ])
    expect(plan.totalBase).toBeCloseTo(1 + 100 / 105 + 100 / 110)
    expect(plan.stop.triggerPx).toBe(95)
    expect(plan.stop.rule).toBe('from_setup')
    expect(plan.warnings).not.toContain('stop_nudged_off_floor')
    expect(plan.takeProfits).toHaveLength(2)
    expect(plan.takeProfits[0]!.sz + plan.takeProfits[1]!.sz).toBeCloseTo(plan.totalBase)
  })

  it('nudges stop off the floor when setup stop equals entryLow', () => {
    const plan = buildSpotOrderPlan({
      setup: { ...longSetup, stop: 100 },
      quoteAmount: 100,
      ladderCount: 1,
      quoteCurrency: 'USDT',
    })

    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    expect(plan.stop.triggerPx).toBe(stopPxFromEntryFloor(100))
    expect(plan.stop.rule).toBe('floor_minus_1pct')
    expect(plan.warnings).toContain('stop_nudged_off_floor')
  })

  it('falls back when setup stop is missing', () => {
    const plan = buildSpotOrderPlan({
      setup: {
        asset: 'ETH',
        direction: 'long',
        entryLow: 1000,
        entryHigh: 1000,
        stop: null,
        targets: [],
      },
      quoteAmount: 100,
      ladderCount: 1,
      quoteCurrency: 'USDT',
    })

    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    expect(plan.entries).toHaveLength(1)
    expect(plan.stop.triggerPx).toBe(990)
    expect(plan.takeProfits).toEqual([])
    expect(plan.warnings).toContain('missing_targets')
    expect(plan.warnings).toContain('missing_stop')
  })

  it('rejects short, non-positive amount, and bad ladder', () => {
    expect(
      buildSpotOrderPlan({
        setup: { ...longSetup, direction: 'short' },
        quoteAmount: 100,
        ladderCount: 3,
        quoteCurrency: 'USDT',
      }).ok,
    ).toBe(false)

    expect(
      buildSpotOrderPlan({
        setup: longSetup,
        quoteAmount: 0,
        ladderCount: 3,
        quoteCurrency: 'USDT',
      }).ok,
    ).toBe(false)

    expect(
      buildSpotOrderPlan({
        setup: longSetup,
        quoteAmount: 100,
        ladderCount: 0,
        quoteCurrency: 'USDT',
      }).ok,
    ).toBe(false)
  })
})
