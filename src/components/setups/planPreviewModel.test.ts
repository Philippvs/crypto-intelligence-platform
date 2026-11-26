import { describe, expect, it } from 'vitest'

import { buildSpotOrderPlan } from '../../data/buildSpotOrderPlan'
import {
  THEORETICAL_METRICS_LABEL,
  buildOpenTradePreviewModel,
} from './planPreviewModel'

function samplePlan() {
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

describe('buildOpenTradePreviewModel', () => {
  it('OKX model is not executionReady and uses theoretical metrics label', () => {
    const model = buildOpenTradePreviewModel({ venue: 'okx', plan: samplePlan() })
    expect(model.venue).toBe('okx')
    expect(model.executionReady).toBe(false)
    expect(model.metricsLabel).toBe(THEORETICAL_METRICS_LABEL)
    expect(model.metricsTone).toBe('neutral')
    expect(model.strategyCompatibility).toBe('UNVERIFIED')
    expect(model.showStrategyBanner).toBe(true)
  })

  it('OKX exit rows stay Paper-shaped with conditional_after_fill', () => {
    const model = buildOpenTradePreviewModel({ venue: 'okx', plan: samplePlan() })
    expect(model.exitLegs.length).toBeGreaterThan(0)
    expect(model.exitLegs.every((l) => l.activation === 'conditional_after_fill')).toBe(true)
    expect(model.exitActivationLabel).toBe('Conditional · after entry fill')
  })

  it('Paper model keeps profit tone and no OKX strategy banner', () => {
    const model = buildOpenTradePreviewModel({ venue: 'paper', plan: samplePlan() })
    expect(model.executionReady).toBe(true)
    expect(model.metricsTone).toBe('profit')
    expect(model.showStrategyBanner).toBe(false)
    expect(model.okxPreview).toBeNull()
  })
})
