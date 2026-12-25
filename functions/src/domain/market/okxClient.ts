import type { MarketClient } from './client'
import { UnknownSymbolError } from './marketErrors'
import type { Candle, ChartInterval, SpotQuote } from './types'

const OKX_MARKET_URL = 'https://www.okx.com/api/v5/market'
const OKX_PAGE_SIZE = 300
const OKX_UNKNOWN_INSTRUMENT = '51001'
const DAY_MS = 24 * 60 * 60 * 1000

/** UTC bars match Binance candle boundaries. `stepMs` is the shortest possible candle. */
const OKX_BARS: Record<ChartInterval, { bar: string; stepMs: number }> = {
  '15m': { bar: '15m', stepMs: 15 * 60 * 1000 },
  '4h': { bar: '4H', stepMs: 4 * 60 * 60 * 1000 },
  '1d': { bar: '1Dutc', stepMs: DAY_MS },
  '1w': { bar: '1Wutc', stepMs: 7 * DAY_MS },
  '1M': { bar: '1Mutc', stepMs: 28 * DAY_MS },
}

type OkxResponse = { code?: string; msg?: string; data?: unknown }

type OkxTicker = {
  last?: string
  open24h?: string
  high24h?: string
  low24h?: string
  vol24h?: string
  volCcy24h?: string
}

export function toOkxInstrumentId(asset: string, quote: SpotQuote): string {
  const base = asset.trim().toUpperCase()
  if (base.length === 0) throw new Error('asset is required')
  return `${base}-${quote === 'USD' ? 'USDT' : quote}`
}

function parseCandle(row: unknown): Candle | null {
  if (!Array.isArray(row) || row.length < 6) return null
  const [openTime, open, high, low, close, volume] = row.slice(0, 6).map(Number)
  if (![openTime, open, high, low, close, volume].every((value) => Number.isFinite(value))) {
    return null
  }
  return { openTime, open, high, low, close, volume }
}

/** Public OKX spot data behind the same interface as the Binance client. */
export function createOkxPublicMarketClient(
  fetchImpl: typeof fetch = fetch,
  nowMs: () => number = Date.now,
): MarketClient {
  async function request(path: string, params: Record<string, string>): Promise<unknown[]> {
    const url = new URL(`${OKX_MARKET_URL}/${path}`)
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
    const response = await fetchImpl(url)
    const body = (await response.json()) as OkxResponse
    if (body.code === OKX_UNKNOWN_INSTRUMENT) {
      throw new UnknownSymbolError(`OKX does not list ${params.instId}`)
    }
    if (!response.ok || body.code !== '0' || !Array.isArray(body.data)) {
      throw new Error(body.msg || `OKX ${path} failed (${response.status}) for ${params.instId}`)
    }
    return body.data
  }

  async function getTicker(instId: string): Promise<OkxTicker> {
    const [ticker] = await request('ticker', { instId })
    if (ticker === undefined) throw new Error(`No OKX ticker for ${instId}`)
    return ticker as OkxTicker
  }

  return {
    async getSpotPrice({ asset, quote, now }) {
      const instId = toOkxInstrumentId(asset, quote)
      const price = Number((await getTicker(instId)).last)
      if (!Number.isFinite(price)) throw new Error(`Invalid OKX price for ${instId}`)
      return {
        asset: asset.trim().toUpperCase(),
        quote,
        symbol: instId,
        price,
        source: 'okx_public',
        fetchedAt: (now ?? (() => new Date()))().toISOString(),
      }
    },

    async getKlines({ asset, quote, interval, limit, since }) {
      const instId = toOkxInstrumentId(asset, quote)
      const { bar, stepMs } = OKX_BARS[interval]
      const capped = Math.min(Math.max(Math.floor(limit), 1), 1000)
      const byOpenTime = new Map<number, Candle>()

      // OKX returns newest first; `after` and `before` are exclusive open-time bounds.
      const load = async (bounds: Record<string, string>, pageSize: number): Promise<Candle[]> => {
        const rows = await request('history-candles', {
          instId,
          bar,
          limit: String(pageSize),
          ...bounds,
        })
        const candles = rows.map(parseCandle).filter((row): row is Candle => row !== null)
        for (const candle of candles) byOpenTime.set(candle.openTime, candle)
        return candles
      }

      if (since !== undefined && Number.isFinite(since)) {
        let windowStart = Math.floor(since)
        while (byOpenTime.size < capped && windowStart <= nowMs()) {
          const windowEnd = windowStart + OKX_PAGE_SIZE * stepMs
          await load({ before: String(windowStart - 1), after: String(windowEnd) }, OKX_PAGE_SIZE)
          windowStart = windowEnd
        }
      } else {
        let oldest: number | null = null
        while (byOpenTime.size < capped) {
          const pageSize = Math.min(OKX_PAGE_SIZE, capped - byOpenTime.size)
          const page = await load(oldest === null ? {} : { after: String(oldest) }, pageSize)
          if (page.length === 0) break
          oldest = Math.min(...page.map((candle) => candle.openTime))
          if (page.length < pageSize) break
        }
      }

      const candles = [...byOpenTime.values()]
        .sort((a, b) => a.openTime - b.openTime)
        .slice(0, capped)
      if (candles.length === 0) throw new Error(`No klines returned for ${instId}`)
      return candles
    },

    async get24hTicker({ asset, quote, now }) {
      const instId = toOkxInstrumentId(asset, quote)
      const ticker = await getTicker(instId)
      const lastPrice = Number(ticker.last)
      const openPrice = Number(ticker.open24h)
      const result = {
        symbol: instId,
        lastPrice,
        priceChangePercent: ((lastPrice - openPrice) / openPrice) * 100,
        highPrice: Number(ticker.high24h),
        lowPrice: Number(ticker.low24h),
        volume: Number(ticker.vol24h),
        quoteVolume: Number(ticker.volCcy24h),
        fetchedAt: (now ?? (() => new Date()))().toISOString(),
      }
      if (
        !Object.values(result).every((value) => typeof value === 'string' || Number.isFinite(value))
      ) {
        throw new Error(`Invalid OKX 24h ticker for ${instId}`)
      }
      return result
    },
  }
}
