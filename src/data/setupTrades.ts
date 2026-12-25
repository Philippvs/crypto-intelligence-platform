import type { PaperBracket, PaperOrder } from './paperTradingSchemas'
import type { TradeSetupDocument } from './tradeSetupSchemas'

/** A Paper trade placed from a setup that still has open buys or an open position. */
export type SetupTrade = {
  bracketId: string
  setupId: string
  asset: string
  entryLow: number
  entryHigh: number
  openBuys: number
  inPosition: boolean
}

export type RelatedTrades = {
  /** Trades placed from this very setup. */
  own: SetupTrade[]
  /** Trades from other setups on the same asset with an overlapping entry zone. */
  similar: SetupTrade[]
}

type TradeBracket = Pick<
  PaperBracket,
  'id' | 'setupId' | 'asset' | 'entryLow' | 'entryHigh' | 'filledBase' | 'exitedBase'
>
type TradeOrder = Pick<PaperOrder, 'bracketId' | 'role' | 'status'>

export function listActiveSetupTrades(
  brackets: readonly TradeBracket[],
  orders: readonly TradeOrder[],
): SetupTrade[] {
  return brackets
    .map((bracket) => ({
      bracketId: bracket.id,
      setupId: bracket.setupId,
      asset: bracket.asset.toUpperCase(),
      entryLow: Number(bracket.entryLow),
      entryHigh: Number(bracket.entryHigh),
      openBuys: orders.filter(
        (order) =>
          order.bracketId === bracket.id && order.role === 'ENTRY' && order.status === 'OPEN',
      ).length,
      inPosition: Number(bracket.filledBase) > Number(bracket.exitedBase),
    }))
    .filter((trade) => trade.openBuys > 0 || trade.inPosition)
}

export function findRelatedTrades(
  setup: Pick<TradeSetupDocument, 'id' | 'asset' | 'direction' | 'entryLow' | 'entryHigh'>,
  trades: readonly SetupTrade[],
): RelatedTrades {
  return {
    own: trades.filter((trade) => trade.setupId === setup.id),
    // Paper trades are long only, so a short setup is never the same trade.
    similar: trades.filter(
      (trade) =>
        setup.direction === 'long' &&
        trade.setupId !== setup.id &&
        trade.asset === setup.asset.toUpperCase() &&
        trade.entryLow <= setup.entryHigh &&
        trade.entryHigh >= setup.entryLow,
    ),
  }
}

/** Whether the setup, or a similar one, already has an active trade. */
export function hasRelatedTrade(
  setup: Parameters<typeof findRelatedTrades>[0],
  trades: readonly SetupTrade[],
): boolean {
  const related = findRelatedTrades(setup, trades)
  return related.own.length > 0 || related.similar.length > 0
}

/** Short state of one or more trades, e.g. "in position · 2 buys open". */
export function describeTrades(trades: readonly SetupTrade[]): string {
  const openBuys = trades.reduce((sum, trade) => sum + trade.openBuys, 0)
  const parts: string[] = []
  if (trades.some((trade) => trade.inPosition)) parts.push('in position')
  if (openBuys > 0) parts.push(`${openBuys} ${openBuys === 1 ? 'buy' : 'buys'} open`)
  return parts.join(' · ')
}
