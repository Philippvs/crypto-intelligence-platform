import type { CmcCoin, CoinMarketCapClient } from './client'

const MAX_COINS = 10

/** Figures are null when CoinMarketCap does not know them. */
export type CmcMarket = {
  cmcId: number
  name: string
  symbol: string
  url: string
  rank: number | null
  /** Main chain and address; null for the native coin of a chain. */
  platform: { name: string; contractAddress: string | null } | null
  asOf: string | null
  priceUsd: number | null
  marketCapUsd: number | null
  fdvUsd: number | null
  /** All exchanges, centralized and decentralized. */
  volume24hUsd: number | null
  cexVolume24hUsd: number | null
  dexVolume24hUsd: number | null
  circulatingSupply: number | null
  selfReportedCirculatingSupply: number | null
  selfReportedMarketCapUsd: number | null
  totalSupply: number | null
  maxSupply: number | null
  hasInfiniteSupply: boolean | null
  marketPairCount: number | null
  percentChange24h: number | null
  percentChange7d: number | null
  percentChange30d: number | null
  addedAt: string | null
}

export type CmcMarketInput = { symbol?: string; slug?: string; contractAddress?: string }
export type CmcMarketResult = {
  source: 'Data provided by CoinMarketCap.com'
  found: boolean
  coins: CmcMarket[]
}

export type CoinMarketCapService = {
  getMarket: (input: CmcMarketInput) => Promise<CmcMarketResult>
}

/** CoinMarketCap writes 0 for supply and market cap it has not verified. */
function knownAmount(value: number | null | undefined): number | null {
  return value === undefined || value === 0 ? null : value
}

function toMarket(coin: CmcCoin): CmcMarket {
  const usd = coin.quote.find((quote) => quote.symbol === 'USD')
  return {
    cmcId: coin.id,
    name: coin.name,
    symbol: coin.symbol,
    url: `https://coinmarketcap.com/currencies/${encodeURIComponent(coin.slug)}/`,
    rank: coin.cmc_rank ?? null,
    platform: coin.platform
      ? { name: coin.platform.name, contractAddress: coin.platform.token_address ?? null }
      : null,
    asOf: usd?.last_updated ?? null,
    priceUsd: usd?.price ?? null,
    marketCapUsd: knownAmount(usd?.market_cap),
    fdvUsd: knownAmount(usd?.fully_diluted_market_cap),
    volume24hUsd: usd?.volume_24h ?? null,
    cexVolume24hUsd: usd?.cex_volume_24h ?? null,
    dexVolume24hUsd: usd?.dex_volume_24h ?? null,
    circulatingSupply: knownAmount(coin.circulating_supply),
    selfReportedCirculatingSupply: knownAmount(coin.self_reported_circulating_supply),
    selfReportedMarketCapUsd: knownAmount(coin.self_reported_market_cap),
    totalSupply: knownAmount(coin.total_supply),
    maxSupply: knownAmount(coin.max_supply),
    hasInfiniteSupply: coin.infinite_supply ?? null,
    marketPairCount: coin.num_market_pairs ?? null,
    percentChange24h: usd?.percent_change_24h ?? null,
    percentChange7d: usd?.percent_change_7d ?? null,
    percentChange30d: usd?.percent_change_30d ?? null,
    addedAt: coin.date_added ?? null,
  }
}

export function createCoinMarketCapService(deps: {
  client: CoinMarketCapClient
}): CoinMarketCapService {
  async function findCoins(input: CmcMarketInput): Promise<CmcCoin[]> {
    const lookups = (['symbol', 'slug', 'contractAddress'] as const).flatMap((by) => {
      const value = input[by]?.trim()
      return value ? [{ by, value }] : []
    })
    const [lookup] = lookups
    if (lookup === undefined || lookups.length > 1) {
      throw new Error('Give exactly one of symbol, slug or contractAddress')
    }
    // A comma would start a list, and every entry can cost credits.
    if (lookup.value.includes(',')) throw new Error('Look up one coin per call')

    if (lookup.by !== 'contractAddress') {
      return deps.client.getQuotes({ by: lookup.by, value: lookup.value })
    }
    const ids = await deps.client.findIdsByAddress(lookup.value)
    return ids.length === 0 ? [] : deps.client.getQuotes({ by: 'id', value: ids.join(',') })
  }

  return {
    async getMarket(input) {
      const coins = (await findCoins(input))
        .map(toMarket)
        .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.cmcId - b.cmcId)
        .slice(0, MAX_COINS)
      return { source: 'Data provided by CoinMarketCap.com', found: coins.length > 0, coins }
    },
  }
}
