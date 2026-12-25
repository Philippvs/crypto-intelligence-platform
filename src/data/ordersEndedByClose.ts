import type { PaperBracket, PaperOrder } from './paperTradingSchemas'

/** Open orders the backend cancels when the position in `symbol` is closed. */
export function ordersEndedByClose<
  Order extends Pick<PaperOrder, 'symbol' | 'side' | 'status' | 'bracketId'>,
>(
  symbol: string,
  orders: readonly Order[],
  brackets: readonly Pick<PaperBracket, 'id' | 'filledBase' | 'exitedBase'>[],
): Order[] {
  const holding = new Set(
    brackets.filter((row) => Number(row.filledBase) > Number(row.exitedBase)).map((row) => row.id),
  )
  return orders.filter((order) => {
    if (order.symbol !== symbol) return false
    if (order.bracketId !== undefined && holding.has(order.bracketId)) {
      return order.status === 'OPEN' || order.status === 'CONDITIONAL'
    }
    return order.side === 'SELL' && order.status === 'OPEN'
  })
}
