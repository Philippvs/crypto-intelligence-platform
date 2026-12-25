import {
  activateBracketOnEntryFill,
  applyOcoAfterExitFill,
  reconcileBracketProtection,
  type PaperBracket,
  type PaperBracketActivationLot,
} from './brackets'
import { firstEligibleCandleOpenAfter, type DecimalOHLCVCandle } from './marketData'
import { moneyAdd, moneyCmp, moneyIsPositive, moneyMul, moneySub } from './money'

function moneyMinNonNegative(a: string, b: string): string {
  return moneyCmp(a, b) <= 0 ? a : b
}
import { applyFill, availableQtyForSell, canAffordBuy, type PortfolioState } from './portfolio'
import {
  PAPER_EXECUTION_MODEL,
  type PaperFill,
  type PaperOrder,
  type PaperOrderSide,
} from './schema'

export function wouldFillLimitOrder(
  side: PaperOrderSide,
  limitPrice: string,
  candle: DecimalOHLCVCandle,
): boolean {
  if (side === 'BUY') {
    return moneyCmp(candle.low, limitPrice) <= 0 && moneyCmp(candle.close, limitPrice) <= 0
  }
  return moneyCmp(candle.high, limitPrice) >= 0 && moneyCmp(candle.close, limitPrice) >= 0
}

export function wouldTriggerStop(order: PaperOrder, candle: DecimalOHLCVCandle): boolean {
  const trigger = order.triggerPrice ?? order.limitPrice
  return moneyCmp(candle.low, trigger) <= 0
}

export function stopExecutionPrice(order: PaperOrder, candle: DecimalOHLCVCandle): string {
  const trigger = order.triggerPrice ?? order.limitPrice
  if (moneyCmp(candle.open, trigger) <= 0) {
    return candle.open
  }
  return trigger
}

/**
 * Sum of lot quantity that is both time-eligible on this candle and not already
 * consumed by prior exits (FIFO against `consumedQty`, typically leg filledQty).
 */
export function eligibleActivationQty(
  lots: PaperBracketActivationLot[],
  candleOpenTime: number,
  consumedQty = '0',
): string {
  let remainingConsume = consumedQty
  let eligibleSum = '0'
  for (const lot of lots) {
    let lotRemaining = lot.qty
    if (moneyCmp(remainingConsume, '0') > 0) {
      const consume = moneyMinNonNegative(remainingConsume, lotRemaining)
      lotRemaining = moneySub(lotRemaining, consume)
      remainingConsume = moneySub(remainingConsume, consume)
    }
    if (moneyCmp(lotRemaining, '0') > 0 && candleOpenTime > lot.eligibleAfterOpenTime) {
      eligibleSum = moneyAdd(eligibleSum, lotRemaining)
    }
  }
  return eligibleSum
}

export function isOrderEligibleForCandle(order: PaperOrder, candle: DecimalOHLCVCandle): boolean {
  const createdAtMs = Date.parse(order.createdAt)
  if (!Number.isFinite(createdAtMs)) return false
  if (order.exitEligibleAfterOpenTime !== undefined) {
    return candle.openTime > order.exitEligibleAfterOpenTime
  }
  return candle.openTime >= firstEligibleCandleOpenAfter(createdAtMs)
}

export function fillIdFor(orderId: string, candleOpenTime: number): string {
  return `${orderId}_${candleOpenTime}`
}

export function sortOrdersForCandle(orders: PaperOrder[]): PaperOrder[] {
  return [...orders].sort((a, b) => {
    const byCreated = a.createdAt.localeCompare(b.createdAt)
    if (byCreated !== 0) return byCreated
    return a.id.localeCompare(b.id)
  })
}

export type ProcessCandlesResult = {
  fills: PaperFill[]
  state: PortfolioState
  processedCandleOpenTimes: number[]
  changedBrackets: PaperBracket[]
}

function ordersListFromState(state: PortfolioState): PaperOrder[] {
  return [...state.orders.values()]
}

function syncOrdersToState(state: PortfolioState, orders: PaperOrder[]): void {
  for (const order of orders) {
    state.orders.set(order.id, order)
  }
}

function markBracketChanged(changed: Map<string, PaperBracket>, bracket: PaperBracket): void {
  changed.set(bracket.id, bracket)
}

/**
 * Chronologically process candles for one symbol. Deterministic order sort.
 * Revalidates cash/qty before each fill. Skips duplicate fill ids.
 */
export function processCandlesForSymbol(input: {
  symbol: string
  candles: DecimalOHLCVCandle[]
  state: PortfolioState
  existingFillIds: Set<string>
  refreshId: string
  nowIso: string
  createCycleId: () => string
}): ProcessCandlesResult {
  const { symbol, state, existingFillIds, refreshId, nowIso, createCycleId } = input
  const fills: PaperFill[] = []
  const processedCandleOpenTimes: number[] = []
  const changedBrackets = new Map<string, PaperBracket>()

  for (const candle of input.candles) {
    processedCandleOpenTimes.push(candle.openTime)

    const entryFills = processLimitEntryFills({
      symbol,
      candle,
      state,
      existingFillIds,
      refreshId,
      nowIso,
      createCycleId,
      fills,
    })

    if (state.brackets) {
      for (const fill of entryFills) {
        const order = state.orders.get(fill.orderId)
        if (!order?.bracketId || order.role !== 'ENTRY') continue
        const bracket = state.brackets.get(order.bracketId)
        if (!bracket || bracket.status !== 'OPEN') continue
        const step = activateBracketOnEntryFill(
          bracket,
          ordersListFromState(state),
          fill.quantity,
          {
            activationCandleOpenTime: candle.openTime,
            updatedAt: nowIso,
            fillId: fill.id,
          },
        )
        state.brackets.set(bracket.id, step.bracket)
        syncOrdersToState(state, step.orders)
        markBracketChanged(changedBrackets, step.bracket)
      }

      processBracketExitsForCandle({
        symbol,
        candle,
        state,
        existingFillIds,
        refreshId,
        nowIso,
        createCycleId,
        fills,
        changedBrackets,
      })
    }
  }

  if (state.brackets) {
    for (const bracket of changedBrackets.values()) {
      const step = reconcileBracketProtection(bracket, ordersListFromState(state), {
        updatedAt: nowIso,
      })
      state.brackets.set(bracket.id, step.bracket)
      syncOrdersToState(state, step.orders)
      markBracketChanged(changedBrackets, step.bracket)
    }
  }

  return {
    fills,
    state,
    processedCandleOpenTimes,
    changedBrackets: [...changedBrackets.values()],
  }
}

function processLimitEntryFills(input: {
  symbol: string
  candle: DecimalOHLCVCandle
  state: PortfolioState
  existingFillIds: Set<string>
  refreshId: string
  nowIso: string
  createCycleId: () => string
  fills: PaperFill[]
}): PaperFill[] {
  const { symbol, candle, state, existingFillIds, refreshId, nowIso, createCycleId, fills } = input
  const newEntryFills: PaperFill[] = []

  const openOrders = [...state.orders.values()].filter(
    (order) =>
      order.status === 'OPEN' &&
      order.symbol === symbol &&
      order.type === 'LIMIT' &&
      (order.role === 'ENTRY' || order.role === undefined),
  )
  const candidates = sortOrdersForCandle(openOrders).filter(
    (order) =>
      isOrderEligibleForCandle(order, candle) &&
      wouldFillLimitOrder(order.side, order.limitPrice, candle),
  )

  for (const order of candidates) {
    const id = fillIdFor(order.id, candle.openTime)
    if (existingFillIds.has(id)) continue

    if (order.side === 'BUY') {
      if (!canAffordBuy(state.account, order)) continue
    } else {
      const available = availableQtyForSell(
        state.positions.get(symbol) ?? null,
        [...state.orders.values()].filter((o) => o.status === 'OPEN'),
        symbol,
        order.id,
      )
      if (moneyCmp(available, order.quantity) < 0) continue
    }

    const notional = moneyMul(order.limitPrice, order.quantity)
    const fee = moneyMul(notional, state.account.feeRate)
    const fill: PaperFill = {
      id,
      orderId: order.id,
      symbol: order.symbol,
      side: order.side,
      price: order.limitPrice,
      quantity: order.quantity,
      notional,
      fee,
      candleTimestamp: new Date(candle.openTime).toISOString(),
      executedAt: nowIso,
      executionModel: PAPER_EXECUTION_MODEL,
      refreshId,
      ...(order.exchangeId ? { exchangeId: order.exchangeId } : {}),
    }

    applyFill({ state, fill, nowIso, createCycleId })
    existingFillIds.add(id)
    fills.push(fill)
    if (order.role === 'ENTRY' && order.bracketId) {
      newEntryFills.push(fill)
    }
  }

  return newEntryFills
}

function processBracketExitsForCandle(input: {
  symbol: string
  candle: DecimalOHLCVCandle
  state: PortfolioState
  existingFillIds: Set<string>
  refreshId: string
  nowIso: string
  createCycleId: () => string
  fills: PaperFill[]
  changedBrackets: Map<string, PaperBracket>
}): void {
  const brackets = input.state.brackets
  if (!brackets) return

  for (const bracket of brackets.values()) {
    if (bracket.symbol !== input.symbol || bracket.status !== 'OPEN') continue

    const stopFilled = tryFillBracketStop({ ...input, bracket })
    if (stopFilled) continue

    tryFillBracketTakeProfits({ ...input, bracket })
  }
}

function tryFillBracketStop(input: {
  bracket: PaperBracket
  candle: DecimalOHLCVCandle
  state: PortfolioState
  existingFillIds: Set<string>
  refreshId: string
  nowIso: string
  createCycleId: () => string
  fills: PaperFill[]
  changedBrackets: Map<string, PaperBracket>
}): boolean {
  const stopOrderId = input.bracket.stop.workingOrderId
  if (!stopOrderId) return false
  const stopOrder = input.state.orders.get(stopOrderId)
  if (
    !stopOrder ||
    stopOrder.status !== 'OPEN' ||
    stopOrder.type !== 'STOP_MARKET' ||
    stopOrder.role !== 'STOP'
  ) {
    return false
  }

  if (!wouldTriggerStop(stopOrder, input.candle)) return false

  const eligibleQty = eligibleActivationQty(
    input.bracket.stop.activationLots ?? [],
    input.candle.openTime,
    input.bracket.exitedBase,
  )
  if (!moneyIsPositive(eligibleQty)) return false

  const protectedBase = moneySub(input.bracket.filledBase, input.bracket.exitedBase)
  const requestedQty = moneyMinNonNegative(
    stopOrder.quantity,
    moneyMinNonNegative(eligibleQty, protectedBase),
  )
  if (!moneyIsPositive(requestedQty)) return false

  const available = availableQtyForSell(
    input.state.positions.get(input.bracket.symbol) ?? null,
    [...input.state.orders.values()].filter((o) => o.status === 'OPEN'),
    input.bracket.symbol,
    stopOrderId,
  )
  if (moneyCmp(available, '0') <= 0) return false

  const fillQty = moneyMinNonNegative(requestedQty, available)
  const fillId = fillIdFor(stopOrderId, input.candle.openTime)
  if (input.existingFillIds.has(fillId)) return false

  let bracket = input.bracket
  let orders = ordersListFromState(input.state)
  const oco = applyOcoAfterExitFill(bracket, orders, 'STOP', fillQty, {
    fillId,
    updatedAt: input.nowIso,
  })
  if (!moneyIsPositive(oco.appliedFillQty)) return false

  const execPrice = stopExecutionPrice(stopOrder, input.candle)
  const notional = moneyMul(execPrice, oco.appliedFillQty)
  const fee = moneyMul(notional, input.state.account.feeRate)
  const fill: PaperFill = {
    id: fillId,
    orderId: stopOrderId,
    symbol: stopOrder.symbol,
    side: 'SELL',
    price: execPrice,
    quantity: oco.appliedFillQty,
    notional,
    fee,
    candleTimestamp: new Date(input.candle.openTime).toISOString(),
    executedAt: input.nowIso,
    executionModel: PAPER_EXECUTION_MODEL,
    refreshId: input.refreshId,
    ...(stopOrder.exchangeId ? { exchangeId: stopOrder.exchangeId } : {}),
  }

  applyFill({ state: input.state, fill, nowIso: input.nowIso, createCycleId: input.createCycleId })
  input.existingFillIds.add(fillId)
  input.fills.push(fill)

  bracket = oco.bracket
  orders = oco.orders
  input.state.brackets!.set(bracket.id, bracket)
  syncOrdersToState(input.state, orders)
  markBracketChanged(input.changedBrackets, bracket)
  return true
}

function tryFillBracketTakeProfits(input: {
  bracket: PaperBracket
  candle: DecimalOHLCVCandle
  state: PortfolioState
  existingFillIds: Set<string>
  refreshId: string
  nowIso: string
  createCycleId: () => string
  fills: PaperFill[]
  changedBrackets: Map<string, PaperBracket>
}): void {
  let bracket = input.bracket
  let orders = ordersListFromState(input.state)

  const openTpOrders = bracket.takeProfits
    .map((leg) => {
      const order = leg.workingOrderId ? input.state.orders.get(leg.workingOrderId) : undefined
      return order && order.status === 'OPEN' && order.role === 'TAKE_PROFIT' ? order : null
    })
    .filter((order): order is PaperOrder => Boolean(order))

  for (const tp of sortOrdersForCandle(openTpOrders)) {
    const tpLeg = bracket.takeProfits.find((leg) => leg.workingOrderId === tp.id)
    if (!tpLeg) continue

    const eligibleQty = eligibleActivationQty(
      tpLeg.activationLots ?? [],
      input.candle.openTime,
      tpLeg.filledQty,
    )
    if (!moneyIsPositive(eligibleQty)) continue
    if (!wouldFillLimitOrder('SELL', tp.limitPrice, input.candle)) continue

    const legWorking = moneySub(tpLeg.activatedQty, tpLeg.filledQty)
    if (moneyCmp(legWorking, '0') <= 0) continue

    const requestedQty = moneyMinNonNegative(
      tp.quantity,
      moneyMinNonNegative(eligibleQty, legWorking),
    )
    if (!moneyIsPositive(requestedQty)) continue

    const available = availableQtyForSell(
      input.state.positions.get(bracket.symbol) ?? null,
      [...input.state.orders.values()].filter((o) => o.status === 'OPEN'),
      bracket.symbol,
      tp.id,
    )
    if (moneyCmp(available, '0') <= 0) continue

    const fillQty = moneyMinNonNegative(requestedQty, available)
    const fillId = fillIdFor(tp.id, input.candle.openTime)
    if (input.existingFillIds.has(fillId)) continue

    const oco = applyOcoAfterExitFill(bracket, orders, 'TAKE_PROFIT', fillQty, {
      takeProfitId: tpLeg.id,
      fillId,
      updatedAt: input.nowIso,
    })
    if (!moneyIsPositive(oco.appliedFillQty)) continue

    const notional = moneyMul(tp.limitPrice, oco.appliedFillQty)
    const fee = moneyMul(notional, input.state.account.feeRate)
    const fill: PaperFill = {
      id: fillId,
      orderId: tp.id,
      symbol: tp.symbol,
      side: 'SELL',
      price: tp.limitPrice,
      quantity: oco.appliedFillQty,
      notional,
      fee,
      candleTimestamp: new Date(input.candle.openTime).toISOString(),
      executedAt: input.nowIso,
      executionModel: PAPER_EXECUTION_MODEL,
      refreshId: input.refreshId,
      ...(tp.exchangeId ? { exchangeId: tp.exchangeId } : {}),
    }

    applyFill({
      state: input.state,
      fill,
      nowIso: input.nowIso,
      createCycleId: input.createCycleId,
    })
    input.existingFillIds.add(fillId)
    input.fills.push(fill)

    bracket = oco.bracket
    orders = oco.orders
    input.state.brackets!.set(bracket.id, bracket)
    syncOrdersToState(input.state, orders)
    markBracketChanged(input.changedBrackets, bracket)
  }
}
