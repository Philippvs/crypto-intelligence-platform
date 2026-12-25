import { UnknownSymbolError } from './marketErrors'
import type { Candle, ChartInterval, SpotPrice, SpotQuote, Ticker24h } from './types'

export type MarketClient = {
  getSpotPrice: (input: { asset: string; quote: SpotQuote; now?: () => Date }) => Promise<SpotPrice>
  getKlines: (input: {
    asset: string
    quote: SpotQuote
    interval: ChartInterval
    limit: number
    /** Inclusive start time in ms (Binance `startTime`). */
    since?: number
  }) => Promise<Candle[]>
  get24hTicker: (input: { asset: string; quote: SpotQuote; now?: () => Date }) => Promise<Ticker24h>
}

type BinancePriceResponse = {
  symbol?: string
  price?: string
  msg?: string
  code?: number
}

type Binance24hResponse = {
  code?: number
  symbol?: string
  lastPrice?: string
  priceChangePercent?: string
  highPrice?: string
  lowPrice?: string
  volume?: string
  quoteVolume?: string
  msg?: string
}

export function toBinanceSymbol(asset: string, quote: SpotQuote): string {
  const base = asset.trim().toUpperCase()
  if (base.length === 0) throw new Error('asset is required')
  const marketQuote = quote === 'USD' ? 'USDT' : quote
  return `${base}${marketQuote}`
}

const BINANCE_UNKNOWN_SYMBOL = -1121

function assertKnownSymbol(body: unknown, symbol: string): void {
  if (
    typeof body === 'object' &&
    body !== null &&
    'code' in body &&
    body.code === BINANCE_UNKNOWN_SYMBOL
  ) {
    throw new UnknownSymbolError(`Binance does not list ${symbol}`)
  }
}

function parseKlineRow(row: unknown): Candle | null {
  if (!Array.isArray(row) || row.length < 6) return null
  const openTime = Number(row[0])
  const open = Number(row[1])
  const high = Number(row[2])
  const low = Number(row[3])
  const close = Number(row[4])
  const volume = Number(row[5])
  if (![openTime, open, high, low, close, volume].every((value) => Number.isFinite(value))) {
    return null
  }
  return { openTime, open, high, low, close, volume }
}

export function createBinancePublicMarketClient(fetchImpl: typeof fetch = fetch): MarketClient {
  return {
    async getSpotPrice({ asset, quote, now }) {
      const symbol = toBinanceSymbol(asset, quote)
      const url = new URL('https://api.binance.com/api/v3/ticker/price')
      url.searchParams.set('symbol', symbol)

      const response = await fetchImpl(url)
      const body = (await response.json()) as BinancePriceResponse
      assertKnownSymbol(body, symbol)
      if (!response.ok) {
        throw new Error(body.msg ?? `Binance price failed (${response.status}) for ${symbol}`)
      }

      const price = Number(body.price)
      if (!Number.isFinite(price)) {
        throw new Error(`Invalid Binance price for ${symbol}`)
      }

      const fetchedAt = (now ?? (() => new Date()))().toISOString()
      return {
        asset: asset.trim().toUpperCase(),
        quote,
        symbol,
        price,
        source: 'binance_public',
        fetchedAt,
      }
    },

    async getKlines({ asset, quote, interval, limit, since }) {
      const symbol = toBinanceSymbol(asset, quote)
      const capped = Math.min(Math.max(Math.floor(limit), 1), 1000)
      const url = new URL('https://api.binance.com/api/v3/klines')
      url.searchParams.set('symbol', symbol)
      url.searchParams.set('interval', interval)
      url.searchParams.set('limit', String(capped))
      if (since !== undefined && Number.isFinite(since)) {
        url.searchParams.set('startTime', String(Math.floor(since)))
      }

      const response = await fetchImpl(url)
      const body = (await response.json()) as unknown
      assertKnownSymbol(body, symbol)
      if (!response.ok) {
        const msg =
          typeof body === 'object' && body !== null && 'msg' in body
            ? String((body as { msg: unknown }).msg)
            : `Binance klines failed (${response.status}) for ${symbol}`
        throw new Error(msg)
      }
      if (!Array.isArray(body)) {
        throw new Error(`Invalid Binance klines payload for ${symbol}`)
      }

      const candles: Candle[] = []
      for (const row of body) {
        const candle = parseKlineRow(row)
        if (candle !== null) candles.push(candle)
      }
      if (candles.length === 0) {
        throw new Error(`No klines returned for ${symbol}`)
      }
      return candles
    },

    async get24hTicker({ asset, quote, now }) {
      const symbol = toBinanceSymbol(asset, quote)
      const url = new URL('https://api.binance.com/api/v3/ticker/24hr')
      url.searchParams.set('symbol', symbol)
      const response = await fetchImpl(url)
      const body = (await response.json()) as Binance24hResponse
      assertKnownSymbol(body, symbol)
      if (!response.ok) {
        throw new Error(body.msg ?? `Binance 24h ticker failed (${response.status}) for ${symbol}`)
      }

      const lastPrice = Number(body.lastPrice)
      const priceChangePercent = Number(body.priceChangePercent)
      const highPrice = Number(body.highPrice)
      const lowPrice = Number(body.lowPrice)
      const volume = Number(body.volume)
      const quoteVolume = Number(body.quoteVolume)
      if (
        ![lastPrice, priceChangePercent, highPrice, lowPrice, volume, quoteVolume].every((n) =>
          Number.isFinite(n),
        )
      ) {
        throw new Error(`Invalid Binance 24h ticker for ${symbol}`)
      }

      return {
        symbol,
        lastPrice,
        priceChangePercent,
        highPrice,
        lowPrice,
        volume,
        quoteVolume,
        fetchedAt: (now ?? (() => new Date()))().toISOString(),
      }
    },
  }
}
