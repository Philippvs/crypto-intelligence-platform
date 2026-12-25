import { describe, expect, it } from 'vitest'

import type { Candle } from '../../data/marketSchemas'
import {
  buildTimeTicks,
  formatPeriod,
  selectVisibleCandles,
  summarizeSelection,
  zoomForSelection,
} from './chartZoom'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const START = Date.UTC(2026, 9, 1)

function candlesEvery(step: number, count: number, start = START): Candle[] {
  return Array.from({ length: count }, (_, index) => ({
    openTime: start + index * step,
    open: 100 + index,
    high: 102 + index,
    low: 99 + index,
    close: 101 + index,
    volume: 1,
  }))
}

describe('zoom window', () => {
  const candles = candlesEvery(DAY, 30)

  it('round-trips a selection to exactly the selected candles', () => {
    const zoom = zoomForSelection(candles, 10, 19)
    expect(zoom).toEqual({ from: START + 10 * DAY, to: START + 20 * DAY - 1 })
    const visible = selectVisibleCandles(candles, zoom ?? undefined)
    expect(visible.isZoomed).toBe(true)
    expect(visible.candles).toEqual(candles.slice(10, 20))
  })

  it('accepts a selection dragged from right to left', () => {
    expect(zoomForSelection(candles, 19, 10)).toEqual(zoomForSelection(candles, 10, 19))
  })

  it('rejects fewer than five candles', () => {
    expect(zoomForSelection(candles, 3, 6)).toBeNull()
    expect(zoomForSelection(candles, 3, 7)).not.toBeNull()
  })

  it('includes the newest candle when it is selected', () => {
    const zoom = zoomForSelection(candles, 25, 29)
    expect(selectVisibleCandles(candles, zoom ?? undefined).candles).toEqual(candles.slice(25))
  })

  it('stays in place when a refresh adds a candle', () => {
    const zoom = zoomForSelection(candles, 25, 29) ?? undefined
    const refreshed = candlesEvery(DAY, 31)
    expect(selectVisibleCandles(refreshed, zoom).candles).toHaveLength(5)
  })

  it('covers the same days after switching the interval', () => {
    const zoom = zoomForSelection(candles, 10, 19) ?? undefined
    const fourHour = selectVisibleCandles(candlesEvery(4 * HOUR, 180), zoom)
    expect(fourHour.candles).toHaveLength(60)
    expect(fourHour.candles[0]?.openTime).toBe(START + 10 * DAY)
  })

  it('shows everything for a missing, reversed or outdated window', () => {
    for (const zoom of [undefined, { from: 9, to: 1 }, { from: 1, to: 2 }]) {
      expect(selectVisibleCandles(candles, zoom)).toEqual({ candles, isZoomed: false })
    }
  })
})

describe('selection summary', () => {
  it('names period, candle count and change from first open to last close', () => {
    expect(summarizeSelection(candlesEvery(DAY, 30), 19, 10, '1d')).toEqual({
      period: '11 Oct – 20 Oct 2026',
      detail: '10 candles · +9.1%',
    })
  })
})

describe('time labels', () => {
  it('formats periods to the precision of the interval', () => {
    const november = Date.UTC(2026, 10, 3, 8)
    expect(formatPeriod(START, november, '1d')).toBe('1 Oct – 3 Nov 2026')
    expect(formatPeriod(START, START + 20 * HOUR, '4h')).toBe(
      '1 Oct, 00:00 – 1 Oct 2026, 20:00 UTC',
    )
    expect(formatPeriod(Date.UTC(2025, 11, 1), november, '1M')).toBe('Dec 2025 – Nov 2026')
    expect(formatPeriod(Date.UTC(2025, 11, 30), november, '1d')).toBe('30 Dec 2025 – 3 Nov 2026')
  })

  it('uses finer labels for shorter spans', () => {
    const labels = (candles: Candle[]) =>
      buildTimeTicks(candles.map((candle) => candle.openTime)).map((tick) => tick.label)
    expect(labels(candlesEvery(4 * HOUR, 8))).toEqual([
      '04:00',
      '08:00',
      '12:00',
      '16:00',
      '20:00',
      '2 Oct',
      '04:00',
    ])
    expect(labels(candlesEvery(DAY, 150))).toEqual(['Nov', 'Dec', '2027', 'Feb'])
  })

  it('never crowds the axis', () => {
    for (const [step, count] of [
      [4 * HOUR, 5],
      [4 * HOUR, 1000],
      [DAY, 5],
      [DAY, 1000],
      [7 * DAY, 200],
      [30.5 * DAY, 60],
    ] as const) {
      const ticks = buildTimeTicks(candlesEvery(step, count).map((candle) => candle.openTime))
      expect(ticks.length).toBeGreaterThanOrEqual(2)
      expect(ticks.length).toBeLessThanOrEqual(8)
    }
    expect(buildTimeTicks([])).toEqual([])
  })
})
