import * as v from 'valibot'

const BASE_URL = 'https://pro-api.coinmarketcap.com'

const optionalNumber = v.nullish(v.number())

const coinSchema = v.object({
  id: v.number(),
  name: v.string(),
  symbol: v.string(),
  slug: v.string(),
  platform: v.nullish(v.object({ name: v.string(), token_address: v.nullish(v.string()) })),
  cmc_rank: optionalNumber,
  num_market_pairs: optionalNumber,
  circulating_supply: optionalNumber,
  self_reported_circulating_supply: optionalNumber,
  self_reported_market_cap: optionalNumber,
  total_supply: optionalNumber,
  max_supply: optionalNumber,
  infinite_supply: v.nullish(v.boolean()),
  date_added: v.nullish(v.string()),
  quote: v.array(
    v.object({
      symbol: v.string(),
      price: optionalNumber,
      volume_24h: optionalNumber,
      cex_volume_24h: optionalNumber,
      dex_volume_24h: optionalNumber,
      market_cap: optionalNumber,
      fully_diluted_market_cap: optionalNumber,
      percent_change_24h: optionalNumber,
      percent_change_7d: optionalNumber,
      percent_change_30d: optionalNumber,
      last_updated: v.nullish(v.string()),
    }),
  ),
})

export type CmcCoin = v.InferOutput<typeof coinSchema>

const quotesSchema = v.object({ data: v.array(coinSchema) })
const infoSchema = v.object({ data: v.record(v.string(), v.object({ id: v.number() })) })
const errorSchema = v.object({
  status: v.object({
    error_code: v.union([v.number(), v.string()]),
    error_message: v.nullish(v.string()),
  }),
})

export type CoinMarketCapClient = {
  getQuotes: (lookup: { by: 'id' | 'slug' | 'symbol'; value: string }) => Promise<CmcCoin[]>
  findIdsByAddress: (contractAddress: string) => Promise<number[]>
}

/** Unknown slugs and addresses give this error, even with skip_invalid. */
function isUnknownCoin(httpStatus: number, body: unknown): boolean {
  const parsed = v.safeParse(errorSchema, body)
  return (
    httpStatus === 400 &&
    parsed.success &&
    (parsed.output.status.error_message ?? '').startsWith('Invalid value for')
  )
}

function describeFailure(httpStatus: number, body: unknown): string {
  const parsed = v.safeParse(errorSchema, body)
  const code = parsed.success ? Number(parsed.output.status.error_code) : null
  switch (code) {
    case 1001:
    case 1002:
    case 1007:
      return 'CoinMarketCap rejected the API key. The user must check the secret COINMARKETCAP_API_KEY.'
    case 1008:
    case 1011:
      return 'CoinMarketCap rate limit reached. Wait one minute and try again.'
    case 1009:
    case 1010:
      return 'The CoinMarketCap credits of this plan are used up. Continue without CoinMarketCap.'
  }
  const message = parsed.success ? parsed.output.status.error_message : null
  return `CoinMarketCap answered with status ${httpStatus}${message ? `: ${message}` : ''}`
}

export function createCoinMarketCapClient(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): CoinMarketCapClient {
  // Pasted secrets often end with a line break, which is not allowed in a header.
  const key = apiKey.trim()

  /** Null when CoinMarketCap does not know the coin. */
  async function get<Schema extends v.GenericSchema>(
    path: string,
    params: Record<string, string>,
    schema: Schema,
  ): Promise<v.InferOutput<Schema> | null> {
    if (key.length === 0) {
      throw new Error('CoinMarketCap is not configured. Set the secret COINMARKETCAP_API_KEY.')
    }
    const url = new URL(path, BASE_URL)
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value)

    let response: Response
    try {
      response = await fetchImpl(url, {
        headers: { 'X-CMC_PRO_API_KEY': key, Accept: 'application/json' },
      })
    } catch {
      throw new Error('CoinMarketCap could not be reached. Try again later.')
    }
    // Broken JSON fails the schema check below.
    const body: unknown = await response.json().catch(() => undefined)
    if (isUnknownCoin(response.status, body)) return null
    if (!response.ok) throw new Error(describeFailure(response.status, body))
    const parsed = v.safeParse(schema, body)
    if (!parsed.success) throw new Error('CoinMarketCap sent an unexpected answer')
    return parsed.output
  }

  return {
    async getQuotes({ by, value }) {
      const params = { [by]: value, convert: 'USD', skip_invalid: 'true' }
      return (await get('/v3/cryptocurrency/quotes/latest', params, quotesSchema))?.data ?? []
    },
    async findIdsByAddress(address) {
      const params = { address, skip_invalid: 'true' }
      const info = await get('/v2/cryptocurrency/info', params, infoSchema)
      return Object.values(info?.data ?? {}).map((coin) => coin.id)
    },
  }
}
