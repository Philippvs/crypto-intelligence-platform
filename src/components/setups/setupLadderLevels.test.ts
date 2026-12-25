import { describe, expect, it } from 'vitest'

import { buildSetupLadder } from './setupLadderLevels'

const setup = { entryLow: 40, entryHigh: 42, stop: 38, targets: [52, 56] }
const kinds = (spot: number | null) =>
  buildSetupLadder(setup, spot).map((level) => `${level.kind} ${level.price}`)

describe('buildSetupLadder', () => {
  it('orders levels like a price ladder with the current price in place', () => {
    expect(kinds(50)).toEqual(['target 56', 'target 52', 'now 50', 'entry 40', 'stop 38'])
    expect(kinds(39)).toEqual(['target 56', 'target 52', 'entry 40', 'now 39', 'stop 38'])
  })

  it('says when the price is inside the entry zone', () => {
    expect(buildSetupLadder(setup, 41)[3]).toMatchObject({
      kind: 'now',
      label: 'Now, in entry zone',
    })
  })

  it('works without price, stop, or targets', () => {
    expect(buildSetupLadder({ entryLow: 1, entryHigh: 2 }, null)).toHaveLength(1)
  })
})
