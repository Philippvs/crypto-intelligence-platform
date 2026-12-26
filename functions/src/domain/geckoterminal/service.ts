import { normalizeChain, normalizeContractAddress } from '../moonshot/chains'
import type { GeckoPool, GeckoTerminalClient, PoolList } from './client'

const SITE = 'https://www.geckoterminal.com'
const OTHER_CHAIN_PREFIX = 'other:'
/** Names that differ from the chain ids of this app. */
const NETWORK_IDS: Readonly<Record<string, string>> = {
  ethereum: 'eth',
  polygon: 'polygon_pos',
  avalanche: 'avax',
  sui: 'sui-network',
  starknet: 'starknet-alpha',
}
const CHAINS_BY_NETWORK: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(NETWORK_IDS).map(([chain, network]) => [network, chain]),
)
/** Most new pools are empty or abandoned within hours. */
const DEFAULT_MIN_LIQUIDITY_USD = 10_000
const DEFAULT_CANDLES = 30
/** Rounding can lift the market cap a little above the value of all tokens. */
const MAX_CIRCULATING_PERCENT = 102

type GeckoResult = { source: 'GeckoTerminal'; asOf: string }

/** Figures are null when GeckoTerminal does not know them. */
export type PoolSummary = {
  chain: string
  contractAddress: string
  name: string | null
  symbol: string | null
  pool: string
  url: string
  priceUsd: number | null
  marketCapUsd: number | null
  fdvUsd: number | null
  liquidityUsd: number | null
  volume24hUsd: number | null
  priceChange1hPercent: number | null
  priceChange24hPercent: number | null
  trades24h: number | null
  uniqueTraders24h: number | null
  poolCreatedAt: string | null
}

export type TokenProfile = {
  chain: string
  contractAddress: string
  name: string
  symbol: string
  url: string
  description: string | null
  websites: string[]
  x: string | null
  telegram: string | null
  discord: string | null
  coinGeckoId: string | null
  categories: string[]
  score: number | null
  isVerified: boolean | null
  isHoneypot: boolean | null
  holderCount: number | null
  top10HoldersPercent: number | null
  developerPercent: number | null
  holdersAsOf: string | null
}

export type PriceCandle = {
  at: string
  open: number
  high: number
  low: number
  close: number
  volumeUsd: number
}

export type PriceHistory = {
  chain: string
  contractAddress: string
  poolUrl: string
  interval: 'hour' | 'day'
  changePercent: number | null
  highUsd: number
  lowUsd: number
  /** Oldest first. The last one is still running. */
  candles: PriceCandle[]
}

/** Null figures are unknown. */
export type TokenTrading = {
  /** From the pool with the most traders in which this token is priced. */
  priceUsd: number | null
  /** Of the busiest pool. */
  uniqueTraders24h: number | null
  /** Null when GeckoTerminal does not know it, or when its two figures contradict each other. */
  circulatingPercent: number | null
}

type TokenInput = { chain: string; contractAddress: string }
export type GeckoTerminalService = {
  listPools: (input: {
    list: PoolList
    chain?: string
    page?: number
    minLiquidityUsd?: number
  }) => Promise<GeckoResult & { pools: PoolSummary[]; belowMinLiquidity: number }>
  getTokenProfile: (
    input: TokenInput,
  ) => Promise<GeckoResult & { found: boolean; token: TokenProfile | null }>
  getTokenTrading: (input: TokenInput) => Promise<GeckoResult & { trading: TokenTrading | null }>
  getPriceHistory: (
    input: TokenInput & { interval?: 'hour' | 'day'; limit?: number },
  ) => Promise<GeckoResult & { found: boolean; history: PriceHistory | null }>
}

function networkOf(chain: string): string {
  return (
    NETWORK_IDS[chain] ??
    (chain.startsWith(OTHER_CHAIN_PREFIX) ? chain.slice(OTHER_CHAIN_PREFIX.length) : chain)
  )
}

function chainOf(network: string): string {
  const name = CHAINS_BY_NETWORK[network] ?? network
  try {
    return normalizeChain(name)
  } catch {
    return `${OTHER_CHAIN_PREFIX}${network}`
  }
}

function toNumber(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  const value = Number(raw)
  return Number.isFinite(value) ? value : null
}

function tradersOf({ attributes }: GeckoPool): number {
  return attributes.transactions?.h24?.unique_traders ?? -1
}

function sumOf(a: number | null | undefined, b: number | null | undefined): number | null {
  return typeof a === 'number' && typeof b === 'number' ? a + b : null
}

function tokenOf({ chain, contractAddress }: TokenInput) {
  const id = normalizeChain(chain)
  const { address } = normalizeContractAddress(id, contractAddress)
  return { chain: id, network: networkOf(id), address }
}

export function createGeckoTerminalService(deps: {
  client: GeckoTerminalClient
  now?: () => Date
}): GeckoTerminalService {
  const now = deps.now ?? (() => new Date())
  const base = (): GeckoResult => ({ source: 'GeckoTerminal', asOf: now().toISOString() })

  return {
    async listPools({ list, chain, page = 1, minLiquidityUsd = DEFAULT_MIN_LIQUIDITY_USD }) {
      if (list === 'top' && chain === undefined) throw new Error('list "top" needs a chain')
      const network = chain === undefined ? undefined : networkOf(normalizeChain(chain))
      const answer = await deps.client.listPools({ list, network, page })
      const tokens = new Map(answer.tokens.map((token) => [token.id, token.attributes]))

      const summarize = ({ attributes, relationships }: GeckoPool): PoolSummary | null => {
        const poolNetwork = network ?? relationships.network?.data.id
        const token = tokens.get(relationships.base_token.data.id)
        // Without chain and address nobody can look the token up.
        if (poolNetwork === undefined || token === undefined) return null
        const day = attributes.transactions?.h24
        return {
          chain: chainOf(poolNetwork),
          contractAddress: token.address,
          name: token.name,
          symbol: token.symbol,
          pool: attributes.name,
          url: `${SITE}/${poolNetwork}/pools/${attributes.address}`,
          priceUsd: toNumber(attributes.base_token_price_usd),
          marketCapUsd: toNumber(attributes.market_cap_usd),
          fdvUsd: toNumber(attributes.fdv_usd),
          liquidityUsd: toNumber(attributes.reserve_in_usd),
          volume24hUsd: toNumber(attributes.volume_usd?.h24),
          priceChange1hPercent: toNumber(attributes.price_change_percentage?.h1),
          priceChange24hPercent: toNumber(attributes.price_change_percentage?.h24),
          trades24h: sumOf(day?.buys, day?.sells),
          uniqueTraders24h: day?.unique_traders ?? null,
          poolCreatedAt: attributes.pool_created_at ?? null,
        }
      }
      const all = answer.pools.map(summarize).filter((pool): pool is PoolSummary => pool !== null)
      const pools = all.filter(({ liquidityUsd }) => (liquidityUsd ?? 0) >= minLiquidityUsd)
      return { ...base(), pools, belowMinLiquidity: all.length - pools.length }
    },

    async getTokenProfile(input) {
      const { chain, network, address } = tokenOf(input)
      const info = await deps.client.getTokenInfo(network, address)
      if (info === null) return { ...base(), found: false, token: null }
      const top10 = toNumber(info.holders?.distribution_percentage?.top_10)
      const rest = toNumber(info.holders?.distribution_percentage?.rest)
      return {
        ...base(),
        found: true,
        token: {
          chain,
          contractAddress: address,
          name: info.name,
          symbol: info.symbol,
          url: `${SITE}/${network}/tokens/${address}`,
          description: info.description || null,
          websites: info.websites ?? [],
          x: info.twitter_handle ? `https://x.com/${info.twitter_handle}` : null,
          telegram: info.telegram_handle ? `https://t.me/${info.telegram_handle}` : null,
          discord: info.discord_url || null,
          coinGeckoId: info.coingecko_coin_id || null,
          categories: info.categories ?? [],
          score: info.gt_score ?? null,
          isVerified: info.gt_verified ?? null,
          // "unknown" is a possible answer.
          isHoneypot: typeof info.is_honeypot === 'boolean' ? info.is_honeypot : null,
          holderCount: info.holders?.count ?? null,
          // The shares sometimes add up to more than 100, and then none of them can be trusted.
          top10HoldersPercent: rest !== null && rest < 0 ? null : top10,
          developerPercent: toNumber(info.developer_holding_percentage),
          holdersAsOf: info.holders?.last_updated ?? null,
        },
      }
    },

    async getTokenTrading(input) {
      const { network, address } = tokenOf(input)
      const pools = await deps.client.getTokenPools(network, address)
      if (pools.length === 0) return { ...base(), trading: null }
      const traders = pools.flatMap(({ attributes }) => {
        const count = attributes.transactions?.h24?.unique_traders
        return typeof count === 'number' ? [count] : []
      })
      // Market cap and FDV of a pool belong to its first token, which can be another one.
      const priced = pools
        .filter(({ relationships }) => relationships.base_token.data.id === `${network}_${address}`)
        .sort((a, b) => tradersOf(b) - tradersOf(a))
      const own = priced.find(
        ({ attributes }) =>
          toNumber(attributes.market_cap_usd) !== null && (toNumber(attributes.fdv_usd) ?? 0) > 0,
      )
      const marketCap = toNumber(own?.attributes.market_cap_usd)
      const fdv = toNumber(own?.attributes.fdv_usd)
      const share = marketCap === null || fdv === null ? null : (marketCap / fdv) * 100
      return {
        ...base(),
        trading: {
          priceUsd: toNumber(priced.at(0)?.attributes.base_token_price_usd),
          uniqueTraders24h: traders.length === 0 ? null : Math.max(...traders),
          circulatingPercent:
            share === null || share > MAX_CIRCULATING_PERCENT
              ? null
              : Number(Math.min(100, share).toFixed(2)),
        },
      }
    },

    async getPriceHistory({ interval = 'day', limit = DEFAULT_CANDLES, ...input }) {
      const { chain, network, address } = tokenOf(input)
      const pools = await deps.client.getTokenPools(network, address)
      const liquidityOf = (pool: GeckoPool): number =>
        toNumber(pool.attributes.reserve_in_usd) ?? -1
      const main = [...pools].sort((a, b) => liquidityOf(b) - liquidityOf(a)).at(0)
      if (main === undefined) return { ...base(), found: false, history: null }

      const poolAddress = main.attributes.address
      const newestFirst = await deps.client.getCandles({
        network,
        poolAddress,
        tokenAddress: address,
        interval,
        limit,
      })
      const candles = newestFirst
        .map(([seconds, open, high, low, close, volumeUsd]) => ({
          at: new Date(seconds * 1000).toISOString(),
          open,
          high,
          low,
          close,
          volumeUsd: Math.round(volumeUsd),
        }))
        .reverse()
      const first = candles.at(0)
      const last = candles.at(-1)
      if (first === undefined || last === undefined) {
        return { ...base(), found: false, history: null }
      }
      return {
        ...base(),
        found: true,
        history: {
          chain,
          contractAddress: address,
          poolUrl: `${SITE}/${network}/pools/${poolAddress}`,
          interval,
          changePercent:
            first.open > 0 ? Number(((last.close / first.open - 1) * 100).toFixed(2)) : null,
          highUsd: Math.max(...candles.map(({ high }) => high)),
          lowUsd: Math.min(...candles.map(({ low }) => low)),
          candles,
        },
      }
    },
  }
}
