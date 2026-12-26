import type { MoonshotCoin } from './moonshotSchemas'

export const coinLists = ['all', 'validated', 'watchlist', 'favorites', 'hidden'] as const
export type CoinList = (typeof coinLists)[number]

export const coinOrders = ['score', 'newest', 'marketCap'] as const
export type CoinOrder = (typeof coinOrders)[number]

const NEW_FOR_MS = 48 * 60 * 60 * 1000

/** Hidden coins appear only in their own list. */
export function isInList(coin: MoonshotCoin, list: CoinList): boolean {
  if (list === 'hidden') return coin.mark === 'HIDDEN'
  if (list === 'favorites') return coin.mark === 'FAVORITE'
  if (coin.mark === 'HIDDEN') return false
  if (list === 'validated') return coin.stage === 'VALIDATED'
  if (list === 'watchlist') return coin.stage === 'WATCHLIST'
  return true
}

/** Market cap from DEX Screener, or the fully diluted value when it is unknown. */
export function valuationOf(coin: MoonshotCoin): { usd: number | null; isDiluted: boolean } {
  const { marketCapUsd, fdvUsd } = coin.figures.market
  return marketCapUsd === null
    ? { usd: fdvUsd, isDiluted: fdvUsd !== null }
    : { usd: marketCapUsd, isDiluted: false }
}

export function selectCoins(
  coins: readonly MoonshotCoin[],
  list: CoinList,
  order: CoinOrder,
): MoonshotCoin[] {
  const compare = {
    // The watchlist after the checked coins, because gaps make its points hard to compare.
    // Coins without a score last.
    score: (a, b) =>
      Number(a.stage === 'WATCHLIST') - Number(b.stage === 'WATCHLIST') ||
      (b.score.total ?? -1) - (a.score.total ?? -1),
    newest: (a, b) => b.foundAt.localeCompare(a.foundAt),
    // Smallest first; unknown values last.
    marketCap: (a, b) => (valuationOf(a).usd ?? Infinity) - (valuationOf(b).usd ?? Infinity) || 0,
  } satisfies Record<CoinOrder, (a: MoonshotCoin, b: MoonshotCoin) => number>
  return coins
    .filter((coin) => isInList(coin, list))
    .sort((a, b) => compare[order](a, b) || a.name.localeCompare(b.name))
}

export function isNewCoin(coin: MoonshotCoin, now: number): boolean {
  return now - Date.parse(coin.foundAt) < NEW_FOR_MS
}

export type TextPart = { text: string; href?: string }

/** Splits plain text so that web addresses can be shown as links. */
export function splitLinks(text: string): TextPart[] {
  return text.split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]])/).flatMap((part, index) => {
    if (part === '') return []
    return index % 2 === 1 ? [{ text: part, href: part }] : [{ text: part }]
  })
}
