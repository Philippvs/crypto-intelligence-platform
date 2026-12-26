import { normalizeChain, normalizeContractAddress } from '../moonshot/chains'
import type { DexPair, DexScreenerClient } from './client'

/** DEX Screener returns at most this many pools per request and does not say if there are more. */
const MAX_POOLS_PER_ANSWER = 30
const DEFAULT_SEARCH_LIMIT = 10
const OTHER_CHAIN_PREFIX = 'other:'

/** Figures are null when DEX Screener does not know them. */
export type DexTokenMarket = {
  chain: string
  contractAddress: string
  name: string
  symbol: string
  /** Page of the most liquid pool. */
  url: string
  priceUsd: number | null
  marketCapUsd: number | null
  fdvUsd: number | null
  liquidityUsd: number | null
  volume24hUsd: number | null
  buys24h: number | null
  sells24h: number | null
  oldestPoolCreatedAt: string | null
  poolCount: number
}

type DexScreenerResult = {
  source: 'DEX Screener'
  asOf: string
  /** True when the answer was full, so sums are a lower bound. */
  poolsMayBeMissing: boolean
}

export type DexTokenSearchResult = DexScreenerResult & { tokens: DexTokenMarket[] }
export type DexTokenMarketResult = DexScreenerResult &
  ({ found: true; token: DexTokenMarket } | { found: false; token: null })

export type DexScreenerService = {
  searchTokens: (input: { query: string; limit?: number }) => Promise<DexTokenSearchResult>
  getTokenMarket: (input: {
    chain: string
    contractAddress: string
  }) => Promise<DexTokenMarketResult>
}

function chainOf(pair: DexPair): string {
  try {
    return normalizeChain(pair.chainId)
  } catch {
    return `${OTHER_CHAIN_PREFIX}${pair.chainId}`
  }
}

/** The same contract can be written in different letter cases on some chains. */
function comparableAddress(chain: string, address: string): string {
  try {
    return normalizeContractAddress(chain, address).address
  } catch {
    return address
  }
}

function sumKnown(values: readonly (number | null | undefined)[]): number | null {
  const known = values.filter((value): value is number => typeof value === 'number')
  if (known.length === 0) return null
  // Cents are enough and hide floating-point noise.
  return Number(known.reduce((sum, value) => sum + value, 0).toFixed(2))
}

function toPrice(raw: string | null | undefined): number | null {
  const price = raw ? Number(raw) : Number.NaN
  return Number.isFinite(price) ? price : null
}

function liquidityOf(pair: DexPair): number {
  return pair.liquidity?.usd ?? -1
}

/** Expects at least one pool, all of the same base token. */
function summarize(chain: string, pairs: readonly DexPair[]): DexTokenMarket {
  const main = pairs.reduce((best, pair) => (liquidityOf(pair) > liquidityOf(best) ? pair : best))
  const createdAt = pairs
    .map((pair) => pair.pairCreatedAt)
    .filter((value): value is number => typeof value === 'number')
  return {
    chain,
    contractAddress: main.baseToken.address,
    name: main.baseToken.name,
    symbol: main.baseToken.symbol,
    url: main.url,
    priceUsd: toPrice(main.priceUsd),
    marketCapUsd: main.marketCap ?? null,
    fdvUsd: main.fdv ?? null,
    liquidityUsd: sumKnown(pairs.map((pair) => pair.liquidity?.usd)),
    volume24hUsd: sumKnown(pairs.map((pair) => pair.volume?.h24)),
    buys24h: sumKnown(pairs.map((pair) => pair.txns?.h24?.buys)),
    sells24h: sumKnown(pairs.map((pair) => pair.txns?.h24?.sells)),
    oldestPoolCreatedAt:
      createdAt.length === 0 ? null : new Date(Math.min(...createdAt)).toISOString(),
    poolCount: pairs.length,
  }
}

export function createDexScreenerService(deps: {
  client: DexScreenerClient
  now?: () => Date
}): DexScreenerService {
  const now = deps.now ?? (() => new Date())
  const describe = (pairs: readonly DexPair[]): DexScreenerResult => ({
    source: 'DEX Screener',
    asOf: now().toISOString(),
    poolsMayBeMissing: pairs.length >= MAX_POOLS_PER_ANSWER,
  })

  return {
    async searchTokens({ query, limit = DEFAULT_SEARCH_LIMIT }) {
      const trimmed = query.trim()
      if (trimmed.length === 0) throw new Error('query is required')

      const pairs = await deps.client.searchPairs(trimmed)
      const groups = new Map<string, { chain: string; pairs: DexPair[] }>()
      for (const pair of pairs) {
        const chain = chainOf(pair)
        const key = `${chain}|${comparableAddress(chain, pair.baseToken.address)}`
        const group = groups.get(key) ?? { chain, pairs: [] }
        group.pairs.push(pair)
        groups.set(key, group)
      }
      const tokens = [...groups.values()]
        .map((group) => summarize(group.chain, group.pairs))
        .sort((a, b) => (b.liquidityUsd ?? -1) - (a.liquidityUsd ?? -1))
        .slice(0, limit)
      return { ...describe(pairs), tokens }
    },

    async getTokenMarket(input) {
      const chain = normalizeChain(input.chain)
      const requested = input.contractAddress.trim()
      const { address } = normalizeContractAddress(chain, requested)
      const dexChainId = chain.startsWith(OTHER_CHAIN_PREFIX)
        ? chain.slice(OTHER_CHAIN_PREFIX.length)
        : chain

      const pairs = await deps.client.getTokenPairs(dexChainId, requested)
      // In other pools the token is the quote token, and their figures describe another token.
      const ownPairs = pairs.filter(
        (pair) => comparableAddress(chain, pair.baseToken.address) === address,
      )
      if (ownPairs.length === 0) return { ...describe(pairs), found: false, token: null }
      return { ...describe(pairs), found: true, token: summarize(chain, ownPairs) }
    },
  }
}
