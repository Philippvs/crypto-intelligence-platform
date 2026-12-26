import * as v from 'valibot'

const BASE_URL = 'https://api.geckoterminal.com/api/v2/'
const API_VERSION = '20230203'
const REQUEST_TIMEOUT_MS = 10_000
/** GeckoTerminal itself updates its answers only once per minute. */
const CACHE_MS = 60_000
const MAX_CACHED = 200
const LIMIT_WAIT_MS = 20_000

const numberText = v.nullish(v.string())
const reference = v.object({ data: v.object({ id: v.string() }) })
const poolSchema = v.object({
  id: v.string(),
  attributes: v.object({
    address: v.string(),
    name: v.string(),
    base_token_price_usd: numberText,
    market_cap_usd: numberText,
    fdv_usd: numberText,
    reserve_in_usd: numberText,
    pool_created_at: v.nullish(v.string()),
    volume_usd: v.nullish(v.object({ h24: numberText })),
    price_change_percentage: v.nullish(v.object({ h1: numberText, h24: numberText })),
    transactions: v.nullish(
      v.object({
        h24: v.nullish(
          v.object({
            buys: v.nullish(v.number()),
            sells: v.nullish(v.number()),
            unique_traders: v.nullish(v.number()),
          }),
        ),
      }),
    ),
  }),
  relationships: v.object({ base_token: reference, network: v.optional(reference) }),
})
/** One liquidity pool. Price, market cap and FDV belong to its base token. */
export type GeckoPool = v.InferOutput<typeof poolSchema>

const tokenSchema = v.object({
  id: v.string(),
  type: v.literal('token'),
  attributes: v.object({ address: v.string(), name: v.string(), symbol: v.string() }),
})
export type GeckoToken = v.InferOutput<typeof tokenSchema>

const poolListSchema = v.object({
  data: v.array(poolSchema),
  /** Also holds networks, which are not needed. */
  included: v.optional(v.array(v.unknown())),
})

const text = v.nullish(v.string())
const shares = v.object({ top_10: text, rest: text })
const infoSchema = v.object({
  data: v.object({
    attributes: v.object({
      address: v.string(),
      name: v.string(),
      symbol: v.string(),
      description: text,
      websites: v.nullish(v.array(v.string())),
      twitter_handle: text,
      telegram_handle: text,
      discord_url: text,
      coingecko_coin_id: text,
      categories: v.nullish(v.array(v.string())),
      gt_score: v.nullish(v.number()),
      gt_verified: v.nullish(v.boolean()),
      is_honeypot: v.nullish(v.union([v.boolean(), v.string()])),
      developer_holding_percentage: v.nullish(v.union([v.string(), v.number()])),
      holders: v.nullish(
        v.object({
          count: v.nullish(v.number()),
          distribution_percentage: v.nullish(shares),
          last_updated: text,
        }),
      ),
    }),
  }),
})
export type GeckoTokenInfo = v.InferOutput<typeof infoSchema>['data']['attributes']

const ohlcvSchema = v.object({
  data: v.object({
    attributes: v.object({
      /** Time in seconds, open, high, low, close, volume in USD. Newest first. */
      ohlcv_list: v.array(
        v.tuple([v.number(), v.number(), v.number(), v.number(), v.number(), v.number()]),
      ),
    }),
  }),
})
export type GeckoCandle = v.InferOutput<
  typeof ohlcvSchema
>['data']['attributes']['ohlcv_list'][number]

export const POOL_LISTS = ['trending', 'new', 'top'] as const
export type PoolList = (typeof POOL_LISTS)[number]
export type PoolPage = { pools: GeckoPool[]; tokens: GeckoToken[] }

export type GeckoTerminalClient = {
  /** Without a network: all networks, which GeckoTerminal does not offer for `top`. */
  listPools: (input: { list: PoolList; network?: string; page: number }) => Promise<PoolPage>
  /** Null when GeckoTerminal does not know the token. */
  getTokenInfo: (network: string, address: string) => Promise<GeckoTokenInfo | null>
  /** Most important pool first; empty for an unknown token. */
  getTokenPools: (network: string, address: string) => Promise<GeckoPool[]>
  getCandles: (input: {
    network: string
    poolAddress: string
    tokenAddress: string
    interval: 'hour' | 'day'
    limit: number
  }) => Promise<GeckoCandle[]>
}

const LIST_PATHS: Readonly<Record<PoolList, string>> = {
  trending: 'trending_pools',
  new: 'new_pools',
  top: 'pools',
}

/**
 * Public API of GeckoTerminal; it needs no key but allows only about 10 calls per minute. So good
 * answers are kept for a minute, and a used-up limit is tried again only once, after a pause:
 * quick retries would make it worse.
 */
export function createGeckoTerminalClient(
  fetchImpl: typeof fetch = fetch,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => number = Date.now,
): GeckoTerminalClient {
  const cache = new Map<string, { until: number; body: unknown }>()

  async function send(url: URL): Promise<Response> {
    try {
      return await fetchImpl(url, {
        headers: { Accept: `application/json;version=${API_VERSION}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
    } catch {
      throw new Error('GeckoTerminal could not be reached. Try again later.')
    }
  }

  /** Undefined for status 404. */
  async function getJson(
    path: readonly string[],
    params: Record<string, string> = {},
  ): Promise<unknown> {
    const url = new URL(path.map(encodeURIComponent).join('/'), BASE_URL)
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
    const cached = cache.get(url.href)
    if (cached !== undefined && cached.until > now()) return cached.body

    let response = await send(url)
    if (response.status === 429) {
      await wait(LIMIT_WAIT_MS)
      response = await send(url)
    }
    if (response.status === 404) return undefined
    if (response.status === 429) {
      throw new Error(
        'GeckoTerminal allows about 10 calls per minute, and they are used up. Wait one minute, then repeat this call.',
      )
    }
    if (!response.ok) throw new Error(`GeckoTerminal answered with status ${response.status}`)
    // Broken JSON fails the schema check.
    const body: unknown = await response.json().catch(() => null)
    if (body !== null) {
      if (cache.size >= MAX_CACHED) cache.clear()
      cache.set(url.href, { until: now() + CACHE_MS, body })
    }
    return body
  }

  function parse<Schema extends v.GenericSchema>(
    schema: Schema,
    body: unknown,
  ): v.InferOutput<Schema> {
    const result = v.safeParse(schema, body)
    if (!result.success) throw new Error('GeckoTerminal sent an unexpected answer')
    return result.output
  }

  return {
    async listPools({ list, network, page }) {
      const path = ['networks', ...(network === undefined ? [] : [network]), LIST_PATHS[list]]
      const body = await getJson(path, {
        include: network === undefined ? 'base_token,network' : 'base_token',
        page: String(page),
        ...(list === 'trending' ? { duration: '24h' } : {}),
      })
      if (body === undefined) throw new Error('GeckoTerminal does not know this chain')
      const { data, included = [] } = parse(poolListSchema, body)
      return {
        pools: data,
        tokens: included.flatMap((entry) => {
          const token = v.safeParse(tokenSchema, entry)
          return token.success ? [token.output] : []
        }),
      }
    },
    async getTokenInfo(network, address) {
      const body = await getJson(['networks', network, 'tokens', address, 'info'])
      return body === undefined ? null : parse(infoSchema, body).data.attributes
    },
    async getTokenPools(network, address) {
      const body = await getJson(['networks', network, 'tokens', address, 'pools'])
      return body === undefined ? [] : parse(poolListSchema, body).data
    },
    async getCandles({ network, poolAddress, tokenAddress, interval, limit }) {
      const body = await getJson(['networks', network, 'pools', poolAddress, 'ohlcv', interval], {
        limit: String(limit),
        currency: 'usd',
        token: tokenAddress,
      })
      return body === undefined ? [] : parse(ohlcvSchema, body).data.attributes.ohlcv_list
    },
  }
}
