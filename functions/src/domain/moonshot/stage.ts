import type { CoinFigures, CoinSegment, CoinStage, MoonshotCoin, OpenPoint } from './model'
import { hasFewOwners } from './score'
import { SEGMENT_RULES } from './segments'

/** Below this share of checked points a score says more about the gaps than about the coin. */
export const MIN_DATA_PERCENT = 60
/** Fees of the last month compared with an average month of the 90 days before. */
const COLLAPSED_FEES_SHARE = 0.2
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

function hasCollapsed({ figures: { usage } }: Usage): boolean {
  const fees = usage?.fees30dUsd ?? null
  const before = usage?.feesAverageMonthBeforeUsd ?? null
  return fees !== null && before !== null && fees < before * COLLAPSED_FEES_SHARE
}

function isTooNew({ figures: { usage } }: Usage): boolean {
  const days = usage?.feeDays ?? null
  return (usage?.fees30dUsd ?? 0) > 0 && days !== null && days < MIN_FEE_DAYS
}

/** Without any of these there is nothing to watch. */
export function hasPositiveSign(coin: {
  figures: CoinFigures
  facts: MoonshotCoin['facts']
  productUrl: string | null
}): boolean {
  return (
    coin.productUrl !== null || hasUsage(coin) || (coin.figures.development?.commits90d ?? 0) > 0
  )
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
    ['USAGE_COLLAPSED', hasCollapsed(coin)],
    ['CONCENTRATED', hasFewOwners(figures)],
    ['HOLDER_CONFLICT', figures.hasHolderConflict === true],
    ['NO_SECURITY_CHECK', figures.security === null],
    ['LITTLE_DATA', score.dataPercent < MIN_DATA_PERCENT],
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
