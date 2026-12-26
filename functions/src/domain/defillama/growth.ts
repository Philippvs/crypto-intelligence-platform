import type { LlamaFees, LlamaParent, LlamaProtocol } from './client'

const PARENT_PREFIX = 'parent#'
/** DefiLlama leaves out the prefix for Ethereum. */
const DEFAULT_CHAIN = 'ethereum'
/** Below this a comparison says nothing, so the project counts as new. */
const MIN_FEES_BEFORE_USD = 1000
/** The last week must keep this share of the pace of the month, or the growth is over already. */
const MIN_WEEK_SHARE = 0.7
const DEFAULTS = {
  minFees30dUsd: 10_000,
  minGrowthPercent: 25,
  /** Null: an unknown market cap is fine too. */
  minMarketCapUsd: null,
  maxMarketCapUsd: 100_000_000,
  limit: 50,
} as const

export type GrowthInput = Partial<Record<keyof typeof DEFAULTS, number>>
export type GrowingProject = {
  name: string
  slug: string
  url: string
  website: string | null
  symbol: string | null
  /** As DefiLlama writes it; often only one of several chains. */
  chain: string | null
  contractAddress: string | null
  category: string | null
  chains: string[]
  marketCapUsd: number | null
  tvlUsd: number | null
  fees7dUsd: number
  fees30dUsd: number
  feesMonthBeforeUsd: number
  averageMonth1yUsd: number | null
  /** Last 30 days against the 30 before; null for a new project. */
  growthPercent: number | null
  /** Market cap divided by yearly fees. */
  feeMultiple: number | null
}
/** Fees of one project over all its versions, without double counting. */
export type FeeTotal = Pick<
  GrowingProject,
  'name' | 'symbol' | 'url' | 'chain' | 'contractAddress' | 'fees30dUsd'
>
type ProjectFees = Omit<GrowingProject, 'growthPercent' | 'feeMultiple'> & { hasToken: boolean }
export type Growth = {
  projects: GrowingProject[]
  /** Before `limit`. */
  matches: number
  /** Growing projects left out because DefiLlama knows no token. */
  withoutToken: number
}

function groupBy<Entry>(entries: readonly Entry[], keyOf: (entry: Entry) => string) {
  const groups = new Map<string, Entry[]>()
  for (const entry of entries) {
    const key = keyOf(entry)
    groups.set(key, [...(groups.get(key) ?? []), entry])
  }
  return groups
}

const sum = (values: readonly (number | null | undefined)[]): number =>
  Number(values.reduce<number>((total, value) => total + (value ?? 0), 0).toFixed(2))

function firstOf<Value>(values: readonly (Value | null | undefined)[]): Value | null {
  return values.find((value) => value !== null && value !== undefined && value !== '') ?? null
}

/** Move types like `0x1::coin::Coin` contain colons too, but no chain. */
function splitAddress(raw: string | null): Pick<GrowingProject, 'chain' | 'contractAddress'> {
  if (raw === null) return { chain: null, contractAddress: null }
  const [, chain, address] = /^([\w-]+):(?!:)(.+)$/.exec(raw.trim()) ?? []
  if (chain !== undefined && address !== undefined) return { chain, contractAddress: address }
  // Some entries miss the prefix of another chain.
  const isEvm = /^0x[\da-f]+$/i.test(raw.trim())
  return { chain: isEvm ? DEFAULT_CHAIN : null, contractAddress: raw.trim() }
}

/** All projects with fees, their versions added up. */
export function addUpFees(
  fees: readonly LlamaFees[],
  protocols: readonly LlamaProtocol[],
  parents: readonly LlamaParent[],
): ProjectFees[] {
  const groupOf = (entry: { parentProtocol?: string | null; slug: string }): string =>
    entry.parentProtocol ?? entry.slug
  const versions = groupBy(protocols, groupOf)
  const byId = new Map(protocols.map((protocol) => [protocol.id, protocol]))
  const parentById = new Map(parents.map((parent) => [parent.id, parent]))
  const projects = groupBy(
    fees.filter(({ protocolType }) => protocolType !== 'chain'),
    groupOf,
  )
  return [...projects].map(([key, all]) => {
    const single = all.filter(({ doublecounted }) => doublecounted !== true)
    const entries = single.length > 0 ? single : all
    const parent = parentById.get(key)
    const listed =
      versions.get(key) ?? entries.flatMap((entry) => byId.get(entry.defillamaId) ?? [])
    const sources = [...(parent === undefined ? [] : [parent]), ...listed]
    const address = firstOf(sources.map((source) => source.address))
    const slug = key.startsWith(PARENT_PREFIX) ? key.slice(PARENT_PREFIX.length) : key
    const tvls = listed.flatMap(({ tvl }) => (typeof tvl === 'number' ? [tvl] : []))
    const symbol = firstOf(sources.map((source) => source.symbol))
    return {
      name: firstOf(sources.map(({ name }) => name)) ?? slug,
      slug,
      url: `https://defillama.com/protocol/${encodeURIComponent(slug)}`,
      website: firstOf(sources.map(({ url }) => url)),
      symbol: symbol === '-' ? null : symbol,
      ...splitAddress(address),
      category: firstOf(entries.map(({ category }) => category)),
      chains: [...new Set(listed.flatMap(({ chains }) => chains ?? []))],
      marketCapUsd: firstOf(sources.map(({ mcap }) => mcap || null)),
      tvlUsd: tvls.length === 0 ? null : sum(tvls),
      fees7dUsd: sum(entries.map(({ total7d }) => total7d)),
      fees30dUsd: sum(entries.map(({ total30d }) => total30d)),
      feesMonthBeforeUsd: sum(entries.map(({ total60dto30d }) => total60dto30d)),
      averageMonth1yUsd: sum(entries.map(({ monthlyAverage1y }) => monthlyAverage1y)) || null,
      hasToken: address !== null || firstOf(sources.map(({ gecko_id }) => gecko_id)) !== null,
    }
  })
}

/** Small projects with a token whose users pay clearly more than a month ago. */
export function findGrowing(projects: readonly ProjectFees[], input: GrowthInput): Growth {
  const { minFees30dUsd, minGrowthPercent, minMarketCapUsd, maxMarketCapUsd, limit } = {
    ...DEFAULTS,
    ...input,
  }
  const found: GrowingProject[] = []
  let withoutToken = 0
  for (const { hasToken, ...project } of projects) {
    const { fees7dUsd: week, fees30dUsd: month, feesMonthBeforeUsd: before, marketCapUsd } = project
    const isNew = before < MIN_FEES_BEFORE_USD
    if (month < minFees30dUsd || week > month) continue
    if (!isNew && month < before * (1 + minGrowthPercent / 100)) continue
    if (week / 7 < (month / 30) * MIN_WEEK_SHARE) continue
    if (marketCapUsd !== null && marketCapUsd > maxMarketCapUsd) continue
    if (minMarketCapUsd !== null && (marketCapUsd ?? 0) < minMarketCapUsd) continue
    if (!hasToken) {
      withoutToken += 1
      continue
    }
    found.push({
      ...project,
      growthPercent: isNew ? null : Number(((month / before - 1) * 100).toFixed(1)),
      feeMultiple:
        marketCapUsd === null ? null : Number((marketCapUsd / ((month / 30) * 365)).toFixed(2)),
    })
  }
  found.sort(
    (a, b) =>
      (b.growthPercent ?? Infinity) - (a.growthPercent ?? Infinity) || b.fees30dUsd - a.fees30dUsd,
  )
  return { projects: found.slice(0, limit), matches: found.length, withoutToken }
}
