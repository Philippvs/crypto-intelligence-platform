import * as v from 'valibot'

import { optionalNullableString } from './schemas'

export const chartIntervalSchema = v.picklist(['4h', '1d', '1w', '1M'] as const)
export const chartRangeSchema = v.picklist(['1M', '3M', '6M', '1Y', 'ALL'] as const)
export type ChartInterval = v.InferOutput<typeof chartIntervalSchema>
export type ChartRange = v.InferOutput<typeof chartRangeSchema>

/** Zoomed time window in UTC milliseconds, both ends inclusive. */
export type ChartZoom = { from: number; to: number }

const zoneSchema = v.object({
  id: v.string(),
  kind: v.string(),
  label: optionalNullableString,
  low: v.number(),
  high: v.number(),
  note: optionalNullableString,
  timeframe: optionalNullableString,
})

const zoneComparisonSchema = v.object({
  zone: zoneSchema,
  position: v.picklist(['below', 'inside', 'above'] as const),
  distance: v.number(),
  distancePct: v.number(),
})

const candleSchema = v.object({
  openTime: v.number(),
  open: v.number(),
  high: v.number(),
  low: v.number(),
  close: v.number(),
  volume: v.number(),
})

export type Candle = v.InferOutput<typeof candleSchema>

const ticker24hSchema = v.object({
  symbol: v.string(),
  lastPrice: v.number(),
  priceChangePercent: v.number(),
  highPrice: v.number(),
  lowPrice: v.number(),
  volume: v.number(),
  quoteVolume: v.number(),
  fetchedAt: v.string(),
})

const trendSchema = v.object({
  timeframe: chartIntervalSchema,
  bias: v.picklist(['bullish', 'bearish', 'neutral'] as const),
  structure: v.picklist([
    'higher_highs',
    'lower_highs',
    'higher_lows',
    'lower_lows',
    'consolidation',
    'insufficient_data',
  ] as const),
})

export const marketOverviewSchema = v.object({
  spot: v.object({
    asset: v.string(),
    quote: v.string(),
    symbol: v.string(),
    price: v.number(),
    source: v.string(),
    fetchedAt: v.string(),
  }),
  ticker24h: v.nullable(ticker24hSchema),
  analysisId: v.nullable(v.string()),
  asset: v.string(),
  zones: v.array(zoneComparisonSchema),
  series: v.object({
    interval: chartIntervalSchema,
    range: chartRangeSchema,
    candles: v.array(candleSchema),
  }),
  trends: v.array(trendSchema),
  summary: v.object({
    insideKinds: v.array(v.string()),
    nearestSupport: v.nullable(zoneComparisonSchema),
    nearestResistance: v.nullable(zoneComparisonSchema),
  }),
})

export type MarketOverview = v.InferOutput<typeof marketOverviewSchema>
