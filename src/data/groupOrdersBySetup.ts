import type { PaperBracket, PaperOrder } from './paperTradingSchemas'

export type TradeOrders<Bracket> = {
  bracketId: string
  /** Null when the trade details could not be loaded. */
  bracket: Bracket | null
  /** Highest price first, like a price ladder. */
  orders: PaperOrder[]
}

export type SetupOrders<Bracket> = {
  key: string
  trades: TradeOrders<Bracket>[]
}

export type GroupedOrders<Bracket> = {
  setups: SetupOrders<Bracket>[]
  /** Orders placed by hand, without a setup. */
  manual: PaperOrder[]
}

function byPriceDescending(a: PaperOrder, b: PaperOrder): number {
  return Number(b.limitPrice) - Number(a.limitPrice)
}

/** Groups orders by setup, then by trade. Every order ends up in exactly one place. */
export function groupOrdersBySetup<Bracket extends Pick<PaperBracket, 'id' | 'setupId'>>(
  orders: readonly PaperOrder[],
  brackets: readonly Bracket[],
): GroupedOrders<Bracket> {
  const bracketById = new Map(brackets.map((bracket) => [bracket.id, bracket]))
  const setups = new Map<string, Map<string, TradeOrders<Bracket>>>()
  const manual: PaperOrder[] = []

  for (const order of [...orders].sort(byPriceDescending)) {
    if (order.bracketId === undefined) {
      manual.push(order)
      continue
    }
    const bracket = bracketById.get(order.bracketId) ?? null
    const key = bracket !== null ? `setup:${bracket.setupId}` : `trade:${order.bracketId}`
    const trades = setups.get(key) ?? new Map<string, TradeOrders<Bracket>>()
    const trade = trades.get(order.bracketId) ?? { bracketId: order.bracketId, bracket, orders: [] }
    trade.orders.push(order)
    trades.set(order.bracketId, trade)
    setups.set(key, trades)
  }

  return {
    setups: [...setups].map(([key, trades]) => ({ key, trades: [...trades.values()] })),
    manual,
  }
}

/** Stop and take-profit protect a position; the backend rejects cancelling them. */
export function isCancellable(order: Pick<PaperOrder, 'status' | 'role'>): boolean {
  return order.status === 'OPEN' && order.role !== 'STOP' && order.role !== 'TAKE_PROFIT'
}
