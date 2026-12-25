export type SpotQuote = 'USDT' | 'USD'

export type SpotPrice = {
  asset: string
  quote: SpotQuote
  symbol: string
  price: number
  source: 'binance_public' | 'okx_public'
  fetchedAt: string
}

export type MarketSnapshot = SpotPrice & {
  id: string
  createdAt: string
}

export type ZonePosition = 'below' | 'inside' | 'above'

export type NormalizedPriceZone = {
  id: string
  kind: string
  label?: string
  low: number
  high: number
  note?: string
  timeframe?: string
}

export type ZoneComparison = {
  zone: NormalizedPriceZone
  position: ZonePosition
  /** Signed distance from the nearer edge (0 when inside). Positive = above high, negative = below low. */
  distance: number
  distancePct: number
}

export type Candle = {
  openTime: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

/** @deprecated Prefer Candle; kept for older call sites during migration. */
export type CandleClose = Pick<Candle, 'openTime' | 'close'>

export type ChartInterval = '15m' | '4h' | '1d' | '1w' | '1M'
export type ChartRange = '1M' | '3M' | '6M' | '1Y' | 'ALL'

export type Ticker24h = {
  symbol: string
  lastPrice: number
  priceChangePercent: number
  highPrice: number
  lowPrice: number
  volume: number
  quoteVolume: number
  fetchedAt: string
}

export type TrendStructure =
  | 'higher_highs'
  | 'lower_highs'
  | 'higher_lows'
  | 'lower_lows'
  | 'consolidation'
  | 'insufficient_data'

export type TrendBias = 'bullish' | 'bearish' | 'neutral'

export type TimeframeTrend = {
  timeframe: ChartInterval
  bias: TrendBias
  structure: TrendStructure
}

export type MarketZoneComparisonResult = {
  spot: SpotPrice
  ticker24h: Ticker24h | null
  analysisId: string | null
  asset: string
  zones: ZoneComparison[]
  series: {
    interval: ChartInterval
    range: ChartRange
    candles: Candle[]
  }
  trends: TimeframeTrend[]
  summary: {
    insideKinds: string[]
    nearestSupport: ZoneComparison | null
    nearestResistance: ZoneComparison | null
  }
}
