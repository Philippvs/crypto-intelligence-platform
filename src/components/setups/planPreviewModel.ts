import type { SpotOrderPlanOk } from '../../data/buildSpotOrderPlan'
import type { ExchangeCompatibility } from '../../data/exchangeCompatibility'
import {
  validateOkxSpotPreview,
  type AnnotatedPreviewLeg,
  type ValidateOkxSpotPreviewResult,
} from '../../data/validateOkxSpotPreview'

export const THEORETICAL_METRICS_LABEL =
  'Theoretical strategy metrics · based on planned full-ladder quantities'

export const EXIT_ACTIVATION_LABEL = 'Conditional · after entry fill'

export type OpenTradePreviewModel = {
  venue: 'okx' | 'paper'
  plan: SpotOrderPlanOk
  okxPreview: ValidateOkxSpotPreviewResult | null
  executionReady: boolean
  strategyCompatibility: ExchangeCompatibility | null
  strategyNotes: string[]
  showStrategyBanner: boolean
  metricsLabel: string | null
  metricsTone: 'profit' | 'neutral'
  exitLegs: AnnotatedPreviewLeg[]
  entryLegs: AnnotatedPreviewLeg[]
  exitActivationLabel: string
  residualBase: number
  showResidualWarning: boolean
  warnings: ValidateOkxSpotPreviewResult['warnings']
}

export function buildOpenTradePreviewModel(input: {
  venue: 'okx' | 'paper'
  plan: SpotOrderPlanOk
}): OpenTradePreviewModel {
  if (input.venue === 'paper') {
    return {
      venue: 'paper',
      plan: input.plan,
      okxPreview: null,
      executionReady: true,
      strategyCompatibility: null,
      strategyNotes: [],
      showStrategyBanner: false,
      metricsLabel: null,
      metricsTone: 'profit',
      exitLegs: [],
      entryLegs: [],
      exitActivationLabel: EXIT_ACTIVATION_LABEL,
      residualBase: 0,
      showResidualWarning: false,
      warnings: [],
    }
  }

  const okxPreview = validateOkxSpotPreview({ plan: input.plan })
  return {
    venue: 'okx',
    plan: input.plan,
    okxPreview,
    executionReady: okxPreview.executionReady,
    strategyCompatibility: okxPreview.strategyCompatibility,
    strategyNotes: okxPreview.strategyNotes,
    showStrategyBanner: true,
    metricsLabel: THEORETICAL_METRICS_LABEL,
    metricsTone: 'neutral',
    exitLegs: okxPreview.legs.filter(
      (l) => l.kind === 'exit_take_profit_limit' || l.kind === 'exit_stop_market',
    ),
    entryLegs: okxPreview.legs.filter((l) => l.kind === 'entry_limit_buy'),
    exitActivationLabel: EXIT_ACTIVATION_LABEL,
    residualBase: okxPreview.residualBase,
    showResidualWarning:
      okxPreview.residualBase > 0 || okxPreview.warnings.includes('residual_base'),
    warnings: okxPreview.warnings,
  }
}
