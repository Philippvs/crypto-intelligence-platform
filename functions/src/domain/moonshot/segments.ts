import type { CoinFigures, CoinSegment } from './model'

const MILLION = 1_000_000

export type SegmentRules = {
  /** Market cap of a new coin, in USD. The upper limit does not belong to the range. */
  newCoins: { from: number; below: number }
  /** Below this a coin gets no score. */
  minLiquidityUsd: number
  /** Any one of these shows that a product is really used. */
  minUsage: { feesUsd: number; tvlUsd: number; users: number }
}

export const SEGMENT_RULES: Readonly<Record<CoinSegment, SegmentRules>> = {
  SMALL_CAP: {
    newCoins: { from: 0, below: 100 * MILLION },
    minLiquidityUsd: 50_000,
    minUsage: { feesUsd: 10_000, tvlUsd: 100_000, users: 500 },
  },
  MID_CAP: {
    newCoins: { from: 100 * MILLION, below: 1000 * MILLION },
    minLiquidityUsd: 500_000,
    minUsage: { feesUsd: 100_000, tvlUsd: 5 * MILLION, users: 5000 },
  },
}

/** The space between both limits keeps a coin near 100 million from moving every day. */
export const BECOMES_MID_CAP_USD = 120 * MILLION
export const BECOMES_SMALL_CAP_USD = 80 * MILLION

/** Coins and reports from before there were groups. */
export const DEFAULT_SEGMENT: CoinSegment = 'SMALL_CAP'

export const segmentNames: Readonly<Record<CoinSegment, string>> = {
  SMALL_CAP: 'small caps',
  MID_CAP: 'mid caps',
}

/** Null when unknown or disputed. The value of all tokens is no market cap. */
export function sureMarketCapOf(figures: CoinFigures): number | null {
  if (figures.hasMarketCapConflict === true || figures.hasPriceConflict === true) return null
  return figures.market.marketCapUsd ?? figures.coinMarketCap?.marketCapUsd ?? null
}

/** Moves a listed coin only when its market cap is sure and clearly outside of its group. */
export function segmentAfterRefresh(current: CoinSegment, figures: CoinFigures): CoinSegment {
  const marketCap = sureMarketCapOf(figures)
  if (marketCap === null) return current
  if (current === 'SMALL_CAP' && marketCap >= BECOMES_MID_CAP_USD) return 'MID_CAP'
  if (current === 'MID_CAP' && marketCap < BECOMES_SMALL_CAP_USD) return 'SMALL_CAP'
  return current
}

/** Says why a new coin does not belong into this group; null when it does. */
export function newCoinProblem(segment: CoinSegment, figures: CoinFigures): string | null {
  const { from, below } = SEGMENT_RULES[segment].newCoins
  const marketCap = sureMarketCapOf(figures)
  if (marketCap === null) {
    // Disputed figures are an open point of the watchlist. Without any figure a tiny coin could slip in.
    const isUnknown =
      figures.market.marketCapUsd === null && (figures.coinMarketCap?.marketCapUsd ?? null) === null
    return segment === 'MID_CAP' && isUnknown
      ? 'No source knows the market cap, so nobody can say whether this is a mid cap. Put it into openCandidates.'
      : null
  }
  if (marketCap >= from && marketCap < below) return null
  const range = `from ${from.toLocaleString('en-US')} to below ${below.toLocaleString('en-US')} USD`
  return `The market cap is ${Math.round(marketCap).toLocaleString('en-US')} USD, but new ${segmentNames[segment]} need one ${range}. Reject it as ${marketCap < from ? 'TOO_SMALL' : 'TOO_LARGE'}; if it fits another group, the search for that group will find it.`
}
