import assert from 'node:assert/strict'
import test from 'node:test'

import {
  activateBracketOnEntryFill,
  afterCancelEntry,
  applyOcoAfterExitFill,
  parsePlacePaperBracketInput,
  reconcileBracketProtection,
  splitProportionalAcrossTakeProfits,
  symbolFromAssetQuote,
} from './lib/domain/paperTrading/brackets.js'
import { createPaperTradingService } from './lib/domain/paperTrading/service.js'
import { createMemoryPaperRepository, tradableMarket } from './domain.paperTrading.memoryRepo.js'

const validPlan = {
  ok: true,
  mode: 'preview',
  market: 'spot',
  instrumentHint: 'BTC-USDT',
  quoteCurrency: 'USDT',
  quoteAmount: 300,
  ladderCount: 1,
  entryLow: 100,
  entryHigh: 100,
  entries: [{ side: 'buy', ordType: 'limit', px: 100, sz: 3, quote: 300 }],
  totalBase: 3,
  stop: {
    side: 'sell',
    ordType: 'stop-market',
    triggerPx: 95,
    sz: 3,
    rule: 'from_setup',
  },
  takeProfits: [{ side: 'sell', ordType: 'limit', px: 120, sz: 3 }],
  warnings: [],
}

function baseInput(overrides = {}) {
  return {
    exchangeId: 'ex-paper-1',
    setupId: 'setup-1',
    setupRevision: 2,
    asset: 'btc',
    quoteCurrency: 'usdt',
    direction: 'long',
    plan: validPlan,
    ...overrides,
  }
}

test('symbolFromAssetQuote uppercases asset and quote', () => {
  assert.equal(symbolFromAssetQuote('btc', 'usdt'), 'BTC/USDT')
})

test('parsePlacePaperBracketInput accepts a long plan with entries', () => {
  const parsed = parsePlacePaperBracketInput(baseInput())
  assert.equal(parsed.exchangeId, 'ex-paper-1')
  assert.equal(parsed.setupId, 'setup-1')
  assert.equal(parsed.setupRevision, 2)
  assert.equal(parsed.asset, 'btc')
  assert.equal(parsed.quoteCurrency, 'USDT')
  assert.equal(parsed.plan.entries.length, 1)
  assert.equal(parsed.plan.quoteAmount, 300)
})

test('parsePlacePaperBracketInput rejects short direction', () => {
  assert.throws(
    () => parsePlacePaperBracketInput(baseInput({ direction: 'short' })),
    /short_not_supported/,
  )
})

test('parsePlacePaperBracketInput rejects empty entries', () => {
  assert.throws(
    () =>
      parsePlacePaperBracketInput(
        baseInput({
          plan: { ...validPlan, entries: [] },
        }),
      ),
    /entries/,
  )
})

async function seedOwnedPaperExchange(repository, userId = 'user-1', exchangeId = 'ex-paper-1') {
  await repository.saveExchange(userId, {
    id: exchangeId,
    venue: 'paper',
    mode: 'simulated',
    label: 'Test Paper',
  })
}

async function bracketReadyService() {
  const repository = createMemoryPaperRepository()
  await seedOwnedPaperExchange(repository)
  let seq = 0
  const service = createPaperTradingService({
    marketData: tradableMarket,
    repository,
    now: () => new Date('2026-11-26T12:00:00.000Z'),
    createId: () => `gen-${++seq}`,
  })
  return { repository, service }
}

const ladderPlan = {
  ok: true,
  mode: 'preview',
  market: 'spot',
  instrumentHint: 'BTC-USDT',
  quoteCurrency: 'USDT',
  quoteAmount: 600,
  ladderCount: 2,
  entryLow: 99,
  entryHigh: 101,
  entries: [
    { side: 'buy', ordType: 'limit', px: 99, sz: 2, quote: 198 },
    { side: 'buy', ordType: 'limit', px: 101, sz: 2, quote: 202 },
  ],
  totalBase: 4,
  stop: {
    side: 'sell',
    ordType: 'stop-market',
    triggerPx: 95,
    sz: 4,
    rule: 'from_setup',
  },
  takeProfits: [
    { side: 'sell', ordType: 'limit', px: 120, sz: 2 },
    { side: 'sell', ordType: 'limit', px: 130, sz: 2 },
  ],
  warnings: [],
}

test('placeBracket persists entry OPEN, stop and tp CONDITIONAL orders and bracket totals', async () => {
  const { repository, service } = await bracketReadyService()
  await service.ensureAccount('user-1')

  const bracket = await service.placeBracket(
    'user-1',
    baseInput({ asset: 'BTC', plan: ladderPlan }),
  )

  assert.equal(bracket.status, 'OPEN')
  assert.equal(bracket.symbol, 'BTC/USDT')
  assert.equal(bracket.plannedTotalBase, '4')
  assert.equal(bracket.quoteAmount, '600')
  assert.equal(bracket.entryOrderIds.length, 2)
  assert.equal(bracket.filledBase, '0')
  assert.equal(bracket.exitedBase, '0')
  assert.equal(bracket.stop.plannedQty, '4')
  assert.equal(bracket.stop.activatedQty, '0')
  assert.equal(bracket.takeProfits.length, 2)

  const orders = await repository.listOrders('user-1')
  const entryOrders = orders.filter((order) => order.role === 'ENTRY')
  const stopOrder = orders.find((order) => order.role === 'STOP')
  const tpOrders = orders.filter((order) => order.role === 'TAKE_PROFIT')

  assert.equal(entryOrders.length, 2)
  assert.equal(
    orders.every((order) => order.exchangeId === bracket.exchangeId),
    true,
  )
  assert.equal(
    entryOrders.every((order) => order.status === 'OPEN' && order.side === 'BUY'),
    true,
  )
  assert.equal(
    entryOrders.every((order) => order.reservedCash),
    true,
  )

  assert.ok(stopOrder)
  assert.equal(stopOrder.status, 'CONDITIONAL')
  assert.equal(stopOrder.type, 'STOP_MARKET')
  assert.equal(stopOrder.reservedQuantity, undefined)

  assert.equal(tpOrders.length, 2)
  assert.equal(
    tpOrders.every(
      (order) =>
        order.status === 'CONDITIONAL' &&
        order.type === 'LIMIT' &&
        order.reservedQuantity === undefined,
    ),
    true,
  )

  const stored = await repository.getBracket('user-1', bracket.id)
  assert.deepEqual(stored?.entryOrderIds, bracket.entryOrderIds)
})

test('placeBracket accepts a new coin and remembers its pair once', async () => {
  const { repository, service } = await bracketReadyService()
  await service.ensureAccount('user-1')

  await service.placeBracket('user-1', baseInput({ asset: 'DOGE' }))
  await service.placeBracket('user-1', baseInput({ asset: 'DOGE' }))

  const { allowedPairs } = await repository.getAccount('user-1')
  assert.equal(allowedPairs.filter((pair) => pair === 'DOGE/USDT').length, 1)
})

test('placeBracket rejects exchangeId that is not an owned paper exchange', async () => {
  const { service } = await bracketReadyService()
  await service.ensureAccount('user-1')

  await assert.rejects(
    () => service.placeBracket('user-1', baseInput({ exchangeId: 'foreign-exchange' })),
    /Paper exchange not found for this user/,
  )
})

const bracketFixture = {
  id: 'bracket-1',
  exchangeId: 'ex-1',
  setupId: 's-1',
  setupRevision: 1,
  asset: 'BTC',
  symbol: 'BTC/USDT',
  status: 'OPEN',
  quoteCurrency: 'USDT',
  quoteAmount: '600',
  ladderCount: 2,
  entryLow: '99',
  entryHigh: '101',
  plannedTotalBase: '4',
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
  entryOrderIds: ['entry-1', 'entry-2'],
  stop: {
    triggerPx: '95',
    rule: 'from_setup',
    plannedQty: '4',
    activatedQty: '0',
    filledQty: '0',
    workingOrderId: 'stop-1',
    activationLots: [],
  },
  takeProfits: [
    {
      id: 'tp-1',
      px: '120',
      plannedQty: '2',
      activatedQty: '0',
      filledQty: '0',
      workingOrderId: 'tp-order-1',
      activationLots: [],
    },
    {
      id: 'tp-2',
      px: '130',
      plannedQty: '2',
      activatedQty: '0',
      filledQty: '0',
      workingOrderId: 'tp-order-2',
      activationLots: [],
    },
  ],
  createdAt: '2026-11-26T12:00:00.000Z',
  updatedAt: '2026-11-26T12:00:00.000Z',
}

function ordersFixture() {
  const createdAt = '2026-11-26T12:00:00.000Z'
  return [
    {
      id: 'stop-1',
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'STOP_MARKET',
      limitPrice: '95',
      quantity: '4',
      status: 'CONDITIONAL',
      triggerPrice: '95',
      role: 'STOP',
      bracketId: 'bracket-1',
      ocoGroupId: 'bracket-1',
      createdAt,
    },
    {
      id: 'tp-order-1',
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'LIMIT',
      limitPrice: '120',
      quantity: '2',
      status: 'CONDITIONAL',
      role: 'TAKE_PROFIT',
      bracketId: 'bracket-1',
      ocoGroupId: 'bracket-1',
      createdAt,
    },
    {
      id: 'tp-order-2',
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'LIMIT',
      limitPrice: '130',
      quantity: '2',
      status: 'CONDITIONAL',
      role: 'TAKE_PROFIT',
      bracketId: 'bracket-1',
      ocoGroupId: 'bracket-1',
      createdAt,
    },
  ]
}

test('activateBracketOnEntryFill — partial entry activation (table)', () => {
  const activationCases = [
    { fillQty: '1', wantFilled: '1', wantStopActivated: '1', wantTpActivated: ['0.5', '0.5'] },
    { fillQty: '2', wantFilled: '2', wantStopActivated: '2', wantTpActivated: ['1', '1'] },
    { fillQty: '4', wantFilled: '4', wantStopActivated: '4', wantTpActivated: ['2', '2'] },
  ]

  for (const row of activationCases) {
    let bracket = { ...bracketFixture }
    let orders = ordersFixture()
    const step = activateBracketOnEntryFill(bracket, orders, row.fillQty, {
      activationCandleOpenTime: 1_700_000_000_000,
    })
    bracket = step.bracket
    orders = step.orders

    assert.equal(bracket.filledBase, row.wantFilled)
    assert.equal(bracket.stop.activatedQty, row.wantStopActivated)
    assert.deepEqual(
      bracket.takeProfits.map((tp) => tp.activatedQty),
      row.wantTpActivated,
    )

    const stopOrder = orders.find((order) => order.id === 'stop-1')
    assert.equal(stopOrder.status, 'OPEN')
    assert.equal(stopOrder.quantity, row.wantFilled)
    assert.equal(stopOrder.reservedQuantity, row.wantFilled)
    assert.equal(bracket.stop.activationLots.length, 1)
    assert.equal(bracket.stop.activationLots[0].eligibleAfterOpenTime, 1_700_000_000_000)

    const tpOrders = orders.filter((order) => order.role === 'TAKE_PROFIT')
    assert.equal(
      tpOrders.every((order) => order.status === 'OPEN' && order.reservedQuantity === '0'),
      true,
    )
  }
})

test('applyOcoAfterExitFill — TP shrinks stop; stop cancels TPs (table)', () => {
  let bracket = { ...bracketFixture }
  let orders = ordersFixture()
  ;({ bracket, orders } = activateBracketOnEntryFill(bracket, orders, '4'))

  const afterTp = applyOcoAfterExitFill(bracket, orders, 'TAKE_PROFIT', '1', 'tp-1')
  bracket = afterTp.bracket
  orders = afterTp.orders

  assert.equal(afterTp.appliedFillQty, '1')
  assert.equal(bracket.exitedBase, '1')
  assert.equal(bracket.filledBase, '4')
  assert.ok(moneyCmpLe(bracket.exitedBase, bracket.filledBase))

  const stopAfterTp = orders.find((order) => order.id === 'stop-1')
  assert.equal(stopAfterTp.quantity, '3')
  assert.equal(stopAfterTp.reservedQuantity, '3')

  const afterStop = applyOcoAfterExitFill(bracket, orders, 'STOP', '3')
  bracket = afterStop.bracket
  orders = afterStop.orders
  assert.equal(bracket.exitedBase, '4')
  assert.equal(bracket.stop.filledQty, '3')
  assert.equal(orders.find((order) => order.id === 'tp-order-2').status, 'CANCELLED')
  assert.equal(orders.find((order) => order.id === 'stop-1').status, 'FILLED')
})

test('partial stop trims TPs to pool instead of cancelling all', () => {
  let bracket = { ...bracketFixture }
  let orders = ordersFixture()
  ;({ bracket, orders } = activateBracketOnEntryFill(bracket, orders, '4'))
  ;({ bracket, orders } = applyOcoAfterExitFill(bracket, orders, 'STOP', '1'))

  assert.equal(bracket.exitedBase, '1')
  const pool = Number(bracket.filledBase) - Number(bracket.exitedBase)
  assert.equal(pool, 3)

  const openTps = orders.filter((order) => order.role === 'TAKE_PROFIT' && order.status === 'OPEN')
  const tpOrderSum = openTps.reduce((sum, order) => sum + Number(order.quantity), 0)
  assert.ok(tpOrderSum > 0)
  assert.ok(tpOrderSum <= pool)
  assert.equal(orders.find((order) => order.id === 'stop-1').quantity, '3')
})

test('partial stop then later entry keeps tpSum within protectedBase', () => {
  let bracket = { ...bracketFixture }
  let orders = ordersFixture()
  ;({ bracket, orders } = activateBracketOnEntryFill(bracket, orders, '2'))
  ;({ bracket, orders } = applyOcoAfterExitFill(bracket, orders, 'STOP', '1'))

  assert.equal(bracket.filledBase, '2')
  assert.equal(bracket.exitedBase, '1')
  assert.equal(orders.find((order) => order.id === 'tp-order-1').status, 'OPEN')
  assert.equal(orders.find((order) => order.id === 'stop-1').quantity, '1')

  ;({ bracket, orders } = activateBracketOnEntryFill(bracket, orders, '2'))
  const pool = Number(bracket.filledBase) - Number(bracket.exitedBase)
  const tpSum = bracket.takeProfits.reduce((sum, tp) => sum + Number(workingTpQty(tp)), 0)
  assert.equal(pool, 3)
  assert.ok(tpSum <= pool)
})

test('FILLED take-profit stays FILLED when stop reconciles siblings', () => {
  let bracket = { ...bracketFixture }
  let orders = ordersFixture()
  ;({ bracket, orders } = activateBracketOnEntryFill(bracket, orders, '4'))
  ;({ bracket, orders } = applyOcoAfterExitFill(bracket, orders, 'TAKE_PROFIT', '2', 'tp-1'))

  const tp1Before = orders.find((order) => order.id === 'tp-order-1')
  assert.equal(tp1Before.status, 'FILLED')
  const filledAt = tp1Before.filledAt

  ;({ orders } = applyOcoAfterExitFill(bracket, orders, 'STOP', '2'))
  const tp1After = orders.find((order) => order.id === 'tp-order-1')
  assert.equal(tp1After.status, 'FILLED')
  assert.equal(tp1After.filledAt, filledAt)
  assert.notEqual(tp1After.quantity, '0')
})

test('stop then later entry does not reopen superseded TP slices', () => {
  let bracket = { ...bracketFixture }
  let orders = ordersFixture()
  ;({ bracket, orders } = activateBracketOnEntryFill(bracket, orders, '2'))
  ;({ bracket, orders } = applyOcoAfterExitFill(bracket, orders, 'STOP', '2'))

  assert.equal(bracket.takeProfits[0].filledQty, '1')
  assert.equal(bracket.takeProfits[1].filledQty, '1')
  assert.equal(orders.find((order) => order.id === 'tp-order-1').status, 'CANCELLED')

  ;({ bracket, orders } = activateBracketOnEntryFill(bracket, orders, '2', {
    activationCandleOpenTime: 1_700_000_100_000,
  }))

  assert.equal(bracket.filledBase, '4')
  assert.equal(bracket.stop.activatedQty, '4')
  const tpSum = bracket.takeProfits.reduce((sum, tp) => sum + Number(workingTpQty(tp)), 0)
  assert.equal(tpSum, 2)
  assert.equal(orders.find((order) => order.id === 'tp-order-1').quantity, '1')
  assert.equal(orders.find((order) => order.id === 'tp-order-2').quantity, '1')
  assert.equal(bracket.stop.activationLots.length, 2)
})

test('TP oversize clamp and sibling trim under protectedBase', () => {
  let bracket = { ...bracketFixture }
  let orders = ordersFixture()
  ;({ bracket, orders } = activateBracketOnEntryFill(bracket, orders, '4'))

  const attempted = applyOcoAfterExitFill(bracket, orders, 'TAKE_PROFIT', '4', 'tp-1')
  assert.equal(attempted.appliedFillQty, '2')
  assert.equal(attempted.bracket.takeProfits[0].filledQty, '2')
  assert.equal(attempted.orders.find((order) => order.id === 'tp-order-1').status, 'FILLED')
  assert.equal(attempted.bracket.exitedBase, '2')
  assert.equal(attempted.orders.find((order) => order.id === 'stop-1').quantity, '2')
  assert.equal(attempted.orders.find((order) => order.id === 'tp-order-2').quantity, '2')
})

test('activationLots append on two activations', () => {
  let bracket = { ...bracketFixture }
  let orders = ordersFixture()
  ;({ bracket } = activateBracketOnEntryFill(bracket, orders, '1', {
    activationCandleOpenTime: 100,
  }))
  ;({ bracket } = activateBracketOnEntryFill(bracket, orders, '1', {
    activationCandleOpenTime: 200,
  }))
  assert.equal(bracket.stop.activationLots.length, 2)
  assert.deepEqual(bracket.stop.activationLots[0], { qty: '1', eligibleAfterOpenTime: 100 })
  assert.deepEqual(bracket.stop.activationLots[1], { qty: '1', eligibleAfterOpenTime: 200 })
})

test('A7 — partial entry, TP, then more entry keeps exitedBase <= filledBase', () => {
  let bracket = { ...bracketFixture }
  let orders = ordersFixture()
  ;({ bracket, orders } = activateBracketOnEntryFill(bracket, orders, '2'))
  ;({ bracket, orders } = applyOcoAfterExitFill(bracket, orders, 'TAKE_PROFIT', '1', 'tp-1'))
  assert.ok(moneyCmpLe(bracket.exitedBase, bracket.filledBase))

  ;({ bracket, orders } = activateBracketOnEntryFill(bracket, orders, '2'))
  assert.equal(bracket.filledBase, '4')
  assert.ok(moneyCmpLe(bracket.exitedBase, bracket.filledBase))
  const stopOrder = orders.find((order) => order.id === 'stop-1')
  assert.equal(stopOrder.quantity, '3')
})

test('applyOcoAfterExitFill clamps oversize exit (A8)', () => {
  let bracket = { ...bracketFixture }
  let orders = ordersFixture()
  ;({ bracket, orders } = activateBracketOnEntryFill(bracket, orders, '2'))

  const clamped = applyOcoAfterExitFill(bracket, orders, 'STOP', '5')
  assert.equal(clamped.appliedFillQty, '2')
  assert.equal(clamped.bracket.exitedBase, '2')
  assert.ok(moneyCmpLe(clamped.bracket.exitedBase, clamped.bracket.filledBase))
})

test('afterCancelEntry keeps activated exits and OPEN when protected size remains', () => {
  let bracket = { ...bracketFixture, filledBase: '2', exitedBase: '0' }
  bracket = {
    ...bracket,
    stop: { ...bracket.stop, activatedQty: '2' },
    takeProfits: bracket.takeProfits.map((tp) => ({ ...tp, activatedQty: '1' })),
  }

  const next = afterCancelEntry(bracket, 'entry-1')
  assert.equal(next.status, 'OPEN')
  assert.equal(next.stop.activatedQty, '2')
  assert.equal(next.takeProfits[0].activatedQty, '1')
  assert.equal(next.entryOrderIds.includes('entry-1'), false)
})

test('afterCancelEntry marks CANCELLED when no fills and last entry removed', () => {
  const bracket = {
    ...bracketFixture,
    entryOrderIds: ['entry-1'],
    filledBase: '0',
    exitedBase: '0',
  }
  const next = afterCancelEntry(bracket, 'entry-1')
  assert.equal(next.status, 'CANCELLED')
  assert.equal(next.stop.activatedQty, '0')
})

test('entry fillId replay does not duplicate allocation', () => {
  let bracket = { ...bracketFixture }
  let orders = ordersFixture()
  ;({ bracket, orders } = activateBracketOnEntryFill(bracket, orders, '1', { fillId: 'f1' }))
  assert.equal(bracket.filledBase, '1')
  assert.equal(bracket.processedFilledBase, '1')
  assert.equal(bracket.protectionStatus, 'PROTECTED')

  const lotsBefore = bracket.stop.activationLots.length
  ;({ bracket, orders } = activateBracketOnEntryFill(bracket, orders, '1', { fillId: 'f1' }))
  assert.equal(bracket.filledBase, '1')
  assert.equal(bracket.stop.activationLots.length, lotsBefore)
})

test('processedFilledBase stays set when protection fails; reconcile does not re-allocate', () => {
  let bracket = { ...bracketFixture }
  let orders = ordersFixture()
  ;({ bracket, orders } = activateBracketOnEntryFill(bracket, orders, '2', { fillId: 'f-fail' }))
  // Remove working exits → fail-closed
  orders = orders.map((order) =>
    order.role === 'STOP' || order.role === 'TAKE_PROFIT'
      ? { ...order, status: 'CANCELLED', quantity: '0' }
      : order,
  )
  ;({ bracket, orders } = reconcileBracketProtection(bracket, orders))
  assert.equal(bracket.processedFilledBase, '2')
  assert.equal(bracket.filledBase, '2')
  assert.equal(bracket.protectionStatus, 'PROTECTION_FAILED')
  assert.ok(bracket.unprotectedBase !== '0')
  assert.equal(bracket.protectionFailureReason, 'missing_working_exit_order')
  assert.ok(bracket.protectionFailureHistory.length >= 1)

  const lots = bracket.stop.activationLots.length
  ;({ bracket } = activateBracketOnEntryFill(bracket, orders, '2', { fillId: 'f-fail' }))
  assert.equal(bracket.filledBase, '2')
  assert.equal(bracket.stop.activationLots.length, lots)
})

test('repeated partial TP shrinks stop; exit fillId replay is noop', () => {
  let bracket = {
    ...bracketFixture,
    plannedTotalBase: '0.001',
    takeProfits: [
      {
        id: 'tp-1',
        px: '120',
        plannedQty: '0.00025',
        activatedQty: '0',
        filledQty: '0',
        workingOrderId: 'tp-order-1',
        activationLots: [],
      },
      {
        id: 'tp-2',
        px: '130',
        plannedQty: '0.00025',
        activatedQty: '0',
        filledQty: '0',
        workingOrderId: 'tp-order-2',
        activationLots: [],
      },
      {
        id: 'tp-3',
        px: '140',
        plannedQty: '0.00025',
        activatedQty: '0',
        filledQty: '0',
        workingOrderId: 'tp-order-3',
        activationLots: [],
      },
      {
        id: 'tp-4',
        px: '150',
        plannedQty: '0.00025',
        activatedQty: '0',
        filledQty: '0',
        workingOrderId: 'tp-order-4',
        activationLots: [],
      },
    ],
    stop: {
      ...bracketFixture.stop,
      plannedQty: '0.001',
    },
  }
  let orders = [
    {
      id: 'stop-1',
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'STOP_MARKET',
      limitPrice: '95',
      quantity: '0.001',
      status: 'CONDITIONAL',
      triggerPrice: '95',
      role: 'STOP',
      bracketId: 'bracket-1',
      ocoGroupId: 'bracket-1',
      createdAt: bracket.createdAt,
    },
    ...bracket.takeProfits.map((tp) => ({
      id: tp.workingOrderId,
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'LIMIT',
      limitPrice: tp.px,
      quantity: tp.plannedQty,
      status: 'CONDITIONAL',
      role: 'TAKE_PROFIT',
      bracketId: 'bracket-1',
      ocoGroupId: 'bracket-1',
      createdAt: bracket.createdAt,
    })),
  ]

  ;({ bracket, orders } = activateBracketOnEntryFill(bracket, orders, '0.001', { fillId: 'e1' }))
  assert.equal(bracket.protectedBase, '0.001')
  assert.notEqual(bracket.protectedBase, '0.002')

  ;({ bracket, orders } = applyOcoAfterExitFill(bracket, orders, 'TAKE_PROFIT', '0.0001', {
    takeProfitId: 'tp-1',
    fillId: 'exit-1',
  }))
  assert.equal(bracket.exitedBase, '0.0001')
  assert.equal(orders.find((o) => o.id === 'stop-1').quantity, '0.0009')

  ;({ bracket, orders } = applyOcoAfterExitFill(bracket, orders, 'TAKE_PROFIT', '0.00005', {
    takeProfitId: 'tp-1',
    fillId: 'exit-2',
  }))
  assert.equal(bracket.exitedBase, '0.00015')
  assert.equal(orders.find((o) => o.id === 'stop-1').quantity, '0.00085')
  assert.equal(bracket.protectionStatus, 'EXIT_PARTIALLY_FILLED')

  const exited = bracket.exitedBase
  ;({ bracket, orders } = applyOcoAfterExitFill(bracket, orders, 'TAKE_PROFIT', '0.00005', {
    takeProfitId: 'tp-1',
    fillId: 'exit-2',
  }))
  assert.equal(bracket.exitedBase, exited)
})

test('four TP shares sum exactly to fill qty', () => {
  const tps = [{ plannedQty: '1' }, { plannedQty: '1' }, { plannedQty: '1' }, { plannedQty: '1' }]
  const shares = splitProportionalAcrossTakeProfits('0.0002', tps, '4')
  const sum = shares.reduce((a, b) => Number(a) + Number(b), 0)
  assert.equal(Number(sum.toFixed(12)), 0.0002)
})

test('EXIT_COMPLETED clears current failure but keeps history', () => {
  let bracket = { ...bracketFixture }
  let orders = ordersFixture()
  ;({ bracket, orders } = activateBracketOnEntryFill(bracket, orders, '2', { fillId: 'e1' }))
  orders = orders.map((order) =>
    order.role === 'STOP' || order.role === 'TAKE_PROFIT'
      ? { ...order, status: 'CANCELLED', quantity: '0' }
      : order,
  )
  ;({ bracket, orders } = reconcileBracketProtection(bracket, orders))
  assert.equal(bracket.protectionStatus, 'PROTECTION_FAILED')
  const historyLen = bracket.protectionFailureHistory.length

  ;({ bracket, orders } = applyOcoAfterExitFill(
    {
      ...bracket,
      // restore stop to allow exit accounting via STOP path with OPEN order
      stop: bracket.stop,
    },
    [
      ...orders.filter((o) => o.role === 'ENTRY' || !o.role),
      {
        id: 'stop-1',
        symbol: 'BTC/USDT',
        side: 'SELL',
        type: 'STOP_MARKET',
        limitPrice: '95',
        quantity: '2',
        status: 'OPEN',
        triggerPrice: '95',
        role: 'STOP',
        bracketId: 'bracket-1',
        ocoGroupId: 'bracket-1',
        reservedQuantity: '2',
        createdAt: bracket.createdAt,
      },
    ],
    'STOP',
    '2',
    { fillId: 'flat-1' },
  ))
  assert.equal(bracket.exitedBase, '2')
  assert.equal(bracket.protectionStatus, 'EXIT_COMPLETED')
  assert.equal(bracket.protectionFailureReason, null)
  assert.equal(bracket.protectionFailureHistory.length, historyLen)
})

function moneyCmpLe(a, b) {
  return Number(a) <= Number(b)
}

function workingTpQty(tp) {
  return Number(tp.activatedQty) - Number(tp.filledQty)
}
