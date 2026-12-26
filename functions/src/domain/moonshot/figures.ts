import type { CoinMarketCapService } from '../coinmarketcap/service'
import type { DefiLlamaService } from '../defillama/service'
import type { DexScreenerService } from '../dexscreener/service'
import type { GeckoTerminalService } from '../geckoterminal/service'
import type { GitHubActivity, GitHubService } from '../github/service'
import type { GoPlusService, TokenHolder } from '../goplus/service'
import { MoonshotError } from './errors'
import { identityKeyOfUrl } from './identity'
import type {
  CoinDevelopment,
  CoinFigures,
  CoinListing,
  CoinMarket,
  CoinSecurity,
  CoinTrading,
  CoinUsage,
  HolderLabel,
  OtherChainMarket,
  TokenAddress,
} from './model'

export type FigureSources = {
  dexScreener: Pick<DexScreenerService, 'getTokenMarket'>
  goPlus: Pick<GoPlusService, 'checkToken'>
  defiLlama: Pick<DefiLlamaService, 'getProtocol' | 'getCoinGeckoId' | 'listFeeTotals'>
  coinMarketCap: Pick<CoinMarketCapService, 'getMarket'>
  geckoTerminal: Pick<GeckoTerminalService, 'getTokenProfile' | 'getTokenTrading'>
  gitHub: Pick<GitHubService, 'getActivity'>
}

type Token = TokenAddress
type Project = Token & {
  github: string | undefined
  projectKeys: readonly string[]
  otherAddresses?: readonly TokenAddress[]
  holderLabels?: readonly HolderLabel[]
}
type Loaded<Value> = { value: Value | null; problem?: string }

/** Code changes slowly, and GitHub allows only few calls without a key. */
const DEVELOPMENT_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000
/** Every answer of CoinMarketCap costs credits. */
const LISTING_MAX_AGE_MS = 24 * 60 * 60 * 1000

const MAX_PRICE_FACTOR = 2
const MAX_MARKET_CAP_FACTOR = 2
/** Rounding can lift the market cap a little above the value of all tokens. */
const MAX_CAP_FACTOR = 1.02
const MIN_NAMED_HOLDER_PERCENT = 1
/** Categories of DefiLlama. */
const BRIDGES: readonly string[] = ['Canonical Bridge', 'Bridge']

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error'
}

async function loadMarket(
  sources: FigureSources,
  token: Token,
): Promise<
  Loaded<CoinMarket> & {
    names?: { name: string; symbol: string }
    poolAddresses?: readonly string[]
  }
> {
  try {
    const answer = await sources.dexScreener.getTokenMarket(token)
    if (!answer.found) return { value: null, problem: 'DEX Screener finds no pool for this token.' }
    const { name, symbol, url, priceUsd, marketCapUsd, fdvUsd, liquidityUsd, volume24hUsd } =
      answer.token
    const isFdvTooLow =
      marketCapUsd !== null && fdvUsd !== null && marketCapUsd > fdvUsd * MAX_CAP_FACTOR
    return {
      names: { name, symbol },
      poolAddresses: answer.poolAddresses,
      ...(isFdvTooLow
        ? {
            problem: `DEX Screener shows a market cap of ${marketCapUsd} USD, but only ${fdvUsd} USD for all tokens. The second figure covers only a part of them, so it was not used.`,
          }
        : {}),
      value: {
        asOf: answer.asOf,
        url,
        priceUsd,
        marketCapUsd,
        fdvUsd: isFdvTooLow ? null : fdvUsd,
        liquidityUsd,
        volume24hUsd,
        isLowerBound: answer.poolsMayBeMissing,
      },
    }
  } catch (error) {
    return { value: null, problem: `DEX Screener failed: ${reasonOf(error)}` }
  }
}

/** Only addresses that start with 0x ignore upper and lower case. */
function comparable(address: string): string {
  return address.startsWith('0x') ? address.toLowerCase() : address
}

/** Null when no share is known. Unknown contracts still count as holders. */
function unlockedPercentOf(
  holders: readonly TokenHolder[],
  unlocked: readonly TokenHolder[],
): number | null {
  if (holders.every(({ percent }) => percent === null)) return null
  const known = unlocked.map(({ percent }) => percent ?? 0)
  return Number(known.reduce((a, b) => a + b, 0).toFixed(2))
}

async function loadSecurity(
  sources: FigureSources,
  token: Project,
  poolAddresses: readonly string[],
): Promise<Loaded<CoinSecurity>> {
  try {
    const { asOf, isPartial, token: result } = await sources.goPlus.checkToken(token)
    if (result === null) return { value: null, problem: 'GoPlus does not know this token.' }
    const explained = new Set(
      [...poolAddresses, ...(token.holderLabels ?? []).map(({ address }) => address)].map(
        comparable,
      ),
    )
    const unlocked = result.topHolders.filter(
      ({ address, isLocked, isPool }) =>
        isLocked !== true && !isPool && !explained.has(comparable(address)),
    )
    return {
      value: {
        asOf,
        critical: result.critical,
        warnings: result.warnings,
        unknownChecks: result.unknownChecks,
        buyTaxPercent: result.buyTaxPercent,
        sellTaxPercent: result.sellTaxPercent,
        holderCount: result.holderCount,
        topHoldersPercent: result.topHoldersPercent,
        unlockedTopHoldersPercent: unlockedPercentOf(result.topHolders, unlocked),
        unexplainedHolders: unlocked.flatMap(({ address, percent, isContract }) =>
          percent === null || percent < MIN_NAMED_HOLDER_PERCENT
            ? []
            : [{ address, percent, isContract }],
        ),
        creatorPercent: result.creatorPercent,
      },
      ...(isPartial ? { problem: 'GoPlus could check only a part of this token.' } : {}),
    }
  } catch (error) {
    return { value: null, problem: `Security check failed: ${reasonOf(error)}` }
  }
}

/** CoinGecko gives all addresses of a token one id, and copies get another one or none. */
async function hasSameCoinGeckoId(
  sources: FigureSources,
  token: Token,
  slug: string,
): Promise<boolean> {
  try {
    const listed = await sources.defiLlama.getCoinGeckoId(slug)
    if (listed === null) return false
    return (await sources.geckoTerminal.getTokenProfile(token)).token?.coinGeckoId === listed
  } catch {
    // Not proven. The hint to the address stays.
    return false
  }
}

/** Most coins are not listed on DefiLlama, so "not found" is no problem worth showing. */
async function loadUsage(
  sources: FigureSources,
  token: Token,
  others: OtherChains,
  names: { name: string; symbol: string } | undefined,
  previous: CoinUsage | null,
): Promise<Loaded<CoinUsage>> {
  try {
    // DefiLlama knows most tokens by one address only, often that of another chain.
    let answer = await sources.defiLlama.getProtocol({ contractAddress: token.contractAddress })
    for (const { contractAddress, isSame } of others.checked) {
      if (answer.protocol !== null) break
      const other = await sources.defiLlama.getProtocol({ contractAddress })
      if (isSame ?? isSameSymbol(other.protocol?.symbol, names?.symbol)) answer = other
    }
    if (answer.protocol === null && names !== undefined) {
      const other = await sources.defiLlama.getProtocol({ name: names.name })
      const named = other.protocol
      if (named?.address && isSameSymbol(named.symbol, names.symbol)) {
        // A name alone proves nothing, because many tokens copy one.
        if (!(await hasSameCoinGeckoId(sources, token, named.slug))) {
          return {
            value: null,
            problem: `DefiLlama lists a project with the same name and symbol under ${named.address}. Its usage is not counted. If the official site names that address too, it belongs into otherAddresses.`,
          }
        }
        answer = other
      }
    }
    const { asOf, protocol } = answer
    if (protocol === null) return { value: null }
    const last = previous?.url === protocol.url ? previous : null
    const failed = protocol.failedMetrics.filter((metric) => metric !== 'dexVolume')
    const isBridge = BRIDGES.includes(protocol.category ?? '')
    const problems = [
      ...(failed.length > 0
        ? [
            `DefiLlama could not load ${failed.join(' and ')}. The last known figures stay, if there are any.`,
          ]
        : []),
      ...(isBridge
        ? [
            'DefiLlama lists only a bridge of this project. Money parked there is not counted as usage.',
          ]
        : []),
    ]
    const hasFailed = (metric: 'fees' | 'revenue' | 'holdersRevenue'): boolean =>
      failed.includes(metric)
    return {
      ...(problems.length > 0 ? { problem: problems.join(' ') } : {}),
      value: {
        asOf,
        url: protocol.url,
        tvlUsd: isBridge ? null : protocol.tvlUsd,
        tvlChange7dPercent: isBridge ? null : protocol.tvlChange7dPercent,
        fees7dUsd: (hasFailed('fees') ? last?.fees7dUsd : protocol.fees?.last7dUsd) ?? null,
        fees30dUsd: (hasFailed('fees') ? last?.fees30dUsd : protocol.fees?.last30dUsd) ?? null,
        feesAverageMonthBeforeUsd:
          (hasFailed('fees')
            ? last?.feesAverageMonthBeforeUsd
            : protocol.fees?.averageMonthBeforeUsd) ?? null,
        feeDays: (hasFailed('fees') ? last?.feeDays : protocol.fees?.activeDays) ?? null,
        revenue30dUsd:
          (hasFailed('revenue') ? last?.revenue30dUsd : protocol.revenue?.last30dUsd) ?? null,
        holdersRevenue30dUsd:
          (hasFailed('holdersRevenue')
            ? last?.holdersRevenue30dUsd
            : protocol.holdersRevenue?.last30dUsd) ?? null,
      },
    }
  } catch (error) {
    return { value: null, problem: `DefiLlama failed: ${reasonOf(error)}` }
  }
}

async function loadTrading(
  sources: FigureSources,
  token: Token,
): Promise<Loaded<CoinTrading> & { priceUsd?: number | null }> {
  try {
    const { asOf, trading } = await sources.geckoTerminal.getTokenTrading(token)
    if (trading === null) return { value: null }
    const { priceUsd, uniqueTraders24h, circulatingPercent } = trading
    return { value: { asOf, uniqueTraders24h, circulatingPercent }, priceUsd }
  } catch (error) {
    return { value: null, problem: `GeckoTerminal failed: ${reasonOf(error)}` }
  }
}

type OtherChains = {
  markets: OtherChainMarket[]
  /** `isSame` is null when no pool shows which token it is. */
  checked: (TokenAddress & { isSame: boolean | null })[]
  problems: string[]
}

function isSameSymbol(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.toUpperCase() === b.toUpperCase()
}

/** Checks symbol and price, so that a wrong address cannot lend figures of another token. */
async function loadOtherChains(
  sources: FigureSources,
  addresses: readonly TokenAddress[],
  main: CoinMarket | null,
  symbol: string | undefined,
): Promise<OtherChains> {
  const loaded: OtherChains = { markets: [], checked: [], problems: [] }
  await Promise.all(
    addresses.map(async ({ chain, contractAddress }) => {
      const address = { chain, contractAddress }
      try {
        const { token } = await sources.dexScreener.getTokenMarket(address)
        if (token === null) {
          loaded.checked.push({ ...address, isSame: null })
          return
        }
        const { priceUsd, marketCapUsd, liquidityUsd, volume24hUsd } = token
        const isSame = isSameSymbol(token.symbol, symbol) && !contradicts(main, priceUsd)
        loaded.checked.push({ ...address, isSame })
        if (isSame) loaded.markets.push({ ...address, marketCapUsd, liquidityUsd, volume24hUsd })
        else {
          loaded.problems.push(
            `${contractAddress} on ${chain} is not the same token: name or price differ. It was not counted.`,
          )
        }
      } catch (error) {
        const last = main?.otherChains?.find(
          (known) => known.chain === chain && known.contractAddress === contractAddress,
        )
        loaded.checked.push({ ...address, isSame: last === undefined ? null : true })
        if (last !== undefined) loaded.markets.push(last)
        loaded.problems.push(`DEX Screener failed on ${chain}: ${reasonOf(error)}`)
      }
    }),
  )
  return loaded
}

function withOtherChains(market: CoinMarket, others: readonly OtherChainMarket[]): CoinMarket {
  const sum = (field: 'liquidityUsd' | 'volume24hUsd'): number | null => {
    const known = [market, ...others].flatMap(({ [field]: value }) =>
      value === null ? [] : [value],
    )
    return known.length === 0 ? null : Number(known.reduce((a, b) => a + b, 0).toFixed(2))
  }
  return {
    ...market,
    liquidityUsd: sum('liquidityUsd'),
    volume24hUsd: sum('volume24hUsd'),
    otherChains: [...others],
  }
}

async function loadListing(
  sources: FigureSources,
  { contractAddress }: Token,
  previous: CoinListing | null,
  now: Date,
): Promise<Loaded<CoinListing>> {
  if (previous !== null && now.getTime() - Date.parse(previous.asOf) < LISTING_MAX_AGE_MS) {
    return { value: previous }
  }
  try {
    const [coin] = (await sources.coinMarketCap.getMarket({ contractAddress })).coins
    const marketCapUsd = coin?.marketCapUsd ?? coin?.selfReportedMarketCapUsd ?? null
    return { value: { asOf: now.toISOString(), marketCapUsd } }
  } catch (error) {
    return { value: previous, problem: `CoinMarketCap failed: ${reasonOf(error)}` }
  }
}

/** Says which source contradicts the market cap; undefined when none does. */
function marketCapProblem(market: CoinMarket, listing: CoinListing | null): string | undefined {
  const main = market.marketCapUsd
  if (!main) return undefined
  const others = [
    // A lower one is normal, because a chain can hold only a part of all tokens.
    ...(market.otherChains ?? []).map(({ chain, marketCapUsd }) => ({
      name: `DEX Screener on ${chain}`,
      usd: marketCapUsd ?? null,
      isPart: true,
    })),
    { name: 'CoinMarketCap', usd: listing?.marketCapUsd ?? null, isPart: false },
  ]
  const wrong = others.find(
    ({ usd, isPart }) =>
      usd !== null &&
      (usd > main * MAX_MARKET_CAP_FACTOR || (!isPart && main > usd * MAX_MARKET_CAP_FACTOR)),
  )
  return wrong === undefined
    ? undefined
    : `DEX Screener shows a market cap of ${main} USD, ${wrong.name} ${wrong.usd} USD. One of them is wrong, so the score does not use it.`
}

/** Everybody who traded today held the token, so there cannot be fewer holders than traders. */
function holderProblem(
  security: CoinSecurity | null,
  trading: CoinTrading | null,
): string | undefined {
  const holders = security?.holderCount ?? null
  const traders = trading?.uniqueTraders24h ?? null
  if (holders === null || traders === null || holders >= traders) return undefined
  return `GoPlus shows only ${holders} holders, but GeckoTerminal ${traders} traders in 24 hours. The list of holders is not complete, so the score does not use it.`
}

/** Two independent sources must roughly agree, otherwise nobody knows what the coin is worth. */
function contradicts(market: CoinMarket | null, otherPrice: number | null | undefined): boolean {
  const price = market?.priceUsd
  if (!price || !otherPrice) return false
  return Math.max(price / otherPrice, otherPrice / price) > MAX_PRICE_FACTOR
}

function isOneOf(projectKeys: readonly string[], link: string | null | undefined): boolean {
  if (!link) return false
  try {
    // The website field of GitHub is free text, often without https://.
    const url = /^https?:\/\//i.test(link) ? link : `https://${link}`
    return projectKeys.includes(identityKeyOfUrl(url))
  } catch {
    return false
  }
}

function toDevelopment(
  { asOf, account, repository }: GitHubActivity,
  { projectKeys }: Project,
  checkedFor: string,
): CoinDevelopment | null {
  if (repository === null) return null
  return {
    asOf,
    url: repository.url,
    checkedFor,
    isConfirmed: [account?.website, account?.x, repository.website].some((link) =>
      isOneOf(projectKeys, link),
    ),
    isFork: repository.isFork,
    commits90d: repository.commits90d,
    contributors: repository.contributors,
    latestReleaseAt: repository.latestRelease?.publishedAt ?? null,
  }
}

async function loadDevelopment(
  sources: FigureSources,
  project: Project,
  previous: CoinDevelopment | null,
  now: Date,
): Promise<Loaded<CoinDevelopment>> {
  if (project.github === undefined) return { value: null }
  const checkedFor = [project.github, ...project.projectKeys].join(' ')
  // Figures of another link say nothing about this one.
  const known = previous?.checkedFor === checkedFor ? previous : null
  if (known !== null && now.getTime() - Date.parse(known.asOf) < DEVELOPMENT_MAX_AGE_MS) {
    return { value: known }
  }
  try {
    const value = toDevelopment(
      await sources.gitHub.getActivity({ url: project.github }),
      project,
      checkedFor,
    )
    return value === null
      ? { value: known, problem: 'GitHub shows no public code under this link.' }
      : { value }
  } catch (error) {
    return { value: known, problem: `GitHub failed: ${reasonOf(error)}` }
  }
}

/**
 * Loads all figures of a token. What cannot be loaded keeps its last value and its own `asOf`.
 * Without any market figure there is nothing to buy on-chain, so that is an error.
 */
export async function loadFigures(
  sources: FigureSources,
  token: Project,
  previous: CoinFigures | null,
  now: Date,
): Promise<{ figures: CoinFigures; names?: { name: string; symbol: string } }> {
  const [{ loadedMarket, others, security, usage }, trading, development, listing] =
    await Promise.all([
      loadMarket(sources, token).then(async (main) => {
        const known = main.value && {
          ...main.value,
          otherChains: previous?.market.otherChains ?? [],
        }
        const [found, checked] = await Promise.all([
          // Without the main market there is nothing to compare with, and the old figures stay.
          loadOtherChains(
            sources,
            known === null ? [] : (token.otherAddresses ?? []),
            known,
            main.names?.symbol,
          ),
          loadSecurity(sources, token, main.poolAddresses ?? []),
        ])
        return {
          loadedMarket: main,
          others: found,
          security: checked,
          usage: await loadUsage(sources, token, found, main.names, previous?.usage ?? null),
        }
      }),
      loadTrading(sources, token),
      loadDevelopment(sources, token, previous?.development ?? null, now),
      loadListing(sources, token, previous?.coinMarketCap ?? null, now),
    ])
  const hasPriceConflict = contradicts(loadedMarket.value, trading.priceUsd)
  const market: typeof loadedMarket = hasPriceConflict
    ? {
        value: null,
        names: loadedMarket.names,
        problem: `DEX Screener shows a price of ${loadedMarket.value?.priceUsd} USD, GeckoTerminal ${trading.priceUsd} USD. One of them is wrong, so the market figures were not used.`,
      }
    : loadedMarket
  const currentMarket =
    market.value === null ? previous?.market : withOtherChains(market.value, others.markets)
  if (currentMarket === undefined) {
    throw new MoonshotError(
      'VALIDATION',
      `${market.problem ?? 'No market figures.'} Only coins that trade on a DEX can be listed. Check chain and contractAddress, or try again if the source failed.`,
    )
  }
  const currentSecurity = security.value ?? previous?.security ?? null
  const currentTrading = trading.value ?? previous?.trading ?? null
  const capProblem = marketCapProblem(currentMarket, listing.value)
  const ownerProblem = holderProblem(currentSecurity, currentTrading)
  return {
    names: market.names,
    figures: {
      market: currentMarket,
      security: currentSecurity,
      usage: usage.value ?? previous?.usage ?? null,
      trading: currentTrading,
      development: development.value,
      hasPriceConflict,
      coinMarketCap: listing.value,
      hasMarketCapConflict: capProblem !== undefined,
      hasHolderConflict: ownerProblem !== undefined,
      problems: [
        ...[capProblem, ownerProblem].filter((problem) => problem !== undefined),
        ...[market, security, usage, trading, development, listing].flatMap(({ problem }) =>
          problem === undefined ? [] : [problem],
        ),
        ...others.problems,
      ],
    },
  }
}
