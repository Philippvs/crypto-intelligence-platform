import assert from 'node:assert/strict'
import test from 'node:test'

import {
  eligibleActivationQty,
  isOrderEligibleForCandle,
  processCandlesForSymbol,
  stopExecutionPrice,
  wouldFillLimitOrder,
  wouldTriggerStop,
} from './lib/domain/paperTrading/execution.js'
import { buildInitialAccount } from './lib/domain/paperTrading/schema.js'

const FIFTEEN_MS = 15 * 60 * 1000
const T0 = Date.parse('2026-11-26T10:00:00.000Z')
const T1 = T0 + FIFTEEN_MS

function candle(partial) {
  return {
    open: '2',
    high: '2',
    low: '2',
    close: '2',
    volume: '1',
    ...partial,
  }
}

function baseState(orders, accountOverrides = {}) {
  const account = { ...buildInitialAccount('2026-11-26T10:00:00.000Z'), ...accountOverrides }
  return {
    account,
    positions: new Map(),
    orders: new Map(orders.map((order) => [order.id, order])),
    cycles: new Map(),
  }
}

test('Scenario A: BUY fills when low and close confirm at or below limit', () => {
  const order = {
    id: 'o1',
    symbol: 'XRP/USDT',
    side: 'BUY',
    type: 'LIMIT',
    limitPrice: '2.00',
    quantity: '100',
    status: 'OPEN',
    reservedCash: '200.2',
    createdAt: '2026-11-26T09:00:00.000Z',
  }
  const account = buildInitialAccount('2026-11-26T09:00:00.000Z')
  account.availableCash = '9799.8'
  account.reservedCash = '200.2'

  const state = baseState([order], account)
  const c = candle({
    openTime: Date.parse('2026-11-26T10:00:00.000Z'),
    open: '2.05',
    high: '2.08',
    low: '1.95',
    close: '1.98',
  })

  assert.equal(wouldFillLimitOrder('BUY', '2.00', c), true)

  const result = processCandlesForSymbol({
    symbol: 'XRP/USDT',
    candles: [c],
    state,
    existingFillIds: new Set(),
    refreshId: 'r1',
    nowIso: '2026-11-26T10:20:00.000Z',
    createCycleId: () => 'cycle-1',
  })

  assert.equal(result.fills.length, 1)
  assert.equal(result.fills[0].price, '2.00')
  assert.equal(result.fills[0].fee, '0.2')
  assert.equal(result.state.orders.get('o1').status, 'FILLED')
  assert.equal(result.state.positions.get('XRP/USDT').quantity, '100')
  assert.equal(result.state.account.reservedCash, '0')
})

test('Scenario B: touch without close confirmation leaves order OPEN', () => {
  const c = candle({
    openTime: Date.parse('2026-11-26T10:00:00.000Z'),
    low: '1.95',
    close: '2.03',
    high: '2.10',
    open: '2.05',
  })
  assert.equal(wouldFillLimitOrder('BUY', '2.00', c), false)
})

test('Scenario D: SELL fills when high and close confirm at or above limit', () => {
  const order = {
    id: 'o2',
    symbol: 'XRP/USDT',
    side: 'SELL',
    type: 'LIMIT',
    limitPrice: '2.50',
    quantity: '100',
    status: 'OPEN',
    reservedQuantity: '100',
    createdAt: '2026-11-26T09:00:00.000Z',
  }
  const state = baseState([order])
  state.positions.set('XRP/USDT', {
    symbol: 'XRP/USDT',
    quantity: '100',
    reservedQuantity: '100',
    averageEntryPrice: '2.00',
    currentPrice: '2.00',
    marketValue: '200',
    realizedPnl: '0',
    unrealizedPnl: '0',
    priceUpdatedAt: null,
    valuationStale: false,
    updatedAt: '2026-11-26T09:00:00.000Z',
  })

  const c = candle({
    openTime: Date.parse('2026-11-26T10:00:00.000Z'),
    high: '2.60',
    close: '2.55',
    low: '2.40',
    open: '2.45',
  })

  const result = processCandlesForSymbol({
    symbol: 'XRP/USDT',
    candles: [c],
    state,
    existingFillIds: new Set(),
    refreshId: 'r1',
    nowIso: '2026-11-26T10:20:00.000Z',
    createCycleId: () => 'cycle-1',
  })

  assert.equal(result.fills.length, 1)
  assert.equal(result.fills[0].price, '2.50')
  assert.equal(result.state.positions.get('XRP/USDT').quantity, '0')
  assert.ok(Number(result.state.account.availableCash) > 10000)
})

test('order created mid-candle is not eligible for that candle', () => {
  const candleOpen = Date.parse('2026-11-26T10:00:00.000Z')
  const order = {
    id: 'o3',
    symbol: 'XRP/USDT',
    side: 'BUY',
    type: 'LIMIT',
    limitPrice: '2.00',
    quantity: '10',
    status: 'OPEN',
    reservedCash: '20.02',
    createdAt: '2026-11-26T10:07:00.000Z',
  }
  const c = candle({
    openTime: candleOpen,
    low: '1.90',
    close: '1.90',
    high: '2.10',
    open: '2.00',
  })
  assert.equal(isOrderEligibleForCandle(order, c), false)

  const next = candle({
    openTime: candleOpen + 15 * 60 * 1000,
    low: '1.90',
    close: '1.90',
    high: '2.10',
    open: '2.00',
  })
  assert.equal(isOrderEligibleForCandle(order, next), true)
})

test('duplicate fill ids are skipped', () => {
  const order = {
    id: 'o1',
    symbol: 'XRP/USDT',
    side: 'BUY',
    type: 'LIMIT',
    limitPrice: '2.00',
    quantity: '100',
    status: 'OPEN',
    reservedCash: '200.2',
    createdAt: '2026-11-26T09:00:00.000Z',
  }
  const account = buildInitialAccount('2026-11-26T09:00:00.000Z')
  account.availableCash = '9799.8'
  account.reservedCash = '200.2'
  const state = baseState([order], account)
  const c = candle({
    openTime: Date.parse('2026-11-26T10:00:00.000Z'),
    low: '1.95',
    close: '1.98',
    high: '2.08',
    open: '2.05',
  })
  const existingFillIds = new Set([`o1_${c.openTime}`])
  const result = processCandlesForSymbol({
    symbol: 'XRP/USDT',
    candles: [c],
    state,
    existingFillIds,
    refreshId: 'r2',
    nowIso: '2026-11-26T10:20:00.000Z',
    createCycleId: () => 'cycle-1',
  })
  assert.equal(result.fills.length, 0)
  assert.equal(result.state.orders.get('o1').status, 'OPEN')
})

function bracketHarness() {
  const bracketId = 'bracket-a1'
  const entryId = 'entry-1'
  const stopId = 'stop-1'
  const tpId = 'tp-order-1'
  const createdAt = '2026-11-26T09:00:00.000Z'
  const account = buildInitialAccount(createdAt)
  account.availableCash = '6000'
  account.reservedCash = '210.21'

  const bracket = {
    id: bracketId,
    exchangeId: 'ex-1',
    setupId: 's-1',
    setupRevision: 1,
    asset: 'BTC',
    symbol: 'BTC/USDT',
    status: 'OPEN',
    quoteCurrency: 'USDT',
    quoteAmount: '600',
    ladderCount: 1,
    entryLow: '100',
    entryHigh: '105',
    plannedTotalBase: '2',
    filledBase: '0',
    exitedBase: '0',
    processedFilledBase: '0',
    processedEntryFillIds: [],
    processedExitFillIds: [],
    protectedBase: '0',
    unprotectedBase: '0',
    protectionStatus: 'NOT_FILLED',
    protectionFailureReason: null,
    protectionFailureHistory: [],
    entryOrderIds: [entryId],
    stop: {
      triggerPx: '90',
      rule: 'from_setup',
      plannedQty: '2',
      activatedQty: '0',
      filledQty: '0',
      workingOrderId: stopId,
      activationLots: [],
    },
    takeProfits: [
      {
        id: 'tp-1',
        px: '130',
        plannedQty: '2',
        activatedQty: '0',
        filledQty: '0',
        workingOrderId: tpId,
        activationLots: [],
      },
    ],
    createdAt,
    updatedAt: createdAt,
  }

  const orders = [
    {
      id: entryId,
      symbol: 'BTC/USDT',
      side: 'BUY',
      type: 'LIMIT',
      limitPrice: '105',
      quantity: '2',
      status: 'OPEN',
      role: 'ENTRY',
      bracketId,
      reservedCash: '210.21',
      createdAt,
    },
    {
      id: stopId,
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'STOP_MARKET',
      limitPrice: '90',
      quantity: '2',
      status: 'CONDITIONAL',
      triggerPrice: '90',
      role: 'STOP',
      bracketId,
      ocoGroupId: bracketId,
      createdAt,
    },
    {
      id: tpId,
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'LIMIT',
      limitPrice: '130',
      quantity: '2',
      status: 'CONDITIONAL',
      role: 'TAKE_PROFIT',
      bracketId,
      ocoGroupId: bracketId,
      createdAt,
    },
  ]

  const state = {
    account,
    positions: new Map(),
    orders: new Map(orders.map((order) => [order.id, order])),
    cycles: new Map(),
    brackets: new Map([[bracketId, { ...bracket }]]),
  }

  return { state, bracketId, entryId, stopId, tpId }
}

test('A1 — entry fills on T; stop would trigger on T; no exit on T', () => {
  const { state, stopId } = bracketHarness()
  const entryCandle = candle({
    openTime: T0,
    open: '105',
    high: '105',
    low: '85',
    close: '100',
  })

  const result = processCandlesForSymbol({
    symbol: 'BTC/USDT',
    candles: [entryCandle],
    state,
    existingFillIds: new Set(),
    refreshId: 'r-a1',
    nowIso: '2026-11-26T10:10:00.000Z',
    createCycleId: () => 'cycle-1',
  })

  const entryFills = result.fills.filter((fill) => fill.side === 'BUY')
  const exitFills = result.fills.filter((fill) => fill.side === 'SELL')
  assert.equal(entryFills.length, 1)
  assert.equal(exitFills.length, 0)
  assert.equal(result.state.orders.get(stopId).status, 'OPEN')
})

test('A2 — stop fills on T+1 after entry on T', () => {
  const { state, stopId } = bracketHarness()
  const candles = [
    candle({ openTime: T0, open: '105', high: '105', low: '104', close: '104' }),
    candle({ openTime: T1, open: '103', high: '103', low: '88', close: '89' }),
  ]

  const result = processCandlesForSymbol({
    symbol: 'BTC/USDT',
    candles,
    state,
    existingFillIds: new Set(),
    refreshId: 'r-a2',
    nowIso: '2026-11-26T10:25:00.000Z',
    createCycleId: () => 'cycle-1',
  })

  const stopFills = result.fills.filter((fill) => fill.orderId === stopId)
  assert.equal(stopFills.length, 1)
  assert.equal(stopFills[0].quantity, '2')
})

test('A3 — gap open through stop fills at open', () => {
  const stopOrder = {
    id: 's-gap',
    symbol: 'BTC/USDT',
    side: 'SELL',
    type: 'STOP_MARKET',
    limitPrice: '100',
    triggerPrice: '100',
    quantity: '1',
    status: 'OPEN',
    createdAt: '2026-11-26T09:00:00.000Z',
  }
  const c = candle({ openTime: T1, open: '90', high: '95', low: '88', close: '92' })
  assert.equal(wouldTriggerStop(stopOrder, c), true)
  assert.equal(stopExecutionPrice(stopOrder, c), '90')
})

test('A4 — stop fill price is trigger when open is above trigger', () => {
  const stopOrder = {
    id: 's-gap2',
    symbol: 'BTC/USDT',
    side: 'SELL',
    type: 'STOP_MARKET',
    limitPrice: '100',
    triggerPrice: '100',
    quantity: '1',
    status: 'OPEN',
    createdAt: '2026-11-26T09:00:00.000Z',
  }
  const c = candle({ openTime: T1, open: '110', high: '112', low: '95', close: '98' })
  assert.equal(wouldTriggerStop(stopOrder, c), true)
  assert.equal(stopExecutionPrice(stopOrder, c), '100')
})

test('A5 — stop wins over TP when both qualify on eligible candle', () => {
  const { state, stopId, tpId } = bracketHarness()
  state.brackets.get('bracket-a1').takeProfits[0].px = '110'
  state.orders.get(tpId).limitPrice = '110'

  const candles = [
    candle({ openTime: T0, open: '105', high: '105', low: '104', close: '104' }),
    candle({ openTime: T1, open: '100', high: '115', low: '85', close: '108' }),
  ]

  const result = processCandlesForSymbol({
    symbol: 'BTC/USDT',
    candles,
    state,
    existingFillIds: new Set(),
    refreshId: 'r-a5',
    nowIso: '2026-11-26T10:30:00.000Z',
    createCycleId: () => 'cycle-1',
  })

  const stopFills = result.fills.filter((fill) => fill.orderId === stopId)
  const tpFills = result.fills.filter((fill) => fill.orderId === tpId)
  assert.equal(stopFills.length, 1)
  assert.equal(tpFills.length, 0)
  assert.equal(result.state.brackets.get('bracket-a1').exitedBase, '2')
})

test('A6 — take-profit fills at limit, never below limit price', () => {
  const { state, stopId, tpId } = bracketHarness()
  const candles = [
    candle({ openTime: T0, open: '105', high: '105', low: '104', close: '104' }),
    candle({ openTime: T1, open: '105', high: '135', low: '105', close: '132' }),
  ]

  const result = processCandlesForSymbol({
    symbol: 'BTC/USDT',
    candles,
    state,
    existingFillIds: new Set(),
    refreshId: 'r-a6',
    nowIso: '2026-11-26T10:35:00.000Z',
    createCycleId: () => 'cycle-1',
  })

  const tpFill = result.fills.find((fill) => fill.orderId === tpId)
  assert.ok(tpFill)
  assert.equal(tpFill.price, '130')
  assert.equal(result.fills.filter((fill) => fill.orderId === stopId).length, 0)
})

test('A7 — partial entry, TP, more entry keeps exitedBase <= filledBase and shrinks stop', () => {
  const { state, bracketId, entryId, stopId, tpId } = bracketHarness()
  const entry2Id = 'entry-2'
  state.orders.get(entryId).quantity = '1'
  state.orders.get(entryId).reservedCash = '105.105'
  state.orders.set(entry2Id, {
    ...state.orders.get(entryId),
    id: entry2Id,
    quantity: '1',
    reservedCash: '105.105',
  })
  state.brackets.get(bracketId).entryOrderIds = [entryId, entry2Id]

  const candles = [
    candle({ openTime: T0, open: '105', high: '105', low: '104', close: '104' }),
    candle({ openTime: T1, open: '105', high: '135', low: '105', close: '132' }),
    candle({ openTime: T1 + FIFTEEN_MS, open: '105', high: '105', low: '104', close: '104' }),
  ]

  const result = processCandlesForSymbol({
    symbol: 'BTC/USDT',
    candles,
    state,
    existingFillIds: new Set(),
    refreshId: 'r-a7',
    nowIso: '2026-11-26T10:40:00.000Z',
    createCycleId: () => 'cycle-1',
  })

  const bracket = result.state.brackets.get(bracketId)
  assert.ok(Number(bracket.exitedBase) <= Number(bracket.filledBase))
  assert.ok(result.fills.some((fill) => fill.orderId === tpId))
  assert.ok(Number(result.state.orders.get(stopId).quantity) < 2)
  assert.equal(bracket.filledBase, '2')
})

test('A8 — exit clamped to protectedBase; position never negative', () => {
  const { state, bracketId, entryId, stopId } = bracketHarness()
  const bracket = state.brackets.get(bracketId)
  bracket.filledBase = '2'
  bracket.exitedBase = '0'
  bracket.stop.activatedQty = '2'
  bracket.stop.activationLots = [{ qty: '2', eligibleAfterOpenTime: T0 }]
  state.orders.set(entryId, { ...state.orders.get(entryId), status: 'FILLED' })
  state.orders.set(stopId, {
    ...state.orders.get(stopId),
    status: 'OPEN',
    quantity: '5',
    reservedQuantity: '5',
  })
  state.positions.set('BTC/USDT', {
    symbol: 'BTC/USDT',
    quantity: '2',
    reservedQuantity: '5',
    averageEntryPrice: '105',
    currentPrice: '105',
    marketValue: '210',
    realizedPnl: '0',
    unrealizedPnl: '0',
    priceUpdatedAt: null,
    valuationStale: false,
    updatedAt: '2026-11-26T09:30:00.000Z',
  })

  const result = processCandlesForSymbol({
    symbol: 'BTC/USDT',
    candles: [candle({ openTime: T1, open: '103', high: '103', low: '88', close: '89' })],
    state,
    existingFillIds: new Set(),
    refreshId: 'r-a8',
    nowIso: '2026-11-26T10:45:00.000Z',
    createCycleId: () => 'cycle-1',
  })

  assert.equal(result.state.brackets.get(bracketId).exitedBase, '2')
  assert.ok(Number(result.state.positions.get('BTC/USDT')?.quantity ?? '0') >= 0)
})

test('CONDITIONAL stop never fills', () => {
  const { state, entryId, stopId } = bracketHarness()
  state.orders.set(entryId, { ...state.orders.get(entryId), limitPrice: '50' })
  const c = candle({ openTime: T1, open: '100', high: '100', low: '80', close: '85' })
  const result = processCandlesForSymbol({
    symbol: 'BTC/USDT',
    candles: [c],
    state,
    existingFillIds: new Set(),
    refreshId: 'r-cond',
    nowIso: '2026-11-26T10:50:00.000Z',
    createCycleId: () => 'cycle-1',
  })
  assert.equal(result.fills.length, 0)
  assert.equal(result.state.orders.get(stopId).status, 'CONDITIONAL')
})

test('eligibleActivationQty requires strictly later candle openTime', () => {
  const lots = [{ qty: '2', eligibleAfterOpenTime: T0 }]
  assert.equal(eligibleActivationQty(lots, T0), '0')
  assert.equal(eligibleActivationQty(lots, T1), '2')
})

test('eligibleActivationQty FIFO nets prior leg fills against lots', () => {
  const lots = [
    { qty: '1', eligibleAfterOpenTime: T0 },
    { qty: '1', eligibleAfterOpenTime: T1 },
  ]
  assert.equal(eligibleActivationQty(lots, T0 + FIFTEEN_MS * 2, '1'), '1')
  assert.equal(eligibleActivationQty(lots, T0 + FIFTEEN_MS * 2, '0'), '2')
})

test('regression — new entry on stop-through candle exits prior slice only, not new slice', () => {
  const { state, bracketId, entryId, stopId, tpId } = bracketHarness()
  const entry2Id = 'entry-2'
  state.orders.get(entryId).quantity = '1'
  state.orders.get(entryId).reservedCash = '105.105'
  state.orders.set(entry2Id, {
    ...state.orders.get(entryId),
    id: entry2Id,
    quantity: '1',
    limitPrice: '103',
    reservedCash: '103.103',
  })
  state.brackets.get(bracketId).entryOrderIds = [entryId, entry2Id]
  state.brackets.get(bracketId).takeProfits[0].px = '110'
  state.orders.get(tpId).limitPrice = '110'

  const candles = [
    candle({ openTime: T0, open: '105', high: '105', low: '104', close: '104' }),
    candle({ openTime: T1, open: '105', high: '135', low: '105', close: '132' }),
    candle({
      openTime: T1 + FIFTEEN_MS,
      open: '105',
      high: '115',
      low: '80',
      close: '100',
    }),
  ]

  const result = processCandlesForSymbol({
    symbol: 'BTC/USDT',
    candles,
    state,
    existingFillIds: new Set(),
    refreshId: 'r-fifo',
    nowIso: '2026-11-26T11:00:00.000Z',
    createCycleId: () => 'cycle-1',
  })

  const slice3Candle = T1 + FIFTEEN_MS
  const slice3Fills = result.fills.filter(
    (fill) => fill.candleTimestamp === new Date(slice3Candle).toISOString(),
  )
  assert.equal(slice3Fills.filter((fill) => fill.side === 'BUY').length, 1)
  assert.equal(slice3Fills.filter((fill) => fill.side === 'SELL').length, 0)
  assert.equal(result.state.brackets.get(bracketId).filledBase, '2')
  assert.equal(result.state.brackets.get(bracketId).exitedBase, '1')
})

test('regression — partial stop when available < working blocks TP same candle', () => {
  const { state, bracketId, entryId, stopId, tpId } = bracketHarness()
  state.brackets.get(bracketId).takeProfits[0].px = '110'
  state.orders.get(tpId).limitPrice = '110'
  state.orders.set('foreign-sell', {
    id: 'foreign-sell',
    symbol: 'BTC/USDT',
    side: 'SELL',
    type: 'LIMIT',
    limitPrice: '200',
    quantity: '1',
    status: 'OPEN',
    reservedQuantity: '1',
    createdAt: '2026-11-26T09:00:00.000Z',
  })

  const candles = [
    candle({ openTime: T0, open: '105', high: '105', low: '104', close: '104' }),
    candle({ openTime: T1, open: '100', high: '120', low: '80', close: '105' }),
  ]

  const result = processCandlesForSymbol({
    symbol: 'BTC/USDT',
    candles,
    state,
    existingFillIds: new Set(),
    refreshId: 'r-partial-stop',
    nowIso: '2026-11-26T11:05:00.000Z',
    createCycleId: () => 'cycle-1',
  })

  const stopFill = result.fills.find((fill) => fill.orderId === stopId)
  assert.ok(stopFill)
  assert.equal(stopFill.quantity, '1')
  assert.equal(result.fills.filter((fill) => fill.orderId === tpId).length, 0)
  assert.equal(result.state.positions.get('BTC/USDT').quantity, '1')
})
