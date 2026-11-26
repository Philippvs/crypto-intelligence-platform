import {
  moneyAdd,
  moneyCmp,
  moneyDiv,
  moneyIsPositive,
  moneyIsZero,
  moneyMul,
  moneySub,
} from './money'
import type { PaperBracket } from './brackets'
import type {
  PaperAccount,
  PaperFill,
  PaperOrder,
  PaperPosition,
  PaperPositionCycle,
} from './schema'

export type PortfolioState = {
  account: PaperAccount
  positions: Map<string, PaperPosition>
  orders: Map<string, PaperOrder>
  cycles: Map<string, PaperPositionCycle>
  /** Brackets actively being updated during candle processing (optional). */
  brackets?: Map<string, PaperBracket>
}

export function emptyPosition(symbol: string, nowIso: string): PaperPosition {
  return {
    symbol,
    quantity: '0',
    reservedQuantity: '0',
    averageEntryPrice: '0',
    currentPrice: '0',
    marketValue: '0',
    realizedPnl: '0',
    unrealizedPnl: '0',
    priceUpdatedAt: null,
    valuationStale: false,
    updatedAt: nowIso,
  }
}

export function availableQtyForSell(
  position: PaperPosition | null,
  openOrders: PaperOrder[],
  symbol: string,
  excludeOrderId?: string,
): string {
  if (!position || !moneyIsPositive(position.quantity)) return '0'
  const excluded = excludeOrderId ? openOrders.find((order) => order.id === excludeOrderId) : null
  const siblingOcoGroupId = excluded?.ocoGroupId

  const reserved = openOrders
    .filter((order) => {
      if (order.id === excludeOrderId) return false
      if (order.symbol !== symbol || order.side !== 'SELL' || order.status !== 'OPEN') return false
      // Shared OCO pool: stop reservation does not block sibling TP fills in the same group.
      if (
        siblingOcoGroupId &&
        order.ocoGroupId === siblingOcoGroupId &&
        (order.role === 'STOP' || order.role === 'TAKE_PROFIT') &&
        excluded?.role === 'TAKE_PROFIT'
      ) {
        return false
      }
      if (
        siblingOcoGroupId &&
        order.ocoGroupId === siblingOcoGroupId &&
        order.role === 'TAKE_PROFIT' &&
        excluded?.role === 'TAKE_PROFIT'
      ) {
        return false
      }
      return true
    })
    .reduce((sum, order) => moneyAdd(sum, order.reservedQuantity ?? order.quantity), '0')
  const available = moneySub(position.quantity, reserved)
  return moneyCmp(available, '0') > 0 ? available : '0'
}

export function canAffordBuy(account: PaperAccount, order: PaperOrder): boolean {
  const notional = moneyMul(order.limitPrice, order.quantity)
  const fee = moneyMul(notional, account.feeRate)
  const totalCost = moneyAdd(notional, fee)
  const reserved = order.reservedCash ?? '0'
  if (moneyCmp(reserved, totalCost) >= 0) return true
  return moneyCmp(account.availableCash, moneySub(totalCost, reserved)) >= 0
}

/**
 * Apply a simulated fill to working portfolio state (cash, position, order, cycle).
 * Buy fees enter average cost; sell fees reduce proceeds / realized PnL.
 */
export function applyFill(input: {
  state: PortfolioState
  fill: PaperFill
  nowIso: string
  createCycleId: () => string
}): void {
  const { state, fill, nowIso, createCycleId } = input
  const order = state.orders.get(fill.orderId)
  if (!order || order.status !== 'OPEN') {
    throw new Error(`Cannot apply fill for non-open order ${fill.orderId}`)
  }

  if (fill.side === 'BUY') {
    applyBuyFill({ state, fill, order, nowIso, createCycleId })
  } else {
    applySellFill({ state, fill, order, nowIso, createCycleId })
  }

  const remainingQty = moneySub(order.quantity, fill.quantity)
  const isPartial = moneyCmp(remainingQty, '0') > 0

  if (isPartial) {
    const reservedRemaining =
      order.reservedQuantity !== undefined
        ? moneySub(order.reservedQuantity, fill.quantity)
        : undefined
    state.orders.set(order.id, {
      ...order,
      quantity: remainingQty,
      reservedQuantity:
        reservedRemaining !== undefined && moneyCmp(reservedRemaining, '0') > 0
          ? reservedRemaining
          : order.reservedQuantity !== undefined
            ? '0'
            : undefined,
      filledAt: nowIso,
      fillId: fill.id,
    })
  } else {
    state.orders.set(order.id, {
      ...order,
      status: 'FILLED',
      filledAt: nowIso,
      fillId: fill.id,
    })
  }
}

function applyBuyFill(input: {
  state: PortfolioState
  fill: PaperFill
  order: PaperOrder
  nowIso: string
  createCycleId: () => string
}): void {
  const { state, fill, order, nowIso, createCycleId } = input
  const reserved = order.reservedCash ?? moneyAdd(fill.notional, fill.fee)
  const totalCost = moneyAdd(fill.notional, fill.fee)

  let availableCash = state.account.availableCash
  let reservedCash = state.account.reservedCash

  reservedCash = moneySub(reservedCash, reserved)
  if (moneyCmp(reserved, totalCost) >= 0) {
    availableCash = moneyAdd(availableCash, moneySub(reserved, totalCost))
  } else {
    availableCash = moneySub(availableCash, moneySub(totalCost, reserved))
  }

  if (moneyCmp(availableCash, '0') < 0 || moneyCmp(reservedCash, '0') < 0) {
    throw new Error('Cash accounting would go negative on buy fill')
  }

  state.account = {
    ...state.account,
    availableCash,
    reservedCash,
    updatedAt: nowIso,
  }

  const existing = state.positions.get(fill.symbol) ?? emptyPosition(fill.symbol, nowIso)
  const prevQty = existing.quantity
  const nextQty = moneyAdd(prevQty, fill.quantity)
  const prevCost = moneyMul(existing.averageEntryPrice, prevQty)
  // Acquisition cost includes fee.
  const nextCost = moneyAdd(prevCost, totalCost)
  const averageEntryPrice = moneyIsZero(nextQty) ? '0' : moneyDiv(nextCost, nextQty)

  const nextPosition: PaperPosition = {
    ...existing,
    quantity: nextQty,
    averageEntryPrice,
    updatedAt: nowIso,
  }
  state.positions.set(fill.symbol, nextPosition)

  if (moneyIsZero(prevQty) && moneyIsPositive(nextQty)) {
    const cycle: PaperPositionCycle = {
      id: createCycleId(),
      symbol: fill.symbol,
      status: 'OPEN',
      openedAt: nowIso,
      realizedPnl: '0',
      totalBuyFees: fill.fee,
      totalSellFees: '0',
      // Fees are included via cost basis / sell proceeds; net tracks closed PnL.
      netPnl: '0',
    }
    state.cycles.set(cycle.id, cycle)
  } else {
    const openCycle = [...state.cycles.values()].find(
      (cycle) => cycle.symbol === fill.symbol && cycle.status === 'OPEN',
    )
    if (openCycle) {
      state.cycles.set(openCycle.id, {
        ...openCycle,
        totalBuyFees: moneyAdd(openCycle.totalBuyFees, fill.fee),
      })
    }
  }
}

function applySellFill(input: {
  state: PortfolioState
  fill: PaperFill
  order: PaperOrder
  nowIso: string
  createCycleId: () => string
}): void {
  const { state, fill, order, nowIso } = input
  const position = state.positions.get(fill.symbol)
  if (!position || moneyCmp(position.quantity, fill.quantity) < 0) {
    throw new Error('Insufficient position quantity for sell fill')
  }

  const reservedQty = order.reservedQuantity ?? fill.quantity
  const costBasis = moneyMul(position.averageEntryPrice, fill.quantity)
  const proceeds = moneySub(fill.notional, fill.fee)
  const realized = moneySub(proceeds, costBasis)

  state.account = {
    ...state.account,
    availableCash: moneyAdd(state.account.availableCash, proceeds),
    updatedAt: nowIso,
  }

  const nextQty = moneySub(position.quantity, fill.quantity)
  const nextReserved = moneySub(position.reservedQuantity, reservedQty)
  const nextPosition: PaperPosition = {
    ...position,
    quantity: nextQty,
    reservedQuantity: moneyCmp(nextReserved, '0') > 0 ? nextReserved : '0',
    averageEntryPrice: moneyIsZero(nextQty) ? '0' : position.averageEntryPrice,
    realizedPnl: moneyAdd(position.realizedPnl, realized),
    marketValue: moneyIsZero(nextQty) ? '0' : moneyMul(nextQty, position.currentPrice || '0'),
    updatedAt: nowIso,
  }
  state.positions.set(fill.symbol, nextPosition)

  const openCycle = [...state.cycles.values()].find(
    (cycle) => cycle.symbol === fill.symbol && cycle.status === 'OPEN',
  )
  if (openCycle) {
    // `realized` uses avg entry (buy fees in) and sell proceeds (sell fees out).
    const realizedPnl = moneyAdd(openCycle.realizedPnl, realized)
    const totalSellFees = moneyAdd(openCycle.totalSellFees, fill.fee)
    const updated: PaperPositionCycle = {
      ...openCycle,
      realizedPnl,
      totalSellFees,
      netPnl: realizedPnl,
    }
    if (moneyIsZero(nextQty)) {
      state.cycles.set(openCycle.id, {
        ...updated,
        status: 'CLOSED',
        closedAt: nowIso,
      })
    } else {
      state.cycles.set(openCycle.id, updated)
    }
  }
}
