import { resolvePlanStop } from './buildSpotOrderPlan'

export type TradeProfitInput = {
  direction: 'long' | 'short'
  entryLow: number
  entryHigh: number
  /** Setup stop — used unless stopPx override is set. */
  stop?: number | null
  /** Override stop (e.g. already-resolved plan stop). */
  stopPx?: number
  targets?: number[] | null
  /** Quote notional for dollar P&L. Optional. */
  quoteAmount?: number
  /**
   * When set (e.g. ladder VWAP = quoteAmount / totalBase), profit uses this
   * instead of the mid of the entry band — so ladder size changes recalculate.
   */
  avgEntry?: number
}

export type TradeProfitRange = {
  avgEntry: number
  stopPx: number
  riskPct: number
  /** % from avg entry to nearest target (long: lowest TP). */
  profitPctLow: number
  /** % from avg entry to furthest target (long: highest TP). */
  profitPctHigh: number
  rewardRiskLow: number
  rewardRiskHigh: number
  /** Quote P&L if whole size exits at nearest TP (when quoteAmount set). */
  profitQuoteLow: number | null
  profitQuoteHigh: number | null
  lossQuoteAtStop: number | null
}

export type TradeProfitResult =
  | { ok: true; range: TradeProfitRange }
  | { ok: false; reason: 'short_not_supported' | 'no_targets' | 'invalid' }

function finiteTargets(targets: number[] | null | undefined): number[] {
  return (targets ?? []).filter(
    (value): value is number => value !== null && value !== undefined && Number.isFinite(value),
  )
}

/**
 * Long spot profit band from avg entry to targets, risk to resolved stop.
 * Profit range = nearest TP … furthest TP (full exit at that price).
 */
export function estimateTradeProfit(input: TradeProfitInput): TradeProfitResult {
  if (input.direction !== 'long') {
    return { ok: false, reason: 'short_not_supported' }
  }
  if (
    !Number.isFinite(input.entryLow) ||
    !Number.isFinite(input.entryHigh) ||
    input.entryHigh < input.entryLow ||
    input.entryLow <= 0
  ) {
    return { ok: false, reason: 'invalid' }
  }

  const targets = finiteTargets(input.targets)
  if (targets.length === 0) {
    return { ok: false, reason: 'no_targets' }
  }

  const avgEntry =
    input.avgEntry !== undefined && Number.isFinite(input.avgEntry) && input.avgEntry > 0
      ? input.avgEntry
      : (input.entryLow + input.entryHigh) / 2

  const stopPx =
    input.stopPx !== undefined && Number.isFinite(input.stopPx)
      ? input.stopPx
      : resolvePlanStop(input.entryLow, input.stop).triggerPx

  const riskPerUnit = avgEntry - stopPx
  if (!(riskPerUnit > 0) || !(avgEntry > 0)) {
    return { ok: false, reason: 'invalid' }
  }

  const nearest = Math.min(...targets)
  const furthest = Math.max(...targets)
  const gainLow = nearest - avgEntry
  const gainHigh = furthest - avgEntry
  const riskPct = (riskPerUnit / avgEntry) * 100
  const profitPctLow = (gainLow / avgEntry) * 100
  const profitPctHigh = (gainHigh / avgEntry) * 100
  const rewardRiskLow = gainLow / riskPerUnit
  const rewardRiskHigh = gainHigh / riskPerUnit

  const quote =
    input.quoteAmount !== undefined && Number.isFinite(input.quoteAmount) && input.quoteAmount > 0
      ? input.quoteAmount
      : null

  const baseSize = quote !== null ? quote / avgEntry : null

  return {
    ok: true,
    range: {
      avgEntry,
      stopPx,
      riskPct,
      profitPctLow,
      profitPctHigh,
      rewardRiskLow,
      rewardRiskHigh,
      profitQuoteLow: baseSize !== null ? baseSize * gainLow : null,
      profitQuoteHigh: baseSize !== null ? baseSize * gainHigh : null,
      lossQuoteAtStop: baseSize !== null ? baseSize * riskPerUnit : null,
    },
  }
}

export function formatProfitPctRange(low: number, high: number): string {
  const fmt = (n: number): string => {
    const sign = n > 0 ? '+' : ''
    return `${sign}${n.toFixed(1)}%`
  }
  if (Math.abs(low - high) < 0.05) return fmt(low)
  return `${fmt(low)} – ${fmt(high)}`
}

/** Reward-to-risk as a ratio range (e.g. "1.8 – 8.4"). */
export function formatRewardRiskRange(low: number, high: number): string {
  const fmt = (n: number): string => n.toFixed(1)
  if (Math.abs(low - high) < 0.05) return fmt(low)
  return `${fmt(low)} – ${fmt(high)}`
}
