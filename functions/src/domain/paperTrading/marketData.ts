import type { MarketClient } from '../market/client'
import type { SpotQuote } from '../market/types'
import { toMoneyString } from './money'
import { PAPER_TIMEFRAME } from './schema'

export type DecimalOHLCVCandle = {
  openTime: number
  open: string
  high: string
  low: string
  close: string
  volume: string
}

export type MarketPrice = {
  symbol: string
  price: string
  fetchedAt: string
}

export type MarketDataProvider = {
  fetchOHLCV: (input: {
    symbol: string
    timeframe: typeof PAPER_TIMEFRAME
    since: number
    limit?: number
  }) => Promise<DecimalOHLCVCandle[]>
  /** Prices that could be loaded; symbols without a current price are left out. */
  fetchLatestPrices: (symbols: string[]) => Promise<MarketPrice[]>
  /** Rejects when candles for the pair cannot be loaded right now. */
  assertAvailable: (symbol: string) => Promise<void>
}

export const CANDLE_MS = 15 * 60 * 1000
const OVERLAP_MS = CANDLE_MS

export function parseTradingPair(symbol: string): { asset: string; quote: SpotQuote } {
  const [asset, quoteRaw] = symbol.trim().toUpperCase().split('/')
  if (!asset || !quoteRaw) {
    throw new Error(`Invalid trading pair: ${symbol}`)
  }
  if (quoteRaw !== 'USDT' && quoteRaw !== 'USD') {
    throw new Error(`Unsupported quote currency: ${quoteRaw}`)
  }
  return { asset, quote: quoteRaw }
}

export function isClosedCandle(candle: { openTime: number }, nowMs: number): boolean {
  return candle.openTime + CANDLE_MS <= nowMs
}

export function firstEligibleCandleOpenAfter(orderCreatedAtMs: number): number {
  const boundary = Math.ceil(orderCreatedAtMs / CANDLE_MS) * CANDLE_MS
  // If created exactly on a boundary, that candle is already open — wait for the next.
  if (boundary === orderCreatedAtMs) return orderCreatedAtMs + CANDLE_MS
  return boundary
}

export function normalizeCandles(
  candles: DecimalOHLCVCandle[],
  input: { sinceProcessedOpenTime: number | null; nowMs: number },
): DecimalOHLCVCandle[] {
  const byOpen = new Map<number, DecimalOHLCVCandle>()
  for (const candle of candles) {
    if (!isClosedCandle(candle, input.nowMs)) continue
    if (input.sinceProcessedOpenTime !== null && candle.openTime <= input.sinceProcessedOpenTime) {
      continue
    }
    byOpen.set(candle.openTime, candle)
  }
  return [...byOpen.values()].sort((a, b) => a.openTime - b.openTime)
}

export function createMarketDataProvider(
  client: MarketClient,
  options?: { now?: () => Date },
): MarketDataProvider {
  const now = options?.now ?? (() => new Date())

  return {
    async fetchOHLCV({ symbol, timeframe, since, limit = 500 }) {
      if (timeframe !== PAPER_TIMEFRAME) {
        throw new Error(`Unsupported timeframe: ${timeframe}`)
      }
      const { asset, quote } = parseTradingPair(symbol)
      const fetchSince = Math.max(0, since - OVERLAP_MS)
      const candles = await client.getKlines({
        asset,
        quote,
        interval: '15m',
        limit,
        since: fetchSince,
      })
      return candles.map((candle) => ({
        openTime: candle.openTime,
        open: toMoneyString(candle.open),
        high: toMoneyString(candle.high),
        low: toMoneyString(candle.low),
        close: toMoneyString(candle.close),
        volume: toMoneyString(candle.volume),
      }))
    },

    async fetchLatestPrices(symbols) {
      const fetchedAt = now().toISOString()
      const prices: MarketPrice[] = []
      for (const symbol of symbols) {
        const { asset, quote } = parseTradingPair(symbol)
        const spot = await client.getSpotPrice({ asset, quote, now }).catch(() => null)
        if (spot === null) continue
        prices.push({
          symbol: symbol.trim().toUpperCase(),
          price: toMoneyString(spot.price),
          fetchedAt,
        })
      }
      return prices
    },

    async assertAvailable(symbol) {
      const { asset, quote } = parseTradingPair(symbol)
      await client.getKlines({ asset, quote, interval: PAPER_TIMEFRAME, limit: 1 })
    },
  }
}
