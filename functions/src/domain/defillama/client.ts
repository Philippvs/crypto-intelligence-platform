import * as v from 'valibot'

const BASE_URL = 'https://api.llama.fi'
/** The list has more than 9,000 entries, so repeated lookups share one download. */
const LIST_MAX_AGE_MS = 10 * 60 * 1000

const protocolSchema = v.object({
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
})
export type LlamaProtocol = v.InferOutput<typeof protocolSchema>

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
  /** Null when DefiLlama does not track the metric for this project. */
  getSummary: (metric: LlamaMetric, slug: string) => Promise<LlamaSummary | null>
}

/** Free public API of DefiLlama; it needs no key. Reuse one client, because it caches the list. */
export function createDefiLlamaClient(
  fetchImpl: typeof fetch = fetch,
  now: () => Date = () => new Date(),
): DefiLlamaClient {
  let cached: Awaited<ReturnType<DefiLlamaClient['listProtocols']>> | null = null

  async function request(url: URL): Promise<Response> {
    try {
      return await fetchImpl(url)
    } catch {
      throw new Error('DefiLlama could not be reached. Try again later.')
    }
  }

  return {
    async listProtocols() {
      if (cached !== null && now().getTime() - cached.loadedAt.getTime() < LIST_MAX_AGE_MS) {
        return cached
      }
      const response = await request(new URL('/protocols', BASE_URL))
      if (!response.ok) throw new Error(`DefiLlama answered with status ${response.status}`)
      const body: unknown = await response.json().catch(() => undefined)
      // One odd entry among thousands must not break every lookup.
      const protocols = (Array.isArray(body) ? body : []).flatMap((entry) => {
        const parsed = v.safeParse(protocolSchema, entry)
        return parsed.success ? [parsed.output] : []
      })
      if (protocols.length === 0) throw new Error('DefiLlama sent an unexpected answer')
      cached = { protocols, loadedAt: now() }
      return cached
    },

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
