import assert from 'node:assert/strict'
import test from 'node:test'

import { applyFill } from './lib/domain/paperTrading/portfolio.js'
import { computeStats, maximumDrawdown } from './lib/domain/paperTrading/performance.js'
import { buildInitialAccount } from './lib/domain/paperTrading/schema.js'

function stateWithBuyReady() {
  const account = buildInitialAccount('2026-11-26T09:00:00.000Z')
  account.availableCash = '9799.8'
  account.reservedCash = '200.2'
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
  return {
    account,
    positions: new Map(),
    orders: new Map([['o1', order]]),
    cycles: new Map(),
  }
}

test('buy fill includes fee in average entry and opens a cycle', () => {
  const state = stateWithBuyReady()
  applyFill({
    state,
    fill: {
      id: 'o1_1',
      orderId: 'o1',
      symbol: 'XRP/USDT',
      side: 'BUY',
      price: '2.00',
      quantity: '100',
      notional: '200',
      fee: '0.2',
      candleTimestamp: '2026-11-26T10:00:00.000Z',
      executedAt: '2026-11-26T10:15:00.000Z',
      executionModel: 'CONSERVATIVE',
      refreshId: 'r1',
    },
    nowIso: '2026-11-26T10:15:00.000Z',
    createCycleId: () => 'cycle-1',
  })

  const position = state.positions.get('XRP/USDT')
  assert.equal(position.quantity, '100')
  assert.equal(position.averageEntryPrice, '2.002') // (200+0.2)/100
  assert.equal(state.cycles.get('cycle-1').status, 'OPEN')
  assert.equal(state.cycles.get('cycle-1').totalBuyFees, '0.2')
})

test('partial sells accumulate in one cycle; win counted only on full close', () => {
  const state = stateWithBuyReady()
  applyFill({
    state,
    fill: {
      id: 'o1_1',
      orderId: 'o1',
      symbol: 'XRP/USDT',
      side: 'BUY',
      price: '2.00',
      quantity: '100',
      notional: '200',
      fee: '0.2',
      candleTimestamp: '2026-11-26T10:00:00.000Z',
      executedAt: '2026-11-26T10:15:00.000Z',
      executionModel: 'CONSERVATIVE',
      refreshId: 'r1',
    },
    nowIso: '2026-11-26T10:15:00.000Z',
    createCycleId: () => 'cycle-1',
  })

  const sell1 = {
    id: 's1',
    symbol: 'XRP/USDT',
    side: 'SELL',
    type: 'LIMIT',
    limitPrice: '2.50',
    quantity: '40',
    status: 'OPEN',
    reservedQuantity: '40',
    createdAt: '2026-11-26T10:20:00.000Z',
  }
  state.orders.set('s1', sell1)
  state.positions.get('XRP/USDT').reservedQuantity = '40'

  applyFill({
    state,
    fill: {
      id: 's1_2',
      orderId: 's1',
      symbol: 'XRP/USDT',
      side: 'SELL',
      price: '2.50',
      quantity: '40',
      notional: '100',
      fee: '0.1',
      candleTimestamp: '2026-11-26T10:30:00.000Z',
      executedAt: '2026-11-26T10:45:00.000Z',
      executionModel: 'CONSERVATIVE',
      refreshId: 'r1',
    },
    nowIso: '2026-11-26T10:45:00.000Z',
    createCycleId: () => 'cycle-x',
  })

  let cycle = state.cycles.get('cycle-1')
  assert.equal(cycle.status, 'OPEN')
  assert.equal(state.positions.get('XRP/USDT').quantity, '60')

  const sell2 = {
    id: 's2',
    symbol: 'XRP/USDT',
    side: 'SELL',
    type: 'LIMIT',
    limitPrice: '2.50',
    quantity: '60',
    status: 'OPEN',
    reservedQuantity: '60',
    createdAt: '2026-11-26T10:50:00.000Z',
  }
  state.orders.set('s2', sell2)
  state.positions.get('XRP/USDT').reservedQuantity = '60'

  applyFill({
    state,
    fill: {
      id: 's2_3',
      orderId: 's2',
      symbol: 'XRP/USDT',
      side: 'SELL',
      price: '2.50',
      quantity: '60',
      notional: '150',
      fee: '0.15',
      candleTimestamp: '2026-11-26T11:00:00.000Z',
      executedAt: '2026-11-26T11:15:00.000Z',
      executionModel: 'CONSERVATIVE',
      refreshId: 'r1',
    },
    nowIso: '2026-11-26T11:15:00.000Z',
    createCycleId: () => 'cycle-x',
  })

  cycle = state.cycles.get('cycle-1')
  assert.equal(cycle.status, 'CLOSED')
  assert.equal(state.positions.get('XRP/USDT').quantity, '0')
  assert.ok(Number(cycle.netPnl) > 0)
  assert.equal(cycle.totalBuyFees, '0.2')
  assert.equal(cycle.totalSellFees, '0.25')

  const stats = computeStats({
    account: state.account,
    positions: [...state.positions.values()],
    closedCycles: [cycle],
    snapshots: [],
  })
  assert.equal(stats.totalTrades, 1)
  assert.equal(stats.winningTrades, 1)
  assert.equal(stats.losingTrades, 0)
})

test('break-even cycles are neither wins nor losses; profit factor null without losses', () => {
  const stats = computeStats({
    account: buildInitialAccount('2026-11-26T09:00:00.000Z'),
    positions: [],
    closedCycles: [
      {
        id: 'c1',
        symbol: 'XRP/USDT',
        status: 'CLOSED',
        openedAt: 'a',
        closedAt: 'b',
        realizedPnl: '0',
        totalBuyFees: '0',
        totalSellFees: '0',
        netPnl: '0',
      },
      {
        id: 'c2',
        symbol: 'XRP/USDT',
        status: 'CLOSED',
        openedAt: 'a',
        closedAt: 'b',
        realizedPnl: '10',
        totalBuyFees: '0',
        totalSellFees: '0',
        netPnl: '10',
      },
    ],
    snapshots: [],
  })
  assert.equal(stats.totalTrades, 2)
  assert.equal(stats.winningTrades, 1)
  assert.equal(stats.losingTrades, 0)
  assert.equal(stats.profitFactor, null)
})

test('maximumDrawdown is peak-to-trough on snapshots', () => {
  const dd = maximumDrawdown([
    { portfolioValue: '10000' },
    { portfolioValue: '12000' },
    { portfolioValue: '9000' },
    { portfolioValue: '11000' },
  ])
  assert.equal(dd, '3000')
})
