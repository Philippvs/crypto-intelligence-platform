import * as v from 'valibot'

const BASE_URL = 'https://api.dexscreener.com'

const pairSchema = v.object({
  chainId: v.string(),
  url: v.string(),
  pairAddress: v.nullish(v.string()),
  baseToken: v.object({ address: v.string(), name: v.string(), symbol: v.string() }),
  priceUsd: v.nullish(v.string()),
  marketCap: v.nullish(v.number()),
  fdv: v.nullish(v.number()),
  liquidity: v.nullish(v.object({ usd: v.nullish(v.number()) })),
  volume: v.nullish(v.object({ h24: v.nullish(v.number()) })),
  txns: v.nullish(v.object({ h24: v.nullish(v.object({ buys: v.number(), sells: v.number() })) })),
  pairCreatedAt: v.nullish(v.number()),
})

/** One liquidity pool. Price, market cap and FDV belong to its base token. */
export type DexPair = v.InferOutput<typeof pairSchema>

const pairListSchema = v.array(pairSchema)
const searchSchema = v.object({ pairs: v.nullable(pairListSchema) })

export type DexScreenerClient = {
  searchPairs: (query: string) => Promise<DexPair[]>
  /** `chainId` is the name DEX Screener uses. An unknown token gives an empty list. */
  getTokenPairs: (chainId: string, tokenAddress: string) => Promise<DexPair[]>
}

/** Public API of DEX Screener; it needs no key. */
export function createDexScreenerClient(fetchImpl: typeof fetch = fetch): DexScreenerClient {
  async function getJson(url: URL): Promise<unknown> {
    let response: Response
    try {
      response = await fetchImpl(url)
    } catch {
      throw new Error('DEX Screener could not be reached. Try again later.')
    }
    if (!response.ok) throw new Error(`DEX Screener answered with status ${response.status}`)
    // Broken JSON fails the schema check of the caller.
    return response.json().catch(() => undefined)
  }

  function parse<Schema extends v.GenericSchema>(
    schema: Schema,
    body: unknown,
  ): v.InferOutput<Schema> {
    const result = v.safeParse(schema, body)
    if (!result.success) throw new Error('DEX Screener sent an unexpected answer')
    return result.output
  }

  return {
    async searchPairs(query) {
      const url = new URL('/latest/dex/search', BASE_URL)
      url.searchParams.set('q', query)
      return parse(searchSchema, await getJson(url)).pairs ?? []
    },
    async getTokenPairs(chainId, tokenAddress) {
      const path = [chainId, tokenAddress].map(encodeURIComponent).join('/')
      return parse(pairListSchema, await getJson(new URL(`/token-pairs/v1/${path}`, BASE_URL)))
    },
  }
}
