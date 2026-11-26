import assert from 'node:assert/strict'
import test from 'node:test'

import {
  parsePlacePaperBracketInput,
  symbolFromAssetQuote,
} from './lib/domain/paperTrading/brackets.js'
import { createPaperTradingService } from './lib/domain/paperTrading/service.js'
import { createMemoryPaperRepository } from './domain.paperTrading.memoryRepo.js'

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

function bracketReadyService() {
  const repository = createMemoryPaperRepository()
  let seq = 0
  const service = createPaperTradingService({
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
  const { repository, service } = bracketReadyService()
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
  assert.equal(entryOrders.every((order) => order.status === 'OPEN' && order.side === 'BUY'), true)
  assert.equal(entryOrders.every((order) => order.reservedCash), true)

  assert.ok(stopOrder)
  assert.equal(stopOrder.status, 'CONDITIONAL')
  assert.equal(stopOrder.type, 'STOP_MARKET')
  assert.equal(stopOrder.reservedQuantity, undefined)

  assert.equal(tpOrders.length, 2)
  assert.equal(
    tpOrders.every(
      (order) =>
        order.status === 'CONDITIONAL' && order.type === 'LIMIT' && order.reservedQuantity === undefined,
    ),
    true,
  )

  const stored = await repository.getBracket('user-1', bracket.id)
  assert.deepEqual(stored?.entryOrderIds, bracket.entryOrderIds)
})

test('placeBracket rejects symbol not on allowedPairs', async () => {
  const { service } = bracketReadyService()
  await service.ensureAccount('user-1')

  await assert.rejects(
    () => service.placeBracket('user-1', baseInput({ asset: 'DOGE' })),
    /not enabled/,
  )
})