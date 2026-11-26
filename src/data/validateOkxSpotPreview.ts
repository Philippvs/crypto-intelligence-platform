import type { SpotOrderPlanOk } from './buildSpotOrderPlan'
import type { ExchangeCompatibility } from './exchangeCompatibility'
import { knowledgeToCompatibility } from './exchangeCompatibility'
import { btcUsdtSpotFixture, type SpotInstrumentSpec } from './instrumentFixtures'
import { distributeByPercentages, roundDownToLot } from './instrumentRounding'
import { okxSpotCapabilities, type SpotOrderCapabilities } from './spotOrderCapabilities'

export type PreviewLegKind = 'entry_limit_buy' | 'exit_stop_market' | 'exit_take_profit_limit'

export type AnnotatedPreviewLeg = {
  kind: PreviewLegKind
  side: 'buy' | 'sell'
  ordType: string
  px?: number
  triggerPx?: number
  sz: number
  compatibility: ExchangeCompatibility
  notes: string[]
  activation: 'resting' | 'conditional_after_fill'
}

export type ValidateOkxSpotPreviewWarning =
  | 'residual_base'
  | 'below_min_sz'
  | 'missing_targets'
  | 'missing_stop'

export type ValidateOkxSpotPreviewResult = {
  plan: SpotOrderPlanOk
  legs: AnnotatedPreviewLeg[]
  strategyCompatibility: ExchangeCompatibility
  executionReady: false
  warnings: ValidateOkxSpotPreviewWarning[]
  residualBase: number
  strategyNotes: string[]
}

export type ValidateOkxSpotPreviewInput = {
  plan: SpotOrderPlanOk
  capabilities?: SpotOrderCapabilities
  instrument?: SpotInstrumentSpec
}

const STRATEGY_NOTES = [
  'Complete exit bundle (common stop + multiple take-profits) is UNVERIFIED as executable shared protection on OKX Spot.',
  'Individual order-type support does not establish safe shared-inventory protection.',
  "Paper's shared OCO pool is a simulation model and is not equivalent to multiple independent OKX OCO orders.",
] as const

export function validateOkxSpotPreview(
  input: ValidateOkxSpotPreviewInput,
): ValidateOkxSpotPreviewResult {
  const capabilities = input.capabilities ?? okxSpotCapabilities
  const instrument = input.instrument ?? btcUsdtSpotFixture
  const { plan } = input
  const warnings: ValidateOkxSpotPreviewWarning[] = []

  if (plan.warnings.includes('missing_targets')) warnings.push('missing_targets')
  if (plan.warnings.includes('missing_stop')) warnings.push('missing_stop')

  const legs: AnnotatedPreviewLeg[] = []

  for (const entry of plan.entries) {
    const sz = roundDownToLot(entry.sz, instrument.lotSz)
    legs.push({
      kind: 'entry_limit_buy',
      side: 'buy',
      ordType: 'limit',
      px: entry.px,
      sz,
      compatibility: knowledgeToCompatibility(capabilities.limitBuy),
      notes: ['Spot limit buy — documented on OKX Place order.'],
      activation: 'resting',
    })
    if (sz > 0 && sz < Number(instrument.minSz)) {
      if (!warnings.includes('below_min_sz')) warnings.push('below_min_sz')
    }
  }

  const weights = plan.takeProfits.map(() => 1)
  const { parts: tpSizes, residual } = distributeByPercentages(
    plan.totalBase,
    weights.length > 0 ? weights : [],
    instrument.lotSz,
  )
  const residualBase = weights.length > 0 ? residual : plan.totalBase

  plan.takeProfits.forEach((tp, index) => {
    const sz = tpSizes[index] ?? 0
    legs.push({
      kind: 'exit_take_profit_limit',
      side: 'sell',
      ordType: 'limit',
      px: tp.px,
      sz,
      compatibility: knowledgeToCompatibility(capabilities.limitSell),
      notes: [
        'Limit sell type may be documented in isolation.',
        'Conditional · after entry fill — not immediately executable.',
      ],
      activation: 'conditional_after_fill',
    })
  })

  const stopSz = roundDownToLot(plan.totalBase, instrument.lotSz)
  legs.push({
    kind: 'exit_stop_market',
    side: 'sell',
    ordType: 'stop-market',
    triggerPx: plan.stop.triggerPx,
    sz: stopSz,
    compatibility: knowledgeToCompatibility(capabilities.conditionalStopMarket),
    notes: [
      'Paper-shaped stop-market exit mapping on OKX Spot is not established as DOCUMENTED for this bundle.',
      'Conditional · after entry fill — not immediately executable.',
    ],
    activation: 'conditional_after_fill',
  })

  if (residualBase > 0) warnings.push('residual_base')

  // Strategy-level: Paper-shaped shared protection (stop + TPs) is UNVERIFIED on OKX.
  // Never aggregate leg statuses into this verdict.
  const hasSharedExitBundle = plan.takeProfits.length >= 1
  const strategyCompatibility: ExchangeCompatibility = hasSharedExitBundle
    ? 'UNVERIFIED'
    : knowledgeToCompatibility(capabilities.conditionalStopMarket)

  return {
    plan,
    legs,
    strategyCompatibility,
    executionReady: false,
    warnings,
    residualBase,
    strategyNotes: [...STRATEGY_NOTES],
  }
}
