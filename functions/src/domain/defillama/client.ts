import * as v from 'valibot'

const BASE_URL = 'https://api.llama.fi'
/** The list has more than 9,000 entries, so repeated lookups share one download. */
const LIST_MAX_AGE_MS = 10 * 60 * 1000

const protocolSchema = v.object({
  id: v.nullish(v.string()),
  name: v.string(),
  slug: v.string(),
  symbol: v.nullish(v.string()),
  /** Plain address, or `chain:address`. */
  address: v.nullish(v.string()),
  category: v.nullish(v.string()),
  chains: v.nullish(v.array(v.string())),
  parentProtocol: v.nullish(v.string()),
  methodology: v.nullish(v.string()),
  tvl: v.nullish(v.number()),
  change_1d: v.nullish(v.number()),
  change_7d: v.nullish(v.number()),
  /** Market cap in USD, known for about every seventh project. */
  mcap: v.nullish(v.number()),
  /** Set when the project has a token, even without an address. */
  gecko_id: v.nullish(v.string()),
  url: v.nullish(v.string()),
})
export type LlamaProtocol = v.InferOutput<typeof protocolSchema>

/** Name and token of a project with several versions. */
const parentSchema = v.object({
  id: v.string(),
  name: v.string(),
  symbol: v.nullish(v.string()),
  address: v.nullish(v.string()),
  mcap: v.nullish(v.number()),
  gecko_id: v.nullish(v.string()),
  url: v.nullish(v.string()),
})
export type LlamaParent = v.InferOutput<typeof parentSchema>

/** Fees of one version. `total60dto30d` are the 30 days before the last 30. */
const feesSchema = v.object({
  defillamaId: v.string(),
  slug: v.string(),
  protocolType: v.nullish(v.string()),
  category: v.nullish(v.string()),
  parentProtocol: v.nullish(v.string()),
  doublecounted: v.nullish(v.boolean()),
  total7d: v.nullish(v.number()),
  total30d: v.nullish(v.number()),
  total60dto30d: v.nullish(v.number()),
  monthlyAverage1y: v.nullish(v.number()),
})
export type LlamaFees = v.InferOutput<typeof feesSchema>

const summarySchema = v.object({
  total24h: v.nullish(v.number()),
  total7d: v.nullish(v.number()),
  total30d: v.nullish(v.number()),
  total1y: v.nullish(v.number()),
  /** Seconds and USD, one entry per day. A broken chart must not hide the totals. */
  totalDataChart: v.fallback(
    v.nullish(v.array(v.tuple([v.number(), v.nullish(v.number())]))),
    null,
  ),
  /** Where the money comes from, by metric. Many projects have none. */
  methodology: v.fallback(v.nullish(v.record(v.string(), v.string())), null),
})
export type LlamaSummary = v.InferOutput<typeof summarySchema>

const METRIC_PATHS = {
  fees: { path: 'fees', dataType: 'dailyFees' },
  revenue: { path: 'fees', dataType: 'dailyRevenue' },
  holdersRevenue: { path: 'fees', dataType: 'dailyHoldersRevenue' },
  dexVolume: { path: 'dexs', dataType: null },
} as const
export type LlamaMetric = keyof typeof METRIC_PATHS

export type DefiLlamaClient = {
  listProtocols: () => Promise<{ protocols: LlamaProtocol[]; loadedAt: Date }>
  listParents: () => Promise<LlamaParent[]>
  /** Fees of all projects at once. */
  listFees: () => Promise<LlamaFees[]>
  /** Null when DefiLlama does not track the metric for this project. */
  getSummary: (metric: LlamaMetric, slug: string) => Promise<LlamaSummary | null>
}

/** Free public API of DefiLlama; it needs no key. Reuse one client, because it caches the list. */
export function createDefiLlamaClient(
  fetchImpl: typeof fetch = fetch,
  now: () => Date = () => new Date(),
): DefiLlamaClient {
  async function request(url: URL): Promise<Response> {
    try {
      return await fetchImpl(url)
    } catch {
      throw new Error('DefiLlama could not be reached. Try again later.')
    }
  }

  /** Loads a large list, keeps only the fields of the schema and shares it for some minutes. */
  function sharedList<Schema extends v.GenericSchema>(
    url: URL,
    schema: Schema,
    entriesOf: (body: unknown) => unknown,
  ): () => Promise<{ value: v.InferOutput<Schema>[]; loadedAt: Date }> {
    let cached: { value: v.InferOutput<Schema>[]; loadedAt: Date } | null = null
    return async () => {
      if (cached !== null && now().getTime() - cached.loadedAt.getTime() < LIST_MAX_AGE_MS) {
        return cached
      }
      const response = await request(url)
      if (!response.ok) throw new Error(`DefiLlama answered with status ${response.status}`)
      const entries = entriesOf(await response.json().catch(() => undefined))
      // One odd entry among thousands must not break every lookup.
      const value = (Array.isArray(entries) ? entries : []).flatMap((entry: unknown) => {
        const parsed = v.safeParse(schema, entry)
        return parsed.success ? [parsed.output] : []
      })
      if (value.length === 0) throw new Error('DefiLlama sent an unexpected answer')
      cached = { value, loadedAt: now() }
      return cached
    }
  }
  const field = (name: string) => (body: unknown) =>
    typeof body === 'object' && body !== null ? (body as Record<string, unknown>)[name] : undefined

  const feesUrl = new URL('/overview/fees', BASE_URL)
  feesUrl.searchParams.set('excludeTotalDataChart', 'true')
  feesUrl.searchParams.set('excludeTotalDataChartBreakdown', 'true')
  feesUrl.searchParams.set('dataType', 'dailyFees')
  const listProtocols = sharedList(new URL('/protocols', BASE_URL), protocolSchema, (body) => body)
  const listFees = sharedList(feesUrl, feesSchema, field('protocols'))
  const listParents = sharedList(
    new URL('/lite/protocols2', BASE_URL),
    parentSchema,
    field('parentProtocols'),
  )

  return {
    listProtocols: async () => {
      const { value, loadedAt } = await listProtocols()
      return { protocols: value, loadedAt }
    },
    listParents: async () => (await listParents()).value,
    listFees: async () => (await listFees()).value,

    async getSummary(metric, slug) {
      const { path, dataType } = METRIC_PATHS[metric]
      const url = new URL(`/summary/${path}/${encodeURIComponent(slug)}`, BASE_URL)
      url.searchParams.set('excludeTotalDataChartBreakdown', 'true')
      if (dataType !== null) url.searchParams.set('dataType', dataType)

      const response = await request(url)
      const text = await response.text().catch(() => '')
      if ((response.status === 400 || response.status === 404) && text.includes('not found')) {
        return null
      }
      if (!response.ok) throw new Error(`DefiLlama answered with status ${response.status}`)
      let body: unknown
      try {
        body = JSON.parse(text)
      } catch {
        body = undefined
      }
      const parsed = v.safeParse(summarySchema, body)
      if (!parsed.success) throw new Error('DefiLlama sent an unexpected answer')
      return parsed.output
    },
  }
}
