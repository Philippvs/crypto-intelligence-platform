import type { CoinFigures, CoinStage, MoonshotCoin, OpenPoint } from './model'

/** Below this share of checked points a score says more about the gaps than about the coin. */
export const MIN_DATA_PERCENT = 60
const DAY_MS = 24 * 60 * 60 * 1000
const WATCHLIST_REVIEW_DAYS = 7

type Rated = Pick<MoonshotCoin, 'figures' | 'facts' | 'score' | 'productUrl'>

function hasUsage({ figures: { usage }, facts }: Pick<Rated, 'figures' | 'facts'>): boolean {
  return [
    usage?.fees30dUsd,
    usage?.revenue30dUsd,
    usage?.tvlUsd,
    facts.fees30dUsd?.value,
    facts.revenue30dUsd?.value,
    facts.activeUsers30d?.value,
  ].some((value) => (value ?? 0) > 0)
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

/** Names every gap instead of turning it into a bad mark. */
export function stageOf(coin: Rated): { stage: CoinStage; openPoints: OpenPoint[] } {
  const { figures, score } = coin
  const checks: [OpenPoint, boolean][] = [
    ['EXCLUDED', score.exclusions.length > 0],
    ['PRICE_CONFLICT', figures.hasPriceConflict === true],
    ['NO_PRODUCT_PROOF', (coin.productUrl ?? null) === null],
    ['NO_USAGE_FIGURE', !hasUsage(coin)],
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
