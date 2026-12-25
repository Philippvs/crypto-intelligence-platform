import { describe, expect, it } from 'vitest'

import type { MarketOverview } from '../../data/marketSchemas'
import { buildChartLayout, computeYDomain, selectFocusZones } from './zoneChartMath'

const sampleOverview = (): MarketOverview => ({
  spot: {
    asset: 'XRP',
    quote: 'USDT',
    symbol: 'XRPUSDT',
    price: 0.92,
    source: 'binance_public',
    fetchedAt: '2026-11-22T00:00:00.000Z',
  },
  ticker24h: {
    symbol: 'XRPUSDT',
    lastPrice: 0.92,
    priceChangePercent: -1.5,
    highPrice: 0.95,
    lowPrice: 0.9,
    volume: 1e6,
    quoteVolume: 9e5,
    fetchedAt: '2026-11-22T00:00:00.000Z',
  },
  analysisId: 'a1',
  asset: 'XRP',
  zones: [
    {
      zone: { id: 's-short', kind: 'support', low: 0.88, high: 0.9, timeframe: '4h' },
      position: 'above',
      distance: 0.02,
      distancePct: 2,
    },
    {
      zone: { id: 'r-short', kind: 'resistance', low: 0.95, high: 0.98, timeframe: '30m' },
      position: 'below',
      distance: -0.03,
      distancePct: -3,
    },
    {
      zone: { id: 's-long', kind: 'support', low: 0.7, high: 0.75, timeframe: 'weekly' },
      position: 'above',
      distance: 0.17,
      distancePct: 18,
    },
    {
      zone: { id: 'r-long', kind: 'resistance', low: 1.5, high: 1.7, timeframe: 'monthly' },
      position: 'below',
      distance: -0.58,
      distancePct: -40,
    },
  ],
  series: {
    interval: '1d',
    range: '6M',
    candles: [
      { openTime: 1, open: 0.88, high: 0.9, low: 0.87, close: 0.89, volume: 10 },
      { openTime: 2, open: 0.89, high: 0.93, low: 0.88, close: 0.92, volume: 12 },
      { openTime: 3, open: 0.92, high: 0.94, low: 0.9, close: 0.91, volume: 11 },
    ],
  },
  trends: [
    { timeframe: '4h', bias: 'bearish', structure: 'lower_highs' },
    { timeframe: '1d', bias: 'bearish', structure: 'lower_lows' },
    { timeframe: '1w', bias: 'neutral', structure: 'consolidation' },
    { timeframe: '1M', bias: 'bullish', structure: 'higher_highs' },
  ],
  summary: {
    insideKinds: [],
    nearestSupport: null,
    nearestResistance: null,
  },
})

describe('zoneChartMath horizon filters', () => {
  it('selects only short-term nearest support and resistance', () => {
    const focus = selectFocusZones(sampleOverview(), 'short_term')
    expect(focus.map((row) => row.zone.id).sort()).toEqual(['r-short', 's-short'])
  })

  it('selects long-term nearest pair plus deeper supports', () => {
    const overview = sampleOverview()
    overview.zones.push({
      zone: {
        id: 's-deep',
        kind: 'support',
        low: 0.45,
        high: 0.5,
        timeframe: 'not specified',
        label: 'C-wave / power-law floor',
      },
      position: 'above',
      distance: 0.42,
      distancePct: 45,
    })
    const focus = selectFocusZones(overview, 'long_term')
    expect(focus.map((row) => row.zone.id).sort()).toEqual(['r-long', 's-deep', 's-long'])
  })

  it('keeps unlabeled "not specified" supports on the long-term map', () => {
    const overview = sampleOverview()
    overview.zones.push({
      zone: {
        id: 's-blank',
        kind: 'support',
        low: 0.4,
        high: 0.48,
        timeframe: 'not specified',
      },
      position: 'above',
      distance: 0.44,
      distancePct: 48,
    })
    const focus = selectFocusZones(overview, 'long_term')
    expect(focus.map((row) => row.zone.id)).toContain('s-blank')
    expect(selectFocusZones(overview, 'short_term').map((row) => row.zone.id)).not.toContain(
      's-blank',
    )
  })

  it('selects short and long pairs for all/mixed', () => {
    const focus = selectFocusZones(sampleOverview(), 'all')
    expect(focus.map((row) => row.zone.id).sort()).toEqual([
      'r-long',
      'r-short',
      's-long',
      's-short',
    ])
  })

  it('scales y from candle highs/lows + focus zones', () => {
    const overview = sampleOverview()
    const focus = selectFocusZones(overview, 'short_term')
    const { yMin, yMax } = computeYDomain(overview.series.candles, overview.spot.price, focus)
    expect(yMax).toBeLessThan(1.2)
    expect(yMin).toBeGreaterThan(0.8)
  })

  it('builds candle points with filtered focus zones', () => {
    const layout = buildChartLayout(sampleOverview(), 1000, 400, 'short_term')
    expect(layout.points).toHaveLength(3)
    expect(layout.focusZones).toHaveLength(2)
    expect(layout.focusZones.every((zone) => zone.horizonBucket === 'short_term')).toBe(true)
  })
})

describe('zoomed layout', () => {
  const withCandles = (): MarketOverview => {
    const overview = sampleOverview()
    overview.series.candles = Array.from({ length: 20 }, (_, index) => ({
      openTime: index * 100,
      open: index < 10 ? 0.5 : 0.9,
      high: index < 10 ? 0.52 : 0.93,
      low: index < 10 ? 0.48 : 0.88,
      close: index < 10 ? 0.51 : 0.92,
      volume: index < 10 ? 5 : 50,
    }))
    return overview
  }

  it('fits price and volume to the visible candles, away from spot and zones', () => {
    const layout = buildChartLayout(withCandles(), 1000, 400, 'all', { from: 0, to: 999 })
    expect(layout.isZoomed).toBe(true)
    expect(layout.points).toHaveLength(10)
    expect(layout.yMax).toBeLessThan(0.55)
    expect(layout.yMin).toBeGreaterThan(0.45)
    expect(layout.volumeMax).toBe(5)
    expect(layout.spotInView).toBe(false)
    expect(layout.focusZones).toEqual([])
  })

  it('keeps zones and spot that fall inside the visible prices', () => {
    const layout = buildChartLayout(withCandles(), 1000, 400, 'short_term', {
      from: 1000,
      to: 1999,
    })
    expect(layout.spotInView).toBe(true)
    expect(layout.focusZones.map((zone) => zone.role)).toEqual(['support'])
  })

  it('keeps the full scale without a zoom', () => {
    const overview = withCandles()
    const layout = buildChartLayout(overview, 1000, 400, 'short_term')
    const full = computeYDomain(
      overview.series.candles,
      overview.spot.price,
      selectFocusZones(overview, 'short_term'),
    )
    expect(layout.isZoomed).toBe(false)
    expect({ yMin: layout.yMin, yMax: layout.yMax }).toEqual(full)
  })
})
