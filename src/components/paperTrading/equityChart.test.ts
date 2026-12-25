import { describe, expect, it } from 'vitest'

import { buildEquityChart } from './equityChart'

const snap = (day: string, portfolioValue: string) => ({
  timestamp: `2026-12-${day}T00:00:00.000Z`,
  portfolioValue,
})

describe('buildEquityChart', () => {
  it('spaces points by time, not by index', () => {
    const chart = buildEquityChart(
      [snap('01', '100'), snap('02', '150'), snap('11', '200')],
      100,
      null,
    )
    expect(chart?.points).toBe('0.00,100.00 10.00,50.00 100.00,0.00')
    expect(chart).toMatchObject({ high: 200, low: 100, startY: 100 })
  })

  it('keeps only the chosen range', () => {
    const chart = buildEquityChart([snap('01', '1'), snap('10', '100'), snap('11', '100')], 100, 7)
    expect(chart).toMatchObject({ from: '2026-12-10T00:00:00.000Z', low: 100, startY: 50 })
  })

  it('needs two points in time', () => {
    expect(buildEquityChart([], 100, null)).toBeNull()
    expect(buildEquityChart([snap('01', '100')], 100, null)).toBeNull()
    expect(buildEquityChart([snap('01', '100'), snap('20', '100')], 100, 7)).toBeNull()
  })
})
