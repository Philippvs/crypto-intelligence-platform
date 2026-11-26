export type SpotPlanSetup = {
  asset: string
  direction: 'long' | 'short'
  entryLow: number
  entryHigh: number
  stop?: number | null
  targets?: number[] | null
}

export type SpotPlanEntry = {
  side: 'buy'
  ordType: 'limit'
  px: number
  sz: number
  quote: number
}

export type SpotPlanStopRule = 'from_setup' | 'floor_minus_1pct'

export type SpotPlanStop = {
  side: 'sell'
  ordType: 'stop-market'
  triggerPx: number
  sz: number
  rule: SpotPlanStopRule
}

export type SpotPlanTakeProfit = {
  side: 'sell'
  ordType: 'limit'
  px: number
  sz: number
}

export type SpotOrderPlanWarning = 'missing_targets' | 'missing_stop' | 'stop_nudged_off_floor'

export type SpotOrderPlanOk = {
  ok: true
  mode: 'preview'
  market: 'spot'
  instrumentHint: string
  quoteCurrency: string
  quoteAmount: number
  ladderCount: number
  entryLow: number
  entryHigh: number
  entries: SpotPlanEntry[]
  totalBase: number
  stop: SpotPlanStop
  takeProfits: SpotPlanTakeProfit[]
  warnings: SpotOrderPlanWarning[]
}

export type SpotOrderPlanErr = {
  ok: false
  error: 'short_not_supported' | 'invalid_amount' | 'invalid_ladder' | 'invalid_entry_band'
}

export type SpotOrderPlan = SpotOrderPlanOk | SpotOrderPlanErr

export type BuildSpotOrderPlanInput = {
  setup: SpotPlanSetup
  quoteAmount: number
  ladderCount: number
  quoteCurrency: string
  /** When set, replaces setup.targets for the plan (editable TPs in the dialog). */
  targetsOverride?: number[]
}

/** Nudge when setup stop sits on the entry floor so it clears the lowest buy. */
export const STOP_BELOW_FLOOR_PCT = 0.01

export function stopPxFromEntryFloor(entryLow: number): number {
  return entryLow * (1 - STOP_BELOW_FLOOR_PCT)
}

function samePrice(a: number, b: number, ref: number): boolean {
  return Math.abs(a - b) <= Math.max(ref, 1) * 1e-9
}

/**
 * Prefer the setup stop. If it equals entryLow (or is missing), use entryLow − 1%.
 */
export function resolvePlanStop(
  entryLow: number,
  setupStop: number | null | undefined,
): { triggerPx: number; rule: SpotPlanStopRule; warning: SpotOrderPlanWarning | null } {
  if (
    setupStop !== null &&
    setupStop !== undefined &&
    Number.isFinite(setupStop) &&
    setupStop > 0
  ) {
    if (samePrice(setupStop, entryLow, entryLow)) {
      return {
        triggerPx: stopPxFromEntryFloor(entryLow),
        rule: 'floor_minus_1pct',
        warning: 'stop_nudged_off_floor',
      }
    }
    return { triggerPx: setupStop, rule: 'from_setup', warning: null }
  }
  return {
    triggerPx: stopPxFromEntryFloor(entryLow),
    rule: 'floor_minus_1pct',
    warning: 'missing_stop',
  }
}

function ladderPrices(entryLow: number, entryHigh: number, count: number): number[] {
  if (count === 1) return [entryLow]
  const step = (entryHigh - entryLow) / (count - 1)
  return Array.from({ length: count }, (_, index) => entryLow + step * index)
}

export function buildSpotOrderPlan(input: BuildSpotOrderPlanInput): SpotOrderPlan {
  const { setup, quoteAmount, ladderCount, quoteCurrency, targetsOverride } = input

  if (setup.direction !== 'long') {
    return { ok: false, error: 'short_not_supported' }
  }
  if (!(quoteAmount > 0) || !Number.isFinite(quoteAmount)) {
    return { ok: false, error: 'invalid_amount' }
  }
  if (!Number.isInteger(ladderCount) || ladderCount < 1 || ladderCount > 20) {
    return { ok: false, error: 'invalid_ladder' }
  }
  if (
    !Number.isFinite(setup.entryLow) ||
    !Number.isFinite(setup.entryHigh) ||
    setup.entryHigh < setup.entryLow ||
    setup.entryLow <= 0
  ) {
    return { ok: false, error: 'invalid_entry_band' }
  }

  const quotePerLevel = quoteAmount / ladderCount
  const entries: SpotPlanEntry[] = ladderPrices(setup.entryLow, setup.entryHigh, ladderCount).map(
    (px) => ({
      side: 'buy',
      ordType: 'limit',
      px,
      quote: quotePerLevel,
      sz: quotePerLevel / px,
    }),
  )
  const totalBase = entries.reduce((sum, entry) => sum + entry.sz, 0)

  const warnings: SpotOrderPlanWarning[] = []
  const resolved = resolvePlanStop(setup.entryLow, setup.stop)
  if (resolved.warning !== null) warnings.push(resolved.warning)

  const stop: SpotPlanStop = {
    side: 'sell',
    ordType: 'stop-market',
    triggerPx: resolved.triggerPx,
    sz: totalBase,
    rule: resolved.rule,
  }

  const sourceTargets = targetsOverride ?? setup.targets ?? []
  const targets = sourceTargets.filter(
    (value): value is number =>
      value !== null && value !== undefined && Number.isFinite(value) && value > 0,
  )
  const takeProfits: SpotPlanTakeProfit[] = []
  if (targets.length === 0) {
    warnings.push('missing_targets')
  } else {
    const szEach = totalBase / targets.length
    for (const px of [...targets].sort((a, b) => a - b)) {
      takeProfits.push({ side: 'sell', ordType: 'limit', px, sz: szEach })
    }
  }

  return {
    ok: true,
    mode: 'preview',
    market: 'spot',
    instrumentHint: `${setup.asset}-${quoteCurrency}`,
    quoteCurrency,
    quoteAmount,
    ladderCount,
    entryLow: setup.entryLow,
    entryHigh: setup.entryHigh,
    entries,
    totalBase,
    stop,
    takeProfits,
    warnings,
  }
}
