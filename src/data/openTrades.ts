import type { PaperBracket, PaperOrder, PaperPosition } from './paperTradingSchemas'
import { describeTrades, listActiveSetupTrades } from './setupTrades'

/** `averageEntry` covers the whole coin, `entry` one trade. */
export type TradeLevelKind = 'averageEntry' | 'entry' | 'buy' | 'sell' | 'takeProfit' | 'stop'
export type TradeLevel = { kind: TradeLevelKind; price: number }

export type OpenTrade = {
  id: string
  name: string
  shortName: string
  /** E.g. "in position · 2 buys open"; empty when there is nothing to add. */
  state: string
  /** Highest price first. */
  levels: TradeLevel[]
}

type TradeOrder = Pick<
  PaperOrder,
  'symbol' | 'side' | 'role' | 'status' | 'limitPrice' | 'triggerPrice' | 'quantity' | 'bracketId'
>
type TradeBracket = Pick<
  PaperBracket,
  'id' | 'setupId' | 'asset' | 'entryLow' | 'entryHigh' | 'filledBase' | 'exitedBase' | 'createdAt'
>
type TradePosition = Pick<PaperPosition, 'symbol' | 'quantity' | 'averageEntryPrice'>

const MANUAL_TRADE_ID = 'manual'
/** Share of a position that may be rounding instead of a manual buy. */
const QUANTITY_TOLERANCE = 0.001

function isLive(order: TradeOrder): boolean {
  return order.status === 'OPEN' || order.status === 'CONDITIONAL'
}

function levelKind(order: TradeOrder): TradeLevelKind {
  if (order.role === 'STOP') return 'stop'
  if (order.role === 'TAKE_PROFIT') return 'takeProfit'
  return order.side === 'BUY' ? 'buy' : 'sell'
}

function liveLevels(orders: readonly TradeOrder[]): TradeLevel[] {
  return orders.filter(isLive).map((order) => ({
    kind: levelKind(order),
    price: Number(order.triggerPrice ?? order.limitPrice),
  }))
}

/** Paper buys fill at their limit price. */
function averageEntry(orders: readonly TradeOrder[]): TradeLevel[] {
  const filled = orders.filter((order) => order.role === 'ENTRY' && order.status === 'FILLED')
  const quantity = filled.reduce((sum, order) => sum + Number(order.quantity), 0)
  const cost = filled.reduce(
    (sum, order) => sum + Number(order.quantity) * Number(order.limitPrice),
    0,
  )
  return quantity > 0 ? [{ kind: 'entry', price: cost / quantity }] : []
}

/** One level per kind and price, highest first. */
function normalizeLevels(levels: readonly TradeLevel[]): TradeLevel[] {
  const unique = new Map(
    levels
      .filter((level) => Number.isFinite(level.price) && level.price > 0)
      .map((level) => [`${level.kind}:${String(level.price)}`, level]),
  )
  return [...unique.values()].sort((a, b) => b.price - a.price)
}

/** Open Paper trades of one coin. `brackets` is null when they could not be loaded. */
export function listOpenTrades(
  asset: string,
  orders: readonly TradeOrder[],
  brackets: readonly TradeBracket[] | null,
  positions: readonly TradePosition[],
): OpenTrade[] {
  const symbolAsset = asset.toUpperCase()
  const isAsset = (symbol: string): boolean => symbol.split('/')[0] === symbolAsset
  const assetOrders = orders.filter((order) => isAsset(order.symbol))
  const assetBrackets = (brackets ?? []).filter(
    (bracket) => bracket.asset.toUpperCase() === symbolAsset,
  )
  const active = new Map(
    listActiveSetupTrades(assetBrackets, assetOrders).map((trade) => [trade.bracketId, trade]),
  )
  const createdAt = new Map(assetBrackets.map((bracket) => [bracket.id, bracket.createdAt]))

  const tradeIds = new Set([
    ...active.keys(),
    ...assetOrders.filter(isLive).flatMap((order) => order.bracketId ?? []),
  ])
  const trades = [...tradeIds]
    .sort((a, b) => (createdAt.get(a) ?? '').localeCompare(createdAt.get(b) ?? ''))
    .map((id, index): OpenTrade => {
      const trade = active.get(id)
      const tradeOrders = assetOrders.filter((order) => order.bracketId === id)
      return {
        id,
        name: `Trade ${String(index + 1)}`,
        shortName: `T${String(index + 1)}`,
        state: trade !== undefined ? describeTrades([trade]) : '',
        levels: normalizeLevels([
          ...liveLevels(tradeOrders),
          ...(trade?.inPosition === true ? averageEntry(tradeOrders) : []),
        ]),
      }
    })

  const position = positions.find((row) => isAsset(row.symbol) && Number(row.quantity) > 0)
  const heldByTrades = assetBrackets.reduce(
    (sum, bracket) => sum + Number(bracket.filledBase) - Number(bracket.exitedBase),
    0,
  )
  // Without brackets there is no telling which part of the position was bought by hand.
  const manualPosition =
    brackets !== null &&
    position !== undefined &&
    Number(position.quantity) - heldByTrades > Number(position.quantity) * QUANTITY_TOLERANCE
      ? position
      : null
  const manualLevels = normalizeLevels([
    ...liveLevels(assetOrders.filter((order) => order.bracketId === undefined)),
    ...(manualPosition !== null
      ? [{ kind: 'averageEntry' as const, price: Number(manualPosition.averageEntryPrice) }]
      : []),
  ])
  if (manualLevels.length > 0) {
    trades.push({
      id: MANUAL_TRADE_ID,
      name: manualPosition !== null ? 'Manual trade' : 'Manual orders',
      shortName: 'M',
      state: manualPosition !== null ? 'in position' : '',
      levels: manualLevels,
    })
  }
  return trades.filter((trade) => trade.levels.length > 0)
}
