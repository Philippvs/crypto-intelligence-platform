import type { DefiLlamaService } from '../defillama/service'
import type { DexScreenerService } from '../dexscreener/service'
import type { GoPlusService } from '../goplus/service'
import { MoonshotError } from './errors'
import type { CoinFigures, CoinMarket, CoinSecurity, CoinUsage } from './model'

export type FigureSources = {
  dexScreener: Pick<DexScreenerService, 'getTokenMarket'>
  goPlus: Pick<GoPlusService, 'checkToken'>
  defiLlama: Pick<DefiLlamaService, 'getProtocol'>
}

type Token = { chain: string; contractAddress: string }
type Loaded<Value> = { value: Value | null; problem?: string }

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
        creatorPercent: result.creatorPercent,
      },
      ...(isPartial ? { problem: 'GoPlus has not finished its check yet.' } : {}),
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
        fees30dUsd: protocol.fees?.last30dUsd ?? null,
        revenue30dUsd: protocol.revenue?.last30dUsd ?? null,
      },
    }
  } catch (error) {
    return { value: null, problem: `DefiLlama failed: ${reasonOf(error)}` }
  }
}

/**
 * Loads all figures of a token. What cannot be loaded keeps its last value and its own `asOf`.
 * Without any market figure there is nothing to buy on-chain, so that is an error.
 */
export async function loadFigures(
  sources: FigureSources,
  token: Token,
  previous: CoinFigures | null,
): Promise<{ figures: CoinFigures; names?: { name: string; symbol: string } }> {
  const [market, security, usage] = await Promise.all([
    loadMarket(sources, token),
    loadSecurity(sources, token),
    loadUsage(sources, token),
  ])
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
      problems: [market.problem, security.problem, usage.problem].filter(
        (problem): problem is string => problem !== undefined,
      ),
    },
  }
}
