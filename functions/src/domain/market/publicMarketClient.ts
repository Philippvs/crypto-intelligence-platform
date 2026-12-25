import { createBinancePublicMarketClient, type MarketClient } from './client'
import { UnknownSymbolError, UnsupportedMarketError } from './marketErrors'
import { createOkxPublicMarketClient } from './okxClient'
import { createResilientFetch } from './resilientFetch'
import type { SpotQuote } from './types'

/** Exchanges keep serving the last price of delisted pairs; only recent candles prove trading. */
const MAX_CANDLE_AGE_MS = 24 * 60 * 60 * 1000

/**
 * Uses the first client that currently trades a pair. The choice is made once per pair and
 * instance, so prices and candles of one request never mix exchanges.
 */
export function createFallbackMarketClient(
  clients: readonly MarketClient[],
  nowMs: () => number = Date.now,
): MarketClient {
  const choices = new Map<string, Promise<MarketClient>>()

  async function choose(asset: string, quote: SpotQuote): Promise<MarketClient> {
    let temporaryError: unknown = null
    for (const client of clients) {
      try {
        const candles = await client.getKlines({ asset, quote, interval: '15m', limit: 1 })
        const newest = candles[candles.length - 1]
        if (newest !== undefined && nowMs() - newest.openTime <= MAX_CANDLE_AGE_MS) return client
      } catch (error) {
        if (!(error instanceof UnknownSymbolError)) temporaryError = error
      }
    }
    if (temporaryError !== null) throw temporaryError
    throw new UnsupportedMarketError(
      `${asset.trim().toUpperCase()}/${quote} is not traded on Binance or OKX`,
    )
  }

  function clientFor(asset: string, quote: SpotQuote): Promise<MarketClient> {
    const key = `${asset.trim().toUpperCase()}/${quote}`
    const known = choices.get(key)
    if (known !== undefined) return known
    const choice = choose(asset, quote)
    choices.set(key, choice)
    // Do not remember failures: the next call may succeed.
    choice.catch(() => choices.delete(key))
    return choice
  }

  return {
    getSpotPrice: async (input) => (await clientFor(input.asset, input.quote)).getSpotPrice(input),
    getKlines: async (input) => (await clientFor(input.asset, input.quote)).getKlines(input),
    get24hTicker: async (input) => (await clientFor(input.asset, input.quote)).get24hTicker(input),
  }
}

/** Binance first, OKX for pairs Binance does not trade or while Binance is unreachable. */
export function createPublicMarketClient(): MarketClient {
  const resilientFetch = createResilientFetch()
  return createFallbackMarketClient([
    createBinancePublicMarketClient(resilientFetch),
    createOkxPublicMarketClient(resilientFetch),
  ])
}
