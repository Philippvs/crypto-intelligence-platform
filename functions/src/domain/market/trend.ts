import type { TrendBias, TrendStructure } from './types'

/** Deterministic structure label from recent closes (no AI). */
export function describeStructure(closes: number[]): TrendStructure {
  if (closes.length < 6) return 'insufficient_data'
  const mid = Math.floor(closes.length / 2)
  const first = closes.slice(0, mid)
  const second = closes.slice(mid)
  const firstHigh = Math.max(...first)
  const firstLow = Math.min(...first)
  const secondHigh = Math.max(...second)
  const secondLow = Math.min(...second)

  const higherHigh = secondHigh > firstHigh * 1.002
  const lowerHigh = secondHigh < firstHigh * 0.998
  const higherLow = secondLow > firstLow * 1.002
  const lowerLow = secondLow < firstLow * 0.998

  if (higherHigh && higherLow) return 'higher_highs'
  if (lowerHigh && lowerLow) return 'lower_lows'
  if (lowerHigh && !lowerLow) return 'lower_highs'
  if (higherLow && !higherHigh) return 'higher_lows'
  return 'consolidation'
}

export function biasFromCloses(closes: number[]): TrendBias {
  if (closes.length < 2) return 'neutral'
  const start = closes[0]!
  const end = closes[closes.length - 1]!
  const change = (end - start) / start
  if (change > 0.02) return 'bullish'
  if (change < -0.02) return 'bearish'
  return 'neutral'
}
