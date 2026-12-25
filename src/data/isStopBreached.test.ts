import { describe, expect, it } from 'vitest'

import { isStopBreached } from './isStopBreached'

describe('isStopBreached', () => {
  const long = { direction: 'long', entryLow: 100, stop: 95 } as const

  it('flags a long at or below its stop only', () => {
    expect(isStopBreached({ ...long, spot: 94 })).toBe(true)
    expect(isStopBreached({ ...long, spot: 95 })).toBe(true)
    expect(isStopBreached({ ...long, spot: 96 })).toBe(false)
  })

  it('uses the plan fallback stop for a long without one', () => {
    expect(isStopBreached({ ...long, stop: null, spot: 98 })).toBe(true)
    expect(isStopBreached({ ...long, stop: null, spot: 99.5 })).toBe(false)
  })

  it('flags a short at or above its stop', () => {
    const short = { direction: 'short', entryLow: 100, stop: 110 } as const
    expect(isStopBreached({ ...short, spot: 111 })).toBe(true)
    expect(isStopBreached({ ...short, spot: 109 })).toBe(false)
    expect(isStopBreached({ ...short, stop: null, spot: 111 })).toBe(false)
  })

  it('does not flag when spot is unknown', () => {
    expect(isStopBreached({ ...long, spot: null })).toBe(false)
  })
})
