import type {
  DefiLlamaClient,
  LlamaMetric,
  LlamaParent,
  LlamaProtocol,
  LlamaSummary,
} from './client'
import { comparableAddress } from './address'
import { addUpFees, findGrowing, type FeeTotal, type Growth, type GrowthInput } from './growth'

const PARENT_PREFIX = 'parent#'
const METRICS: readonly LlamaMetric[] = ['fees', 'revenue', 'holdersRevenue', 'dexVolume']
const MAX_LISTED = 10
const METHODOLOGY_KEYS: Readonly<Record<LlamaMetric, string>> = {
  fees: 'Fees',
  revenue: 'Revenue',
  holdersRevenue: 'HoldersRevenue',
  dexVolume: 'Volume',
}
const DAY_SECONDS = 24 * 60 * 60
const MONTH_DAYS = 30
const COMPARED_DAYS = 90

/** One project with all its versions, such as Aave V2 and Aave V3. */
type Project = { slug: string; versions: LlamaProtocol[] }

export type DefiMetric = {
  last24hUsd: number | null
  last7dUsd: number | null
  last30dUsd: number | null
  last1yUsd: number | null
  /** Average of 30 days within the 90 days before the last 30; null below 30 such days. */
  averageMonthBeforeUsd: number | null
  /** Days with a figure above 0; null without daily figures. */
  activeDays: number | null
  /** Where the money comes from, in the words of DefiLlama. */
  methodology: string | null
}

export type DefiProtocol = {
  name: string
  slug: string
  url: string
  symbol: string | null
  /** As DefiLlama writes it, mostly `chain:address`. Often of one chain only. */
  address: string | null
  category: string | null
  chains: string[]
  tvlUsd: number | null
  tvlChange1dPercent: number | null
  tvlChange7dPercent: number | null
  /** How DefiLlama counts the TVL of the largest version. */
  tvlMethodology: string | null
  /** Largest versions first; only for projects with more than one. */
  versions: { name: string; tvlUsd: number | null }[]
  fees: DefiMetric | null
  revenue: DefiMetric | null
  holdersRevenue: DefiMetric | null
  dexVolume: DefiMetric | null
  /** Metrics that could not be loaded. Any other null metric is not tracked. */
  failedMetrics: LlamaMetric[]
}

export type DefiProtocolInput = { contractAddress?: string; name?: string }
export type DefiProtocolResult = {
  source: 'DefiLlama'
  asOf: string
  found: boolean
  protocol: DefiProtocol | null
  /** Other projects with the same address, or with a similar name. */
  otherMatches: Pick<DefiProtocol, 'name' | 'slug' | 'symbol' | 'address'>[]
}

export type GrowthResult = Growth & {
  source: 'DefiLlama'
  asOf: string
  failedSources: string[]
}

export type DefiLlamaService = {
  getProtocol: (input: DefiProtocolInput) => Promise<DefiProtocolResult>
  listGrowing: (input: GrowthInput) => Promise<GrowthResult>
  /** Null when DefiLlama names none for the project or its group. */
  getCoinGeckoId: (slug: string) => Promise<string | null>
  /** Another way to the same figures as `getProtocol`, to check them. */
  listFeeTotals: () => Promise<FeeTotal[]>
}

function tvlOf(project: Project): number | null {
  const known = project.versions.flatMap(({ tvl }) => (typeof tvl === 'number' ? [tvl] : []))
  return known.length === 0 ? null : Number(known.reduce((sum, tvl) => sum + tvl, 0).toFixed(2))
}

/** Change of the total TVL; null as soon as one version with TVL has no figure. */
function tvlChange(project: Project, field: 'change_1d' | 'change_7d'): number | null {
  let current = 0
  let previous = 0
  for (const version of project.versions) {
    if (!version.tvl) continue
    const change = version[field]
    if (typeof change !== 'number' || change <= -100) return null
    current += version.tvl
    previous += version.tvl / (1 + change / 100)
  }
  return previous === 0 ? null : Number(((current / previous - 1) * 100).toFixed(2))
}

function groupProjects(protocols: readonly LlamaProtocol[]): Project[] {
  const projects = new Map<string, Project>()
  for (const protocol of protocols) {
    const slug = protocol.parentProtocol?.startsWith(PARENT_PREFIX)
      ? protocol.parentProtocol.slice(PARENT_PREFIX.length)
      : protocol.slug
    const project = projects.get(slug) ?? { slug, versions: [] }
    project.versions.push(protocol)
    projects.set(slug, project)
  }
  for (const { versions } of projects.values()) versions.sort((a, b) => (b.tvl ?? 0) - (a.tvl ?? 0))
  return [...projects.values()].sort((a, b) => (tvlOf(b) ?? 0) - (tvlOf(a) ?? 0))
}

function comparableName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
}

/** The list has no names for groups, so their slug has to do: "aave" becomes "Aave". */
function nameOf(project: Project): string {
  const [first] = project.versions
  if (project.versions.length === 1 && first !== undefined) return first.name
  return project.slug
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

function symbolAndAddressOf({ versions }: Project): Pick<DefiProtocol, 'symbol' | 'address'> {
  const symbol = versions.at(0)?.symbol
  return {
    symbol: symbol && symbol !== '-' ? symbol : null,
    address: versions.find(({ address }) => address)?.address ?? null,
  }
}

function averageMonthBefore(chart: LlamaSummary['totalDataChart']): number | null {
  const days = [...(chart ?? [])].sort(([a], [b]) => a - b)
  const first = days.at(0)
  const last = days.at(-1)
  if (first === undefined || last === undefined) return null
  const end = last[0] - MONTH_DAYS * DAY_SECONDS
  const start = Math.max(first[0] - DAY_SECONDS, end - COMPARED_DAYS * DAY_SECONDS)
  const length = Math.round((end - start) / DAY_SECONDS)
  if (length < MONTH_DAYS) return null
  const total = days
    .filter(([time]) => time > start && time <= end)
    .reduce((sum, [, usd]) => sum + (usd ?? 0), 0)
  return Number(((total / length) * MONTH_DAYS).toFixed(2))
}

function activeDays(chart: LlamaSummary['totalDataChart']): number | null {
  if (!chart || chart.length === 0) return null
  return new Set(chart.flatMap(([time, usd]) => ((usd ?? 0) > 0 ? [time] : []))).size
}

/** Adds up versions; a total is null only when no version has it. */
function sumOf(summaries: readonly LlamaSummary[]): LlamaSummary {
  const total = (field: 'total24h' | 'total7d' | 'total30d' | 'total1y'): number | null => {
    const known = summaries.flatMap((summary) => summary[field] ?? [])
    return known.length === 0
      ? null
      : Number(known.reduce((sum, value) => sum + value, 0).toFixed(2))
  }
  return {
    total24h: total('total24h'),
    total7d: total('total7d'),
    total30d: total('total30d'),
    total1y: total('total1y'),
    totalDataChart: summaries.flatMap(({ totalDataChart }) => totalDataChart ?? []),
    methodology: Object.fromEntries(
      Object.values(METHODOLOGY_KEYS).flatMap((key) => {
        const texts = new Set(summaries.flatMap(({ methodology }) => methodology?.[key] ?? []))
        return texts.size === 0 ? [] : [[key, [...texts].join(' | ')]]
      }),
    ),
  }
}

function toMetric(metric: LlamaMetric, summary: LlamaSummary | null): DefiMetric | null {
  if (summary === null) return null
  return {
    last24hUsd: summary.total24h ?? null,
    last7dUsd: summary.total7d ?? null,
    last30dUsd: summary.total30d ?? null,
    last1yUsd: summary.total1y ?? null,
    averageMonthBeforeUsd: averageMonthBefore(summary.totalDataChart),
    activeDays: activeDays(summary.totalDataChart),
    methodology: summary.methodology?.[METHODOLOGY_KEYS[metric]] ?? null,
  }
}

export function createDefiLlamaService(deps: { client: DefiLlamaClient }): DefiLlamaService {
  async function loadProjectFees() {
    // One after the other, because reading all of these lists at once needs a lot of memory.
    const fees = await deps.client.listFees()
    const { protocols, loadedAt } = await deps.client.listProtocols()
    const failedSources: string[] = []
    let parents: LlamaParent[] = []
    try {
      parents = await deps.client.listParents()
    } catch {
      failedSources.push('The list of project groups, so some market caps and addresses miss.')
    }
    return { projects: addUpFees(fees, protocols, parents), loadedAt, failedSources }
  }

  /** Some groups have no figures of their own, only their versions do. */
  async function loadSummary(
    metric: LlamaMetric,
    { slug, versions }: Project,
  ): Promise<LlamaSummary | null> {
    const own = await deps.client.getSummary(metric, slug)
    const parts = versions.filter((version) => version.slug !== slug)
    // A sum with gaps would be wrong, so very large groups stay unknown.
    if (own !== null || parts.length === 0 || parts.length > MAX_LISTED) return own
    const loaded = await Promise.all(
      parts.map((version) => deps.client.getSummary(metric, version.slug)),
    )
    const known = loaded.filter((summary) => summary !== null)
    return known.length === 0 ? null : sumOf(known)
  }

  async function describe(project: Project): Promise<DefiProtocol> {
    const failedMetrics: LlamaMetric[] = []
    const load = async (metric: LlamaMetric): Promise<DefiMetric | null> => {
      try {
        return toMetric(metric, await loadSummary(metric, project))
      } catch {
        failedMetrics.push(metric)
        return null
      }
    }
    const [fees, revenue, holdersRevenue, dexVolume] = await Promise.all(METRICS.map(load))
    const [largest] = project.versions
    return {
      name: nameOf(project),
      slug: project.slug,
      url: `https://defillama.com/protocol/${encodeURIComponent(project.slug)}`,
      ...symbolAndAddressOf(project),
      category: largest?.category ?? null,
      chains: [...new Set(project.versions.flatMap(({ chains }) => chains ?? []))],
      tvlUsd: tvlOf(project),
      tvlChange1dPercent: tvlChange(project, 'change_1d'),
      tvlChange7dPercent: tvlChange(project, 'change_7d'),
      tvlMethodology: largest?.methodology ?? null,
      versions:
        project.versions.length === 1
          ? []
          : project.versions
              .slice(0, MAX_LISTED)
              .map(({ name, tvl }) => ({ name, tvlUsd: tvl ?? null })),
      fees: fees ?? null,
      revenue: revenue ?? null,
      holdersRevenue: holdersRevenue ?? null,
      dexVolume: dexVolume ?? null,
      failedMetrics,
    }
  }

  return {
    async listGrowing(input) {
      const { projects, loadedAt, failedSources } = await loadProjectFees()
      return {
        source: 'DefiLlama',
        asOf: loadedAt.toISOString(),
        ...findGrowing(projects, input),
        failedSources,
      }
    },

    async getCoinGeckoId(slug) {
      const { protocols } = await deps.client.listProtocols()
      const project = groupProjects(protocols).find((other) => other.slug === slug)
      const own = project?.versions.find(({ gecko_id }) => gecko_id)?.gecko_id
      if (own) return own
      const parents = await deps.client.listParents()
      return parents.find(({ id }) => id === `${PARENT_PREFIX}${slug}`)?.gecko_id || null
    },

    async listFeeTotals() {
      const { projects } = await loadProjectFees()
      return projects.map(({ name, symbol, url, chain, contractAddress, fees30dUsd }) => {
        return { name, symbol, url, chain, contractAddress, fees30dUsd }
      })
    },

    async getProtocol(input) {
      const address = input.contractAddress?.trim() ?? ''
      const name = input.name?.trim() ?? ''
      if ((address === '') === (name === '')) {
        throw new Error('Give exactly one of contractAddress or name')
      }

      const { protocols, loadedAt } = await deps.client.listProtocols()
      const projects = groupProjects(protocols)
      let matches: Project[]
      let similar: Project[] = []
      if (address !== '') {
        const wanted = comparableAddress(address)
        matches = projects.filter(({ versions }) =>
          versions.some(
            (version) => version.address && comparableAddress(version.address) === wanted,
          ),
        )
      } else {
        const wanted = comparableName(name)
        const namesOf = ({ slug, versions }: Project): string[] =>
          [slug, ...versions.flatMap((version) => [version.name, version.slug])].map(comparableName)
        matches = projects.filter((project) => namesOf(project).includes(wanted))
        similar = projects.filter(
          (project) =>
            !matches.includes(project) && namesOf(project).some((known) => known.includes(wanted)),
        )
      }

      const [best, ...others] = matches
      return {
        source: 'DefiLlama',
        asOf: loadedAt.toISOString(),
        found: best !== undefined,
        protocol: best === undefined ? null : await describe(best),
        otherMatches: [...others, ...similar].slice(0, MAX_LISTED).map((project) => ({
          name: nameOf(project),
          slug: project.slug,
          ...symbolAndAddressOf(project),
        })),
      }
    },
  }
}
