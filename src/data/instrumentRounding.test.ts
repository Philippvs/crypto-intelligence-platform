import { describe, expect, it } from 'vitest'

import { btcUsdtSpotFixture } from './instrumentFixtures'
import { distributeByPercentages, roundDownToLot } from './instrumentRounding'

describe('instrumentRounding', () => {
  it('btcUsdtSpotFixture exposes static lot/tick/min', () => {
    expect(btcUsdtSpotFixture.instId).toBe('BTC-USDT')
    expect(btcUsdtSpotFixture.lotSz).toBe('0.00000001')
    expect(btcUsdtSpotFixture.tickSz).toBe('0.1')
    expect(btcUsdtSpotFixture.minSz).toBe('0.00001')
  })

  it('roundDownToLot floors to lot size', () => {
    expect(roundDownToLot(0.00001234, '0.00000001')).toBeCloseTo(0.00001234, 10)
    expect(roundDownToLot(0.000012345, '0.00000001')).toBeCloseTo(0.00001234, 10)
    expect(roundDownToLot(1.25, '0.1')).toBeCloseTo(1.2, 10)
  })

  it('distributeByPercentages never exceeds total and reports residual', () => {
    const total = 0.0016994435847051384
    const { parts, residual } = distributeByPercentages(
      total,
      [0.25, 0.25, 0.25, 0.25],
      '0.00000001',
    )
    expect(parts).toHaveLength(4)
    const sum = parts.reduce((a, b) => a + b, 0)
    expect(sum + residual).toBeCloseTo(total, 10)
    expect(sum).toBeLessThanOrEqual(total + 1e-15)
    expect(residual).toBeGreaterThanOrEqual(0)
  })

  it('equal weights on non-aligned total leave residual when rounded down', () => {
    const { parts, residual } = distributeByPercentages(1.0, [0.25, 0.25, 0.25, 0.25], '0.3')
    expect(parts.every((p) => p === 0)).toBe(true)
    expect(residual).toBeCloseTo(1.0, 10)
  })
})
