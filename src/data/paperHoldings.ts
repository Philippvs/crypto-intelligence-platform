import type { PaperOrder, PaperPosition } from './paperTradingSchemas'

export type PaperHoldings = {
  position: PaperPosition | null
  /** Prices of all open orders, highest first. */
  buys: number[]
  sells: number[]
  stops: number[]
}

/** What the user holds and has on order in Paper for one coin. */
export function paperHoldingsFor(
  asset: string,
  positions: readonly PaperPosition[],
  orders: readonly PaperOrder[],
): PaperHoldings {
  const isAsset = (symbol: string): boolean => symbol.split('/')[0] === asset.toUpperCase()
  const open = orders.filter(
    (order) => isAsset(order.symbol) && (order.status === 'OPEN' || order.status === 'CONDITIONAL'),
  )
  const prices = (rows: PaperOrder[]): number[] =>
    rows.map((order) => Number(order.triggerPrice ?? order.limitPrice)).sort((a, b) => b - a)

  return {
    position: positions.find((row) => isAsset(row.symbol) && Number(row.quantity) > 0) ?? null,
    buys: prices(open.filter((order) => order.side === 'BUY')),
    sells: prices(open.filter((order) => order.side === 'SELL' && order.role !== 'STOP')),
    stops: prices(open.filter((order) => order.role === 'STOP')),
  }
}
