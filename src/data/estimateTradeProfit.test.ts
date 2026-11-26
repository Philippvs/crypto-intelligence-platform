import { describe, expect, it } from 'vitest'

import {
  estimateTradeProfit,
  formatProfitPctRange,
  formatRewardRiskRange,
} from './estimateTradeProfit'

describe('estimateTradeProfit', () => {
  it('returns pct and R range using setup stop when below the floor', () => {
    const result = estimateTradeProfit({
      direction: 'long',
      entryLow: 100,
      entryHigh: 110,
      stop: 95,
      targets: [120, 130],
      quoteAmount: 210,
    })

    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(result.range.avgEntry).toBe(105)
    expect(result.range.stopPx).toBe(95)
    expect(result.range.profitPctLow).toBeCloseTo(((120 - 105) / 105) * 100)
    expect(result.range.profitPctHigh).toBeCloseTo(((130 - 105) / 105) * 100)
    expect(result.range.riskPct).toBeCloseTo(((105 - 95) / 105) * 100)
    expect(result.range.rewardRiskLow).toBeCloseTo((120 - 105) / (105 - 95))
    expect(result.range.rewardRiskHigh).toBeCloseTo((130 - 105) / (105 - 95))
    expect(result.range.profitQuoteLow).toBeCloseTo((210 / 105) * (120 - 105))
    expect(result.range.profitQuoteHigh).toBeCloseTo((210 / 105) * (130 - 105))
    expect(result.range.lossQuoteAtStop).toBeCloseTo((210 / 105) * (105 - 95))
  })

  it('nudges stop to floor−1% when setup stop equals entryLow', () => {
    const result = estimateTradeProfit({
      direction: 'long',
      entryLow: 100,
      entryHigh: 100,
      stop: 100,
      targets: [120],
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.range.stopPx).toBe(99)
  })

  it('fails without targets or for short', () => {
    expect(
      estimateTradeProfit({
        direction: 'long',
        entryLow: 100,
        entryHigh: 100,
        targets: [],
      }).ok,
    ).toBe(false)
    expect(
      estimateTradeProfit({
        direction: 'short',
        entryLow: 100,
        entryHigh: 100,
        targets: [90],
      }).ok,
    ).toBe(false)
  })

  it('formats ranges', () => {
    expect(formatProfitPctRange(5, 5)).toBe('+5.0%')
    expect(formatProfitPctRange(5, 12)).toBe('+5.0% … +12.0%')
    expect(formatRewardRiskRange(1.2, 3.4)).toBe('1.2R … 3.4R')
  })

  it('recalculates when avgEntry (ladder VWAP) changes', () => {
    const base = {
      direction: 'long' as const,
      entryLow: 100,
      entryHigh: 110,
      targets: [120],
      quoteAmount: 300,
      stopPx: 99,
    }
    const mid = estimateTradeProfit({ ...base, avgEntry: 105 })
    const denserLow = estimateTradeProfit({ ...base, avgEntry: 103 })
    expect(mid.ok && denserLow.ok).toBe(true)
    if (!mid.ok || !denserLow.ok) return
    expect(denserLow.range.profitPctLow).toBeGreaterThan(mid.range.profitPctLow)
    expect(denserLow.range.profitQuoteLow).toBeGreaterThan(mid.range.profitQuoteLow!)
  })
})
