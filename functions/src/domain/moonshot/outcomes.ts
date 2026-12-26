import type { MoonshotContext } from './context'
import { coinIdOf } from './identity'
import {
  COIN_SEGMENTS,
  OUTCOME_GROUPS,
  type CoinOutcome,
  type CoinSegment,
  type MoonshotCoin,
  type MoonshotSearch,
  type OutcomeCheck,
  type OutcomeGroup,
  type OutcomeResult,
  type OutcomeSummary,
  type RejectCode,
  type TokenAddress,
} from './model'
import { DEFAULT_SEGMENT, SEGMENT_RULES } from './segments'

const DAY_MS = 24 * 60 * 60 * 1000
export const HORIZONS = [30, 90] as const
/** A few missed runs must not lose a decision, but an old one would start at a wrong price. */
const NEW_DECISION_DAYS = 3
/** So long a price may be missing before the check ends without one. */
const PATIENCE_DAYS = 7
const RECENT_SEARCHES = 20
/** The other codes are about size, copies or liquidity, not about how good a coin is. */
const COMPARED_CODES: readonly RejectCode[] = [
  'CONFIRMED_SCAM',
  'NO_PRODUCT',
  'USAGE_COLLAPSED',
  'TOO_WEAK',
]
/** Wrapped Bitcoin, so that no other source is needed. */
const BITCOIN: TokenAddress = {
  chain: 'ethereum',
  contractAddress: '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599',
}

type Decision = Pick<
  CoinOutcome,
  'coinId' | 'chain' | 'contractAddress' | 'name' | 'segment' | 'group' | 'reason' | 'score'
>

const keyOf = ({ chain, contractAddress }: TokenAddress): string => `${chain}|${contractAddress}`

function decisionsOf(
  coins: readonly MoonshotCoin[],
  searches: readonly MoonshotSearch[],
  now: Date,
): Decision[] {
  const listed = new Set(coins.flatMap((coin) => [coin, ...(coin.otherAddresses ?? [])]).map(keyOf))
  const fromCoins = coins.map((coin): Decision => {
    const group = coin.stage ?? 'WATCHLIST'
    return {
      coinId: coin.id,
      chain: coin.chain,
      contractAddress: coin.contractAddress,
      name: coin.name,
      segment: coin.segment ?? DEFAULT_SEGMENT,
      group,
      reason: group,
      score: coin.score.total,
    }
  })
  const fromSearches = searches
    .filter(({ finishedAt }) => now.getTime() - Date.parse(finishedAt) < NEW_DECISION_DAYS * DAY_MS)
    .flatMap(({ segment = DEFAULT_SEGMENT, rejected, openCandidates = [] }) =>
      [
        ...rejected.flatMap((entry) =>
          'tokens' in entry && COMPARED_CODES.includes(entry.code)
            ? entry.tokens.map((token) => ({ ...token, reason: entry.code }))
            : [],
        ),
        ...openCandidates.map((token) => ({ ...token, reason: 'OPEN' as const })),
      ]
        .filter((token) => !listed.has(keyOf(token)))
        .map(({ chain, contractAddress, name, reason }): Decision => ({
          coinId: coinIdOf(chain, contractAddress),
          chain,
          contractAddress,
          name,
          segment,
          group: 'NOT_LISTED',
          reason,
          score: null,
        })),
    )
  return [...fromCoins, ...fromSearches]
}

type Price = { priceUsd: number; liquidityUsd: number } | 'GONE' | 'FAILED'

async function loadPrice(ctx: MoonshotContext, token: TokenAddress): Promise<Price> {
  try {
    const { found, token: market } = await ctx.sources.dexScreener.getTokenMarket({
      chain: token.chain,
      contractAddress: token.contractAddress,
    })
    if (!found) return 'GONE'
    if (market.priceUsd === null || market.priceUsd <= 0) return 'FAILED'
    return { priceUsd: market.priceUsd, liquidityUsd: market.liquidityUsd ?? 0 }
  } catch {
    return 'FAILED'
  }
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length / 2
  const upper = sorted[Math.floor(middle)] ?? 0
  return Number.isInteger(middle) ? ((sorted[middle - 1] ?? 0) + upper) / 2 : upper
}

const round = (value: number): number => Number(value.toFixed(1))

function resultOf(
  outcomes: readonly CoinOutcome[],
  days: (typeof HORIZONS)[number],
): OutcomeResult {
  const changes = outcomes.flatMap(({ priceUsd, bitcoinUsd, checks }) => {
    const check = checks.find((entry) => entry.days === days)
    if (check === undefined || check.status === 'UNKNOWN') return []
    // Nobody can sell a token without a pool.
    const factor = (check.priceUsd ?? 0) / priceUsd
    return [{ factor, againstBitcoin: factor / (check.bitcoinUsd / bitcoinUsd) }]
  })
  const count = changes.length
  if (count === 0) {
    return { days, count, medianPercent: null, againstBitcoinPercent: null, doubled: 0, halved: 0 }
  }
  return {
    days,
    count,
    medianPercent: round((median(changes.map(({ factor }) => factor)) - 1) * 100),
    againstBitcoinPercent: round(
      (median(changes.map(({ againstBitcoin }) => againstBitcoin)) - 1) * 100,
    ),
    doubled: changes.filter(({ factor }) => factor >= 2).length,
    halved: changes.filter(({ factor }) => factor <= 0.5).length,
  }
}

export function summarizeOutcomes(outcomes: readonly CoinOutcome[], now: Date): OutcomeSummary {
  const groupOf = (segment: CoinSegment, group: OutcomeGroup) => {
    const own = outcomes.filter((entry) => entry.segment === segment && entry.group === group)
    return { group, tracked: own.length, results: HORIZONS.map((days) => resultOf(own, days)) }
  }
  return {
    updatedAt: now.toISOString(),
    segments: COIN_SEGMENTS.map((segment) => ({
      segment,
      firstStartedAt:
        outcomes
          .filter((entry) => entry.segment === segment)
          .map(({ startedAt }) => startedAt)
          .sort()
          .at(0) ?? null,
      groups: OUTCOME_GROUPS.map((group) => groupOf(segment, group)),
    })),
  }
}

/**
 * Remembers the price of every decision and looks at it again after 30 and 90 days, also for coins
 * that did not get into the list. Only that comparison shows whether the rules find better coins.
 */
export async function trackOutcomes(
  ctx: MoonshotContext,
  pauseMs = 0,
): Promise<{ started: number; checked: number }> {
  const [coins, searches, stored] = await Promise.all([
    ctx.store.listCoins(),
    ctx.store.listSearches(RECENT_SEARCHES),
    ctx.store.listOutcomes(),
  ])
  const now = ctx.now()
  const bitcoin = await loadPrice(ctx, BITCOIN)
  // Without it every result of this run would be useless; the next run tries again.
  if (typeof bitcoin === 'string') throw new Error('The price of Bitcoin did not load')
  const bitcoinUsd = bitcoin.priceUsd
  const pause = () => new Promise((resolve) => setTimeout(resolve, pauseMs))

  const outcomes = new Map(stored.map((outcome) => [outcome.id, outcome]))
  const save = async (outcome: CoinOutcome): Promise<void> => {
    await ctx.store.saveOutcome(outcome)
    outcomes.set(outcome.id, outcome)
  }

  let checked = 0
  for (const outcome of stored) {
    const age = (now.getTime() - Date.parse(outcome.startedAt)) / DAY_MS
    const due = HORIZONS.filter(
      (days) => age >= days && !outcome.checks.some((check) => check.days === days),
    )
    if (due.length === 0) continue
    const price = await loadPrice(ctx, outcome)
    await pause()
    const checks = due.flatMap((days): OutcomeCheck[] => {
      const base = { days, checkedAt: now.toISOString(), bitcoinUsd }
      const isLate = age >= days + PATIENCE_DAYS
      // A price from much later would not answer the question.
      if (typeof price === 'object') {
        return [
          isLate
            ? { ...base, status: 'UNKNOWN', priceUsd: null }
            : { ...base, status: 'PRICED', priceUsd: price.priceUsd },
        ]
      }
      if (!isLate) return []
      return [{ ...base, status: price === 'GONE' ? 'GONE' : 'UNKNOWN', priceUsd: null }]
    })
    if (checks.length === 0) continue
    await save({ ...outcome, checks: [...outcome.checks, ...checks] })
    checked += checks.length
  }

  let started = 0
  const tried = new Set<string>()
  for (const decision of decisionsOf(coins, searches, now)) {
    // The first decision counts. Later ones about the same coin would count it twice.
    const id = `${decision.coinId}_${decision.group}`
    if (outcomes.has(id) || tried.has(id)) continue
    tried.add(id)
    const price = await loadPrice(ctx, decision)
    await pause()
    // The same limit for all groups, so that only coins are compared that could be bought.
    if (typeof price === 'string') continue
    if (price.liquidityUsd < SEGMENT_RULES[decision.segment].minLiquidityUsd) continue
    await save({
      ...decision,
      id,
      startedAt: now.toISOString(),
      priceUsd: price.priceUsd,
      bitcoinUsd,
      checks: [],
    })
    started += 1
  }

  await ctx.store.saveOutcomeSummary(summarizeOutcomes([...outcomes.values()], now))
  return { started, checked }
}
