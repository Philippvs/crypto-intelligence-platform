import { describe, expect, it } from 'vitest'

import { deriveAnalysisStatus, type AnalysisDocument } from './analysisSchemas'

const base = (overrides: Partial<AnalysisDocument> = {}): AnalysisDocument => ({
  id: 'a1',
  asset: 'XRP',
  marketBias: 'bearish',
  summary: 'Summary',
  thesis: 'Thesis',
  analyzedAt: '2026-11-22',
  createdAt: '2026-11-22',
  sourceVideoIds: ['v1'],
  ...overrides,
})

describe('deriveAnalysisStatus', () => {
  it('marks first analysis as NEW', () => {
    expect(deriveAnalysisStatus(base(), undefined)).toBe('NEW')
  })

  it('marks bias change as MODIFIED', () => {
    expect(
      deriveAnalysisStatus(
        base({
          comparison: {
            narrative: 'Bias shifted',
            biasChange: { from: 'neutral', to: 'bearish' },
          },
        }),
        base({ id: 'a0', marketBias: 'neutral' }),
      ),
    ).toBe('MODIFIED')
  })
})
