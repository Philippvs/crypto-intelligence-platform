import { describe, expect, it } from 'vitest'

import { compareSpotToEntry } from './tradeSetupSchemas'

describe('compareSpotToEntry', () => {
  it('classifies below / inside / above', () => {
    expect(compareSpotToEntry(50, 57, 60).position).toBe('below')
    expect(compareSpotToEntry(58, 57, 60).position).toBe('inside')
    expect(compareSpotToEntry(62, 57, 60).position).toBe('above')
  })
})
