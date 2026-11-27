import { describe, expect, it } from 'vitest'

import { formatHorizonKind, resolveAnalysisHorizon, type AnalysisDocument } from './analysisSchemas'

const base = (overrides: Partial<AnalysisDocument> = {}): AnalysisDocument => ({
  id: 'a1',
  asset: 'BTC',
  marketBias: 'bearish',
  summary: 'Summary',
  thesis: 'Thesis',
  analyzedAt: '2026-11-22',
  createdAt: '2026-11-22',
  sourceVideoIds: ['v1'],
  priceZones: [],
  ...overrides,
})

describe('resolveAnalysisHorizon', () => {
  it('uses explicit horizon from Grok', () => {
    const resolved = resolveAnalysisHorizon(
      base({
        horizon: {
          kind: 'mixed',
          reason: '30m resistance box beside a long-term model floor.',
        },
      }),
    )
    expect(resolved.source).toBe('explicit')
    expect(resolved.kind).toBe('mixed')
    expect(formatHorizonKind(resolved.kind)).toBe('mixed')
  })

  it('infers short-term from zone timeframes', () => {
    const resolved = resolveAnalysisHorizon(
      base({
        priceZones: [{ kind: 'resistance', low: 1, high: 1.1, timeframe: '30m' }],
      }),
    )
    expect(resolved.source).toBe('inferred')
    expect(resolved.kind).toBe('short_term')
  })

  it('infers mixed when short and long zone timeframes both appear', () => {
    const resolved = resolveAnalysisHorizon(
      base({
        priceZones: [
          { kind: 'resistance', low: 1, high: 1.1, timeframe: '4h' },
          { kind: 'support', low: 0.5, high: 0.6, timeframe: 'weekly' },
        ],
      }),
    )
    expect(resolved.kind).toBe('mixed')
    expect(resolved.source).toBe('inferred')
  })
})
