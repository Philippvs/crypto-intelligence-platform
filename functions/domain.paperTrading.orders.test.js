import assert from 'node:assert/strict'
import test from 'node:test'

import { UnsupportedMarketError } from './lib/domain/market/marketErrors.js'
import { createPaperTradingService } from './lib/domain/paperTrading/service.js'
import { createMemoryPaperRepository, tradableMarket } from './domain.paperTrading.memoryRepo.js'

async function readyService(overrides = {}) {
  const repository = createMemoryPaperRepository()
  await repository.saveExchange('user-1', {
    id: 'ex-paper-1',
    venue: 'paper',
    mode: 'simulated',
    label: 'Test Paper',
  })
  const service = createPaperTradingService({
    marketData: tradableMarket,
    repository,
    now: () => new Date('2026-11-26T12:00:00.000Z'),
    createId: () => 'order-1',
    ...overrides,
  })
  await service.ensureAccount('user-1')
  return { repository, service }
}

test('create BUY order reserves notional plus fee from available cash', async () => {
  const { repository, service } = await readyService()
  const order = await service.createOrder('user-1', {
    exchangeId: 'ex-paper-1',
    symbol: 'XRP/USDT',
    side: 'BUY',
    limitPrice: '2.00',
    quantity: '100',
  })

  assert.equal(order.status, 'OPEN')
  assert.equal(order.exchangeId, 'ex-paper-1')
  assert.equal(order.reservedCash, '200.2') // 200 + 0.1% fee
  const account = await repository.getAccount('user-1')
  assert.equal(account.availableCash, '9799.8')
  assert.equal(account.reservedCash, '200.2')
})

test('create order rejects when exchangeId is missing', async () => {
  const { service } = await readyService()
  await assert.rejects(
    () =>
      service.createOrder('user-1', {
        symbol: 'XRP/USDT',
        side: 'BUY',
        limitPrice: '2.00',
        quantity: '100',
      }),
    /exchangeId|Expected paper trading payload/,
  )
})

test('create order rejects exchangeId that is not an owned paper exchange', async () => {
  const { service } = await readyService()
  await assert.rejects(
    () =>
      service.createOrder('user-1', {
        exchangeId: 'someone-elses-exchange',
        symbol: 'XRP/USDT',
        side: 'BUY',
        limitPrice: '2.00',
        quantity: '100',
      }),
    /Paper exchange not found for this user/,
  )
})

test('create BUY rejects when cash including existing reservations is insufficient', async () => {
  const { service } = await readyService()
  await service.createOrder('user-1', {
    exchangeId: 'ex-paper-1',
    symbol: 'BTC/USDT',
    side: 'BUY',
    limitPrice: '9000',
    quantity: '1',
  })

  await assert.rejects(
    () =>
      service.createOrder('user-1', {
        exchangeId: 'ex-paper-1',
        symbol: 'ETH/USDT',
        side: 'BUY',
        limitPrice: '2000',
        quantity: '1',
      }),
    /Insufficient available cash/,
  )
})

test('create SELL rejects without sufficient available quantity', async () => {
  const { service } = await readyService()
  await assert.rejects(
    () =>
      service.createOrder('user-1', {
        exchangeId: 'ex-paper-1',
        symbol: 'XRP/USDT',
        side: 'SELL',
        limitPrice: '2.50',
        quantity: '10',
      }),
    /Insufficient available position quantity/,
  )
})

test('create SELL reserves quantity and cancel releases it', async () => {
  const { repository, service } = await readyService({
    createId: (() => {
      let n = 0
      return () => `order-${++n}`
    })(),
  })

  await repository.savePosition('user-1', {
    symbol: 'XRP/USDT',
    quantity: '100',
    reservedQuantity: '0',
    averageEntryPrice: '2.00',
    currentPrice: '2.00',
    marketValue: '200',
    realizedPnl: '0',
    unrealizedPnl: '0',
    priceUpdatedAt: '2026-11-26T12:00:00.000Z',
    valuationStale: false,
    updatedAt: '2026-11-26T12:00:00.000Z',
  })

  const order = await service.createOrder('user-1', {
    exchangeId: 'ex-paper-1',
    symbol: 'XRP/USDT',
    side: 'SELL',
    limitPrice: '2.50',
    quantity: '40',
  })
  assert.equal(order.reservedQuantity, '40')
  let position = await repository.getPosition('user-1', 'XRP/USDT')
  assert.equal(position.reservedQuantity, '40')

  const cancelled = await service.cancelOrder('user-1', order.id)
  assert.equal(cancelled.status, 'CANCELLED')
  position = await repository.getPosition('user-1', 'XRP/USDT')
  assert.equal(position.reservedQuantity, '0')
})

test('cancel BUY releases reserved cash', async () => {
  const { repository, service } = await readyService()
  const order = await service.createOrder('user-1', {
    exchangeId: 'ex-paper-1',
    symbol: 'XRP/USDT',
    side: 'BUY',
    limitPrice: '2.00',
    quantity: '100',
  })
  await service.cancelOrder('user-1', order.id)
  const account = await repository.getAccount('user-1')
  assert.equal(account.availableCash, '10000')
  assert.equal(account.reservedCash, '0')
})

test('filled orders cannot be cancelled', async () => {
  const { repository, service } = await readyService()
  await repository.saveOrder('user-1', {
    id: 'filled-1',
    symbol: 'XRP/USDT',
    side: 'BUY',
    type: 'LIMIT',
    limitPrice: '2',
    quantity: '1',
    status: 'FILLED',
    createdAt: '2026-11-26T12:00:00.000Z',
    filledAt: '2026-11-26T12:15:00.000Z',
  })
  await assert.rejects(() => service.cancelOrder('user-1', 'filled-1'), /cannot be cancelled/)
})

test('a buy without market data is rejected and changes nothing', async () => {
  const buy = {
    exchangeId: 'ex-paper-1',
    symbol: 'NOPE/USDT',
    side: 'BUY',
    limitPrice: '1',
    quantity: '1',
  }
  const cases = [
    [new UnsupportedMarketError('NOPE/USDT is not traded'), /not traded.*Nothing was placed/],
    [new Error('network down'), /not reachable right now. Nothing was placed/],
  ]
  for (const [error, expected] of cases) {
    const { repository, service } = await readyService({
      marketData: {
        assertAvailable: async () => {
          throw error
        },
      },
    })
    await assert.rejects(() => service.createOrder('user-1', buy), expected)
    const account = await repository.getAccount('user-1')
    assert.equal(account.availableCash, '10000')
    assert.equal(account.allowedPairs.includes('NOPE/USDT'), false)
  }
})
