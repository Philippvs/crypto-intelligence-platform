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
  CoinMarket,
  CoinSecurity,
  CoinTrading,
  CoinUsage,
} from './model'

export type FigureSources = {
  dexScreener: Pick<DexScreenerService, 'getTokenMarket'>
  goPlus: Pick<GoPlusService, 'checkToken'>
  defiLlama: Pick<DefiLlamaService, 'getProtocol'>
  geckoTerminal: Pick<GeckoTerminalService, 'getTokenTrading'>
  gitHub: Pick<GitHubService, 'getActivity'>
}

type Token = { chain: string; contractAddress: string }
type Project = Token & { github: string | undefined; projectKeys: readonly string[] }
type Loaded<Value> = { value: Value | null; problem?: string }

/** Code changes slowly, and GitHub allows only few calls without a key. */
const DEVELOPMENT_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000

const MAX_PRICE_FACTOR = 2

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error'
}

async function loadMarket(
  sources: FigureSources,
  token: Token,
): Promise<Loaded<CoinMarket> & { names?: { name: string; symbol: string } }> {
  try {
    const answer = await sources.dexScreener.getTokenMarket(token)
    if (!answer.found) return { value: null, problem: 'DEX Screener finds no pool for this token.' }
    const { name, symbol, url, priceUsd, marketCapUsd, fdvUsd, liquidityUsd, volume24hUsd } =
      answer.token
    return {
      names: { name, symbol },
      value: {
        asOf: answer.asOf,
        url,
        priceUsd,
        marketCapUsd,
        fdvUsd,
        liquidityUsd,
        volume24hUsd,
        isLowerBound: answer.poolsMayBeMissing,
      },
    }
  } catch (error) {
    return { value: null, problem: `DEX Screener failed: ${reasonOf(error)}` }
  }
}

function unlockedPercentOf(holders: readonly TokenHolder[]): number | null {
  const known = holders.flatMap(({ percent, isLocked, isPool }) =>
    percent === null ? [] : [isLocked === true || isPool ? 0 : percent],
  )
  return known.length === 0 ? null : Number(known.reduce((a, b) => a + b, 0).toFixed(2))
}

async function loadSecurity(sources: FigureSources, token: Token): Promise<Loaded<CoinSecurity>> {
  try {
    const { asOf, isPartial, token: result } = await sources.goPlus.checkToken(token)
    if (result === null) return { value: null, problem: 'GoPlus does not know this token.' }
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
        unlockedTopHoldersPercent: unlockedPercentOf(result.topHolders),
        creatorPercent: result.creatorPercent,
      },
      ...(isPartial ? { problem: 'GoPlus could check only a part of this token.' } : {}),
    }
  } catch (error) {
    return { value: null, problem: `Security check failed: ${reasonOf(error)}` }
  }
}

/** Most coins are not listed on DefiLlama, so "not found" is no problem worth showing. */
async function loadUsage(sources: FigureSources, token: Token): Promise<Loaded<CoinUsage>> {
  try {
    const { asOf, protocol } = await sources.defiLlama.getProtocol({
      contractAddress: token.contractAddress,
    })
    if (protocol === null) return { value: null }
    return {
      value: {
        asOf,
        url: protocol.url,
        tvlUsd: protocol.tvlUsd,
        tvlChange7dPercent: protocol.tvlChange7dPercent,
        fees7dUsd: protocol.fees?.last7dUsd ?? null,
        fees30dUsd: protocol.fees?.last30dUsd ?? null,
        revenue30dUsd: protocol.revenue?.last30dUsd ?? null,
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
  const [loadedMarket, security, usage, trading, development] = await Promise.all([
    loadMarket(sources, token),
    loadSecurity(sources, token),
    loadUsage(sources, token),
    loadTrading(sources, token),
    loadDevelopment(sources, token, previous?.development ?? null, now),
  ])
  const market: typeof loadedMarket = contradicts(loadedMarket.value, trading.priceUsd)
    ? {
        value: null,
        names: loadedMarket.names,
        problem: `DEX Screener shows a price of ${loadedMarket.value?.priceUsd} USD, GeckoTerminal ${trading.priceUsd} USD. One of them is wrong, so the market figures were not used.`,
      }
    : loadedMarket
  const currentMarket = market.value ?? previous?.market
  if (currentMarket === undefined) {
    throw new MoonshotError(
      'VALIDATION',
      `${market.problem ?? 'No market figures.'} Only coins that trade on a DEX can be listed. Check chain and contractAddress, or try again if the source failed.`,
    )
  }
  return {
    names: market.names,
    figures: {
      market: currentMarket,
      security: security.value ?? previous?.security ?? null,
      usage: usage.value ?? previous?.usage ?? null,
      trading: trading.value ?? previous?.trading ?? null,
      development: development.value,
      problems: [market, security, usage, trading, development].flatMap(({ problem }) =>
        problem === undefined ? [] : [problem],
      ),
    },
  }
}
