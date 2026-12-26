import type { CoinSegment, CoinStage, MoonshotCoin, OpenPoint } from './model'
import { hasCollapsed, hasFewOwners, holdersRevenueOf, paysHoldersNothing } from './score'
import { SEGMENT_RULES } from './segments'

/** Below this share of checked points a score says more about the gaps than about the coin. */
export const MIN_DATA_PERCENT = 60
/** Only the best coins count as validated. */
export const MIN_VALIDATED_SCORE = 60
/** A launch week says nothing about lasting use. */
const MIN_FEE_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000
const WATCHLIST_REVIEW_DAYS = 7

type Rated = Pick<MoonshotCoin, 'figures' | 'facts' | 'score' | 'productUrl'>

type Usage = Pick<Rated, 'figures' | 'facts'>

/** Highest known figure of each kind; 0 when unknown. */
function usageOf({ figures: { usage }, facts }: Usage) {
  const highest = (...values: (number | null | undefined)[]): number =>
    Math.max(...values.map((value) => value ?? 0))
  return {
    fees: highest(
      usage?.fees30dUsd ?? facts.fees30dUsd?.value,
      usage?.revenue30dUsd ?? facts.revenue30dUsd?.value,
    ),
    tvl: highest(usage?.tvlUsd),
    users: highest(facts.activeUsers30d?.value),
  }
}

function hasUsage(coin: Usage): boolean {
  return Object.values(usageOf(coin)).some((value) => value > 0)
}

function hasEnoughUsage(coin: Usage, segment: CoinSegment): boolean {
  const { minUsage } = SEGMENT_RULES[segment]
  const { fees, tvl, users } = usageOf(coin)
  return fees >= minUsage.feesUsd || tvl >= minUsage.tvlUsd || users >= minUsage.users
}

function isTooNew({ figures: { usage } }: Usage): boolean {
  const days = usage?.feeDays ?? null
  return (usage?.fees30dUsd ?? 0) > 0 && days !== null && days < MIN_FEE_DAYS
}

/** A new coin with one of these is too weak even for the watchlist. Listed coins stay. */
const BLOCKS_NEW_COINS: readonly OpenPoint[] = [
  'EXCLUDED',
  'NO_USAGE_FIGURE',
  'LITTLE_USAGE',
  'USAGE_COLLAPSED',
  'CONCENTRATED',
  'NO_HOLDER_INCOME',
]

export function weaknessesOf(openPoints: readonly OpenPoint[]): OpenPoint[] {
  return openPoints.filter((point) => BLOCKS_NEW_COINS.includes(point))
}

/** Names everything that has to be cleared up before the coin counts as checked. */
export function stageOf(
  coin: Rated,
  segment: CoinSegment,
): { stage: CoinStage; openPoints: OpenPoint[] } {
  const { figures, score } = coin
  const checks: [OpenPoint, boolean][] = [
    ['EXCLUDED', score.exclusions.length > 0],
    ['PRICE_CONFLICT', figures.hasPriceConflict === true],
    ['MARKET_CAP_CONFLICT', figures.hasMarketCapConflict === true],
    ['NO_PRODUCT_PROOF', (coin.productUrl ?? null) === null],
    ['NO_USAGE_FIGURE', !hasUsage(coin)],
    ['LITTLE_USAGE', hasUsage(coin) && !hasEnoughUsage(coin, segment)],
    ['TOO_NEW', isTooNew(coin)],
    ['USAGE_COLLAPSED', hasCollapsed(figures)],
    ['CONCENTRATED', hasFewOwners(figures)],
    ['HOLDER_CONFLICT', figures.hasHolderConflict === true],
    ['NO_SECURITY_CHECK', figures.security === null],
    ['LITTLE_DATA', score.dataPercent < MIN_DATA_PERCENT],
    ['NO_HOLDER_INCOME', paysHoldersNothing(figures)],
    ['NO_HOLDER_FIGURE', !holdersRevenueOf(figures, coin.facts) && !paysHoldersNothing(figures)],
    ['LOW_SCORE', score.total !== null && score.total < MIN_VALIDATED_SCORE],
  ]
  const openPoints = checks.flatMap(([point, isOpen]) => (isOpen ? [point] : []))
  return { stage: openPoints.length === 0 ? 'VALIDATED' : 'WATCHLIST', openPoints }
}

/** A coin on the watchlist gets a new check every week. */
export function isReviewDue(coin: Pick<MoonshotCoin, 'stage' | 'reviewedAt'>, now: Date): boolean {
  return (
    coin.stage !== 'VALIDATED' &&
    now.getTime() - Date.parse(coin.reviewedAt) >= WATCHLIST_REVIEW_DAYS * DAY_MS
  )
}
