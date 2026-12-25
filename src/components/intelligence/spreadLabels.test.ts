import { describe, expect, it } from 'vitest'

import { spreadLabels } from './spreadLabels'

describe('spreadLabels', () => {
  it('leaves labels with enough room where they are', () => {
    expect(spreadLabels([80, 10, 40], 16, 0, 100)).toEqual([80, 10, 40])
  })

  it('moves close labels apart around their center, in order', () => {
    expect(spreadLabels([52, 48], 16, 0, 100)).toEqual([58, 42])
  })

  it('stays inside the bounds', () => {
    expect(spreadLabels([0, 1, 2], 16, 0, 100)).toEqual([0, 16, 32])
    expect(spreadLabels([99, 100], 16, 0, 100)).toEqual([84, 100])
  })

  it('tightens the gap when there are too many labels', () => {
    const placed = spreadLabels(
      Array.from({ length: 11 }, () => 50),
      16,
      0,
      100,
    )
    expect(placed[0]).toBeCloseTo(0)
    expect(placed[10]).toBeCloseTo(100)
  })
})
