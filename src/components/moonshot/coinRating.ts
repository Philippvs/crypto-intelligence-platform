import {
  scoreParts,
  type CoinSegment,
  type MoonshotCoin,
  type OpenPoint,
  type ScoreCriterion,
} from '../../data/moonshotSchemas'
import {
  formatCount,
  formatCriterion,
  formatPercent,
  formatUsd,
  SEGMENT_MINIMUMS,
} from './moonshotLabels'

type CriterionId = ScoreCriterion['id']
export type Rating = 'good' | 'fair' | 'weak' | 'unknown'

/**
 * Round numbers near two thirds and one third of the points in functions/…/moonshot/score.ts; a test
 * compares both. Where `good` is the smaller number, less is better.
 */
type Limits = Readonly<Record<CriterionId, { good: number; weak: number }>>
const SMALL_CAP_LIMITS: Limits = {
  fees: { good: 200_000, weak: 50_000 },
  holderIncome: { good: 7, weak: 3 },
  tvl: { good: 6_000_000, weak: 800_000 },
  users: { good: 10_000, weak: 2500 },
  feesTrend: { good: 15, weak: -15 },
  feeMultiple: { good: 15, weak: 35 },
  size: { good: 15_000_000, weak: 35_000_000 },
  topHolders: { good: 35, weak: 55 },
  circulating: { good: 70, weak: 50 },
  creator: { good: 3, weak: 7 },
  commits: { good: 20, weak: 5 },
  contributors: { good: 5, weak: 2 },
  releaseAge: { good: 160, weak: 260 },
  liquidityShare: { good: 5, weak: 2 },
  traders: { good: 175, weak: 60 },
}
export const RATING_LIMITS: Readonly<Record<CoinSegment, Limits>> = {
  SMALL_CAP: SMALL_CAP_LIMITS,
  MID_CAP: {
    ...SMALL_CAP_LIMITS,
    fees: { good: 2_000_000, weak: 500_000 },
    tvl: { good: 100_000_000, weak: 25_000_000 },
    users: { good: 100_000, weak: 25_000 },
    size: { good: 200_000_000, weak: 450_000_000 },
    liquidityShare: { good: 1, weak: 0.4 },
    traders: { good: 750, weak: 275 },
  },
}

export function rateValue(id: CriterionId, value: number | null, segment: CoinSegment): Rating {
  if (value === null) return 'unknown'
  const { good, weak } = RATING_LIMITS[segment][id]
  if (good > weak) return value >= good ? 'good' : value < weak ? 'weak' : 'fair'
  return value <= good ? 'good' : value > weak ? 'weak' : 'fair'
}

export function describeLimits(id: CriterionId, segment: CoinSegment): string {
  const { good, weak } = RATING_LIMITS[segment][id]
  const isMoreBetter = good > weak
  return `Good ${isMoreBetter ? 'from' : 'up to'} ${formatCriterion(id, good)}, weak ${isMoreBetter ? 'below' : 'above'} ${formatCriterion(id, weak)}`
}

const criteriaOf = ({ score }: MoonshotCoin): ScoreCriterion[] =>
  scoreParts.flatMap((part) => score.parts[part].criteria)

export function ratedCriteria(coin: MoonshotCoin): Record<Rating, ScoreCriterion[]> {
  const groups: Record<Rating, ScoreCriterion[]> = { good: [], fair: [], weak: [], unknown: [] }
  for (const criterion of criteriaOf(coin)) {
    groups[rateValue(criterion.id, criterion.value, coin.segment)].push(criterion)
  }
  return groups
}

export type Requirement = {
  id: string
  label: string
  value: string
  state: 'met' | 'failed' | 'unknown'
}

function usageText({ figures: { usage }, facts }: MoonshotCoin): string {
  const fees = usage?.fees30dUsd ?? facts.fees30dUsd?.value ?? null
  const revenue = usage?.revenue30dUsd ?? facts.revenue30dUsd?.value ?? null
  const deposits = usage?.tvlUsd ?? null
  const users = facts.activeUsers30d?.value ?? null
  const known = [
    fees === null ? null : `${formatUsd(fees)} fees`,
    fees !== null || revenue === null ? null : `${formatUsd(revenue)} revenue`,
    deposits === null ? null : `${formatUsd(deposits)} deposits`,
    users === null ? null : `${formatCount(users)} users`,
  ].filter((text) => text !== null)
  return known.length === 0 ? 'No data' : known.join(', ')
}

/** What a coin needs to count as validated. The server decides; this only shows its result. */
export function requirementsOf(coin: MoonshotCoin): Requirement[] {
  const { score, figures, openPoints } = coin
  const { market, security } = figures
  const minimum = SEGMENT_MINIMUMS[coin.segment]
  const isOpen = (point: OpenPoint): boolean => openPoints.includes(point)
  const stateOf = (isFailed: boolean, isUnknown: boolean): Requirement['state'] =>
    isFailed ? 'failed' : isUnknown ? 'unknown' : 'met'
  const valueOf = (id: CriterionId): number | null =>
    criteriaOf(coin).find((criterion) => criterion.id === id)?.value ?? null
  const holders = valueOf('topHolders')
  const trend = valueOf('feesTrend')
  const holderIncome = valueOf('holderIncome')
  const feeDays = figures.usage?.feeDays ?? null
  const findings = security?.critical.length ?? 0
  const conflicts = [
    isOpen('PRICE_CONFLICT') ? 'price' : null,
    isOpen('MARKET_CAP_CONFLICT') ? 'market cap' : null,
  ].filter((text) => text !== null)

  return [
    {
      id: 'security',
      label: 'No critical security finding',
      value: security === null ? 'No data' : findings === 0 ? 'None' : `${findings} found`,
      state: stateOf(score.exclusions.includes('CRITICAL_SECURITY'), security === null),
    },
    {
      id: 'liquidity',
      label: `At least $${formatCount(minimum.liquidityUsd)} liquidity`,
      value: formatUsd(market.liquidityUsd),
      state: stateOf(score.exclusions.includes('LOW_LIQUIDITY'), market.liquidityUsd === null),
    },
    {
      id: 'sellTax',
      label: 'At most 10% tax on selling',
      value: formatPercent(security?.sellTaxPercent ?? null),
      state: stateOf(
        score.exclusions.includes('HIGH_SELL_TAX'),
        (security?.sellTaxPercent ?? null) === null,
      ),
    },
    {
      id: 'product',
      label: 'Page of a working product',
      value: isOpen('NO_PRODUCT_PROOF') ? 'Not found' : 'Found',
      state: stateOf(false, isOpen('NO_PRODUCT_PROOF')),
    },
    {
      id: 'usage',
      label: `$${formatCount(minimum.feesUsd)} fees in 30 days, $${formatCount(minimum.tvlUsd)} deposits or ${formatCount(minimum.users)} users`,
      value: usageText(coin),
      state: stateOf(isOpen('LITTLE_USAGE'), isOpen('NO_USAGE_FIGURE')),
    },
    {
      id: 'feesTrend',
      label: 'Fees did not fall by more than 50%',
      value: formatCriterion('feesTrend', trend),
      state: stateOf(isOpen('USAGE_COLLAPSED'), trend === null),
    },
    {
      id: 'feeDays',
      label: 'Fees on at least 30 days',
      value: feeDays === null ? 'No data' : `${formatCount(feeDays)} days`,
      state: stateOf(isOpen('TOO_NEW'), feeDays === null),
    },
    {
      id: 'holderIncome',
      label: 'Token holders get a part of the fees',
      value: formatCriterion('holderIncome', holderIncome),
      state: stateOf(isOpen('NO_HOLDER_INCOME'), isOpen('NO_HOLDER_FIGURE')),
    },
    {
      id: 'holders',
      label: 'Largest holders own at most 80%',
      value: isOpen('HOLDER_CONFLICT') ? 'Sources disagree' : formatPercent(holders),
      state: stateOf(isOpen('CONCENTRATED'), isOpen('HOLDER_CONFLICT') || holders === null),
    },
    {
      id: 'agreement',
      label: 'Sources agree on price and market cap',
      value: conflicts.length === 0 ? 'No conflict' : `Conflict: ${conflicts.join(', ')}`,
      state: stateOf(conflicts.length > 0, false),
    },
    {
      id: 'data',
      label: 'At least 60% of the points could be checked',
      value: formatPercent(score.dataPercent),
      state: stateOf(isOpen('LITTLE_DATA'), false),
    },
    {
      id: 'score',
      label: 'At least 60 points',
      value: score.total === null ? 'No score' : `${score.total} points`,
      state: stateOf(score.total === null || isOpen('LOW_SCORE'), false),
    },
  ]
}
