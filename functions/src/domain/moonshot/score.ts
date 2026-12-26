import {
  SCORE_PARTS,
  type CapReason,
  type CoinFacts,
  type CoinFigures,
  type CoinScore,
  type CoinSegment,
  type CoinUsage,
  type CriterionId,
  type Exclusion,
  type ScoreCriterion,
  type ScorePart,
} from './model'
import { SEGMENT_RULES } from './segments'

/**
 * Increase this with every change of weights or scales, so that stored scores stay comparable.
 * The next refresh calculates all coins again.
 */
export const SCORE_FORMULA = 5

export const MAX_SELL_TAX_PERCENT = 10
/** Above this share a few sellers can crash the price. */
export const MAX_HOLDERS_PERCENT = 80
/** Fees fell by more than this, compared with an average month of the 90 days before. */
export const COLLAPSED_FEES_PERCENT = -50
/** Some problems must not be made up for by good figures elsewhere. */
export const CAPPED_TOTAL = 50
/** Figures that an agent found, and code that cannot be assigned safely, count half. */
const HALF = 0.5
const MAX_FEE_MULTIPLE = 10_000
const DAYS_PER_YEAR = 365
const DAY_MS = 24 * 60 * 60 * 1000

/** `zero` gives no points and `full` all of them; `zero` may be the larger one. */
type Scale = { max: number; zero: number; full: number; steps: 'linear' | 'log' }

type Scales = Record<ScorePart, Partial<Record<CriterionId, Scale>>>

/** All weights of a group add up to 100. `users` takes the place of `tvl`, see `USER_SCALES`. */
const SMALL_CAP_SCALES = {
  usage: {
    fees: { max: 12, zero: 10_000, full: 1_000_000, steps: 'log' },
    holderIncome: { max: 8, zero: 1, full: 20, steps: 'log' },
    tvl: { max: 5, zero: 100_000, full: 50_000_000, steps: 'log' },
    feesTrend: { max: 5, zero: -50, full: 50, steps: 'linear' },
  },
  upside: {
    feeMultiple: { max: 15, zero: 100, full: 5, steps: 'log' },
    size: { max: 10, zero: 100_000_000, full: 5_000_000, steps: 'log' },
  },
  tokens: {
    topHolders: { max: 10, zero: 70, full: 20, steps: 'linear' },
    circulating: { max: 7, zero: 30, full: 90, steps: 'linear' },
    creator: { max: 3, zero: 10, full: 0, steps: 'linear' },
  },
  development: {
    commits: { max: 6, zero: 1, full: 100, steps: 'log' },
    contributors: { max: 6, zero: 1, full: 10, steps: 'log' },
    releaseAge: { max: 3, zero: 365, full: 60, steps: 'linear' },
  },
  trading: {
    liquidityShare: { max: 5, zero: 1, full: 10, steps: 'log' },
    traders: { max: 5, zero: 20, full: 500, steps: 'log' },
  },
} as const satisfies Scales

/** Same weights, but larger projects have to show more. Percentages mean the same in both groups. */
const MID_CAP_SCALES = {
  ...SMALL_CAP_SCALES,
  usage: {
    ...SMALL_CAP_SCALES.usage,
    fees: { max: 12, zero: 100_000, full: 10_000_000, steps: 'log' },
    tvl: { max: 5, zero: 5_000_000, full: 500_000_000, steps: 'log' },
  },
  upside: {
    ...SMALL_CAP_SCALES.upside,
    size: { max: 10, zero: 1_000_000_000, full: 100_000_000, steps: 'log' },
  },
  trading: {
    // Larger coins trade mostly on exchanges, so less of their value lies in pools.
    liquidityShare: { max: 5, zero: 0.2, full: 2, steps: 'log' },
    traders: { max: 5, zero: 100, full: 2_000, steps: 'log' },
  },
} as const satisfies Scales

export const SCALES = { SMALL_CAP: SMALL_CAP_SCALES, MID_CAP: MID_CAP_SCALES } as const

/** Takes the place of deposits for products that hold no money. */
export const USER_SCALES: Readonly<Record<CoinSegment, Scale>> = {
  SMALL_CAP: { max: SMALL_CAP_SCALES.usage.tvl.max, zero: 500, full: 50_000, steps: 'log' },
  MID_CAP: { max: MID_CAP_SCALES.usage.tvl.max, zero: 5_000, full: 500_000, steps: 'log' },
}

function round(value: number, digits = 1): number {
  return Number(value.toFixed(digits))
}

function shareOf({ zero, full, steps }: Scale, value: number): number {
  const position =
    steps === 'linear'
      ? (value - zero) / (full - zero)
      : value <= 0
        ? full > zero
          ? 0
          : 1
        : Math.log(value / zero) / Math.log(full / zero)
  return Math.min(1, Math.max(0, position))
}

function rate(id: CriterionId, scale: Scale, value: number | null, isHalf = false): ScoreCriterion {
  const points = value === null ? 0 : scale.max * shareOf(scale, value) * (isHalf ? HALF : 1)
  return {
    id,
    value: value === null ? null : round(value, 2),
    points: round(points),
    maxPoints: scale.max,
    isHalf: value !== null && isHalf,
  }
}

function percentOf(part: number | null, whole: number | null): number | null {
  return part === null || whole === null || whole <= 0 ? null : (part / whole) * 100
}

function exclusionsOf({ market, security }: CoinFigures, segment: CoinSegment): Exclusion[] {
  const { minLiquidityUsd } = SEGMENT_RULES[segment]
  const exclusions: Exclusion[] = []
  if ((security?.critical.length ?? 0) > 0) exclusions.push('CRITICAL_SECURITY')
  if (market.liquidityUsd !== null && market.liquidityUsd < minLiquidityUsd) {
    exclusions.push('LOW_LIQUIDITY')
  }
  if ((security?.sellTaxPercent ?? 0) > MAX_SELL_TAX_PERCENT) exclusions.push('HIGH_SELL_TAX')
  return exclusions
}

/** The slower of the last month and the last week counts, so that a fresh fall shows at once. */
export function feesChangePercentOf(usage: CoinUsage | null): number | null {
  const month = usage?.fees30dUsd ?? null
  const before = usage?.feesAverageMonthBeforeUsd ?? null
  if (month === null || !before) return null
  const week = usage?.fees7dUsd ?? null
  const pace = week === null ? month : Math.min(month, (week / 7) * 30)
  return (pace / before - 1) * 100
}

export function hasCollapsed({ usage }: CoinFigures): boolean {
  const change = feesChangePercentOf(usage)
  return change !== null && change < COLLAPSED_FEES_PERCENT
}

/** Users pay, but DefiLlama counts nothing of it for token holders. Unknown is not the same. */
export function paysHoldersNothing({ usage }: CoinFigures): boolean {
  return (usage?.fees30dUsd ?? 0) > 0 && usage?.holdersRevenue30dUsd === 0
}

export function holdersRevenueOf({ usage }: CoinFigures, facts: CoinFacts): number | null {
  return usage?.holdersRevenue30dUsd ?? facts.holdersRevenue30dUsd?.value ?? null
}

/** What all tokens are worth, because tokens that come later take their share of every growth. */
function dilutedValueOf(
  { market, hasMarketCapConflict }: CoinFigures,
  facts: CoinFacts,
): number | null {
  if (hasMarketCapConflict === true) return null
  const maxSupply = facts.maxSupply?.value ?? null
  // DEX Screener often counts only the tokens of today, so the highest value is the honest one.
  const values = [
    market.fdvUsd,
    market.marketCapUsd,
    maxSupply === null || !market.priceUsd ? null : maxSupply * market.priceUsd,
  ].filter((value): value is number => value !== null)
  return values.length === 0 ? null : Math.max(...values)
}

function rateUsage(figures: CoinFigures, facts: CoinFacts, segment: CoinSegment): ScoreCriterion[] {
  const { usage } = figures
  const scales = SCALES[segment].usage
  const fees = usage?.fees30dUsd ?? null
  const holdersRevenue = holdersRevenueOf(figures, facts)
  const yearly = holdersRevenue === null ? null : (holdersRevenue / 30) * DAYS_PER_YEAR
  const tvl = rate('tvl', scales.tvl, usage?.tvlUsd ?? null)
  const users = rate('users', USER_SCALES[segment], facts.activeUsers30d?.value ?? null, true)
  const useUsers = users.value !== null && (tvl.value === null || users.points > tvl.points)
  return [
    rate('fees', scales.fees, fees ?? facts.fees30dUsd?.value ?? null, fees === null),
    rate(
      'holderIncome',
      scales.holderIncome,
      percentOf(yearly, dilutedValueOf(figures, facts)),
      (usage?.holdersRevenue30dUsd ?? null) === null,
    ),
    useUsers ? users : tvl,
    rate('feesTrend', scales.feesTrend, feesChangePercentOf(usage)),
  ]
}

function valuationOf({ market, hasMarketCapConflict }: CoinFigures): number | null {
  return hasMarketCapConflict === true ? null : (market.marketCapUsd ?? market.fdvUsd)
}

function rateUpside(
  figures: CoinFigures,
  facts: CoinFacts,
  segment: CoinSegment,
): ScoreCriterion[] {
  const scales = SCALES[segment].upside
  const { usage } = figures
  const valuation = dilutedValueOf(figures, facts)
  const loaded = usage?.fees30dUsd ?? null
  const fees = loaded ?? facts.fees30dUsd?.value ?? null
  const yearly = fees === null ? null : (fees / 30) * DAYS_PER_YEAR
  const multiple =
    valuation === null || yearly === null
      ? null
      : yearly <= 0
        ? MAX_FEE_MULTIPLE
        : Math.min(MAX_FEE_MULTIPLE, valuation / yearly)
  return [
    rate('feeMultiple', scales.feeMultiple, multiple, loaded === null),
    rate('size', scales.size, valuation),
  ]
}

/**
 * GeckoTerminal compares only with tokens that exist today. Tokens that can still be created dilute
 * the holders too, so the lower share counts.
 */
function circulatingPercentOf(
  { market, trading, hasMarketCapConflict }: CoinFigures,
  facts: CoinFacts,
): number | null {
  const known = trading?.circulatingPercent ?? null
  const maxSupply = facts.maxSupply?.value ?? null
  if (hasMarketCapConflict === true) return known
  if (known === null || maxSupply === null || !market.marketCapUsd || !market.priceUsd) return known
  return Math.min(known, percentOf(market.marketCapUsd / market.priceUsd, maxSupply) ?? known)
}

function rateTokens(
  figures: CoinFigures,
  facts: CoinFacts,
  segment: CoinSegment,
): ScoreCriterion[] {
  const scales = SCALES[segment].tokens
  const security = figures.hasHolderConflict === true ? null : figures.security
  return [
    rate('topHolders', scales.topHolders, security?.unlockedTopHoldersPercent ?? null),
    rate('circulating', scales.circulating, circulatingPercentOf(figures, facts)),
    rate('creator', scales.creator, security?.creatorPercent ?? null),
  ]
}

function rateDevelopment({ development }: CoinFigures, segment: CoinSegment): ScoreCriterion[] {
  const scales = SCALES[segment].development
  const isHalf = development !== null && (!development.isConfirmed || development.isFork)
  const release = development?.latestReleaseAt ?? null
  // Measured from the time of loading, so that the same data always gives the same score.
  const releaseAge =
    development === null || release === null
      ? null
      : Math.max(0, (Date.parse(development.asOf) - Date.parse(release)) / DAY_MS)
  const commits = development?.commits90d ?? null
  const contributors = development?.contributors ?? null
  return [
    rate('commits', scales.commits, commits, isHalf),
    // People who left long ago do not help a project that nobody works on any more.
    rate(
      'contributors',
      scales.contributors,
      commits === 0 && contributors !== null ? 0 : contributors,
      isHalf,
    ),
    rate('releaseAge', scales.releaseAge, releaseAge, isHalf),
  ]
}

function rateTrading(figures: CoinFigures, segment: CoinSegment): ScoreCriterion[] {
  const scales = SCALES[segment].trading
  const { market, trading } = figures
  const liquidityShare = percentOf(market.liquidityUsd, valuationOf(figures))
  return [
    rate('liquidityShare', scales.liquidityShare, liquidityShare),
    rate('traders', scales.traders, trading?.uniqueTraders24h ?? null),
  ]
}

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0)

export function hasFewOwners({ security, hasHolderConflict }: CoinFigures): boolean {
  return (
    hasHolderConflict !== true && (security?.unlockedTopHoldersPercent ?? 0) > MAX_HOLDERS_PERCENT
  )
}

/** The same figures and facts always give the same score in a group. No agent can send points. */
export function scoreOf(figures: CoinFigures, facts: CoinFacts, segment: CoinSegment): CoinScore {
  const criteria: Record<ScorePart, ScoreCriterion[]> = {
    usage: rateUsage(figures, facts, segment),
    upside: rateUpside(figures, facts, segment),
    tokens: rateTokens(figures, facts, segment),
    development: rateDevelopment(figures, segment),
    trading: rateTrading(figures, segment),
  }
  const all = SCORE_PARTS.flatMap((part) => criteria[part])
  const known = all.map(({ value, maxPoints, isHalf }) =>
    value === null ? 0 : maxPoints * (isHalf ? HALF : 1),
  )
  const exclusions = exclusionsOf(figures, segment)
  const total = Math.round(sum(all.map(({ points }) => points)))
  const caps: [CapReason, boolean][] = [
    ['CONCENTRATED', hasFewOwners(figures)],
    ['USAGE_COLLAPSED', hasCollapsed(figures)],
    ['NO_HOLDER_INCOME', paysHoldersNothing(figures)],
  ]
  const capReasons = caps.flatMap(([reason, applies]) => (applies ? [reason] : []))
  const isCapped = exclusions.length === 0 && capReasons.length > 0 && total > CAPPED_TOTAL
  const partOf = (part: ScorePart) => ({
    points: round(sum(criteria[part].map(({ points }) => points))),
    maxPoints: sum(criteria[part].map(({ maxPoints }) => maxPoints)),
    criteria: criteria[part],
  })
  return {
    formula: SCORE_FORMULA,
    total: exclusions.length > 0 ? null : isCapped ? CAPPED_TOTAL : total,
    dataPercent: Math.round(sum(known)),
    exclusions,
    isCapped,
    capReasons,
    parts: {
      usage: partOf('usage'),
      upside: partOf('upside'),
      tokens: partOf('tokens'),
      development: partOf('development'),
      trading: partOf('trading'),
    },
  }
}
