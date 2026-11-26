import type { ChartInterval, ChartRange } from './types'

const LIMITS: Record<ChartInterval, Record<ChartRange, number>> = {
  '15m': { '1M': 1000, '3M': 1000, '6M': 1000, '1Y': 1000, ALL: 1000 },
  '4h': { '1M': 180, '3M': 540, '6M': 1000, '1Y': 1000, ALL: 1000 },
  '1d': { '1M': 30, '3M': 90, '6M': 180, '1Y': 365, ALL: 1000 },
  '1w': { '1M': 8, '3M': 16, '6M': 30, '1Y': 52, ALL: 200 },
  '1M': { '1M': 2, '3M': 4, '6M': 8, '1Y': 12, ALL: 60 },
}

export function isChartInterval(value: string): value is ChartInterval {
  return value === '15m' || value === '4h' || value === '1d' || value === '1w' || value === '1M'
}

export function isChartRange(value: string): value is ChartRange {
  return value === '1M' || value === '3M' || value === '6M' || value === '1Y' || value === 'ALL'
}

export function candleLimitFor(interval: ChartInterval, range: ChartRange): number {
  return LIMITS[interval][range]
}
