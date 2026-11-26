import assert from 'node:assert/strict'
import test from 'node:test'

import { createPaperTradingService } from './lib/domain/paperTrading/service.js'
import { createPaperRefreshService } from './lib/domain/paperTrading/refresh.js'
import { createMemoryPaperRepository } from './domain.paperTrading.memoryRepo.js'

function providerWithCandles(candlesBySymbol, prices = {}) {
  return {
    async fetchOHLCV({ symbol }) {
      return candlesBySymbol[symbol] ?? []
    },
    async fetchLatestPrices(symbols) {
      return symbols.map((symbol) => ({
        symbol,
        price: prices[symbol] ?? '2.00',
        fetchedAt: '2026-11-26T12:00:00.000Z',
      }))
    },
  }
}

test('Scenario C: overlapping refresh does not duplicate fills or snapshots', async () => {
  const repository = createMemoryPaperRepository()
  const service = createPaperTradingService({
    repository,
    now: () => new Date('2026-11-26T09:00:00.000Z'),
    createId: () => 'order-1',
  })
  await service.ensureAccount('user-1')
  await service.createOrder('user-1', {
    symbol: 'XRP/USDT',
    side: 'BUY',
    limitPrice: '2.00',
    quantity: '100',
  })

  const candle = {
    openTime: Date.parse('2026-11-26T10:00:00.000Z'),
    open: '2.05',
    high: '2.08',
    low: '1.95',
    close: '1.98',
    volume: '1000',
  }

  const marketData = providerWithCandles({ 'XRP/USDT': [candle] }, { 'XRP/USDT': '1.98' })
  const refresh = createPaperRefreshService({
    repository,
    marketData,
    now: () => new Date('2026-11-26T10:20:00.000Z'),
    createRefreshId: (() => {
      let n = 0
      return () => `refresh-${++n}`
    })(),
    createCycleId: () => 'cycle-1',
  })

  const first = await refresh.refresh('user-1')
  assert.equal(first.success, true)
  assert.equal(first.executedOrders, 1)
  assert.equal(repository.fills.size, 1)
  assert.equal(repository.snapshots.length, 2) // init + refresh

  const second = await refresh.refresh('user-1')
  assert.equal(second.success, true)
  assert.equal(second.executedOrders, 0)
  assert.equal(repository.fills.size, 1)
  assert.equal(repository.snapshots.length, 3) // new refreshId => new snapshot
})

test('Scenario E: interrupted refresh resumes without duplicate fills; no partial snapshot', async () => {
  const repository = createMemoryPaperRepository()
  const service = createPaperTradingService({
    repository,
    now: () => new Date('2026-11-26T09:00:00.000Z'),
    createId: (() => {
      let n = 0
      return () => `order-${++n}`
    })(),
  })
  await service.ensureAccount('user-1')
  await service.createOrder('user-1', {
    symbol: 'XRP/USDT',
    side: 'BUY',
    limitPrice: '2.00',
    quantity: '50',
  })

  const c1 = {
    openTime: Date.parse('2026-11-26T10:00:00.000Z'),
    open: '2.05',
    high: '2.08',
    low: '1.95',
    close: '1.98',
    volume: '1000',
  }
  const c2 = {
    openTime: Date.parse('2026-11-26T10:15:00.000Z'),
    open: '1.98',
    high: '2.00',
    low: '1.90',
    close: '1.92',
    volume: '1000',
  }

  let failOnce = true
  const originalCommit = repository.commitFillBatch.bind(repository)
  repository.commitFillBatch = async (input) => {
    await originalCommit(input)
    if (failOnce && input.fills.length > 0) {
      failOnce = false
      // Simulate crash after first batch committed: throw before snapshot.
      throw new Error('simulated crash')
    }
  }

  const marketData = providerWithCandles({ 'XRP/USDT': [c1, c2] }, { 'XRP/USDT': '1.92' })
  const refresh = createPaperRefreshService({
    repository,
    marketData,
    now: () => new Date('2026-11-26T10:35:00.000Z'),
    createRefreshId: (() => {
      let n = 0
      return () => `refresh-${++n}`
    })(),
    createCycleId: () => 'cycle-1',
  })

  const first = await refresh.refresh('user-1')
  assert.equal(first.success, false)
  assert.equal(repository.fills.size, 1)
  assert.equal(
    repository.snapshots.filter((s) => s.refreshId).length,
    0,
    'no refresh snapshot after partial failure',
  )

  // Restore commit and refresh again with same candles
  repository.commitFillBatch = originalCommit
  const second = await refresh.refresh('user-1')
  assert.equal(second.success, true)
  assert.equal(repository.fills.size, 1)
  assert.equal(repository.snapshots.filter((s) => s.refreshId).length, 1)
})

test('concurrent refresh is rejected while lock is held', async () => {
  const repository = createMemoryPaperRepository()
  const service = createPaperTradingService({
    repository,
    now: () => new Date('2026-11-26T09:00:00.000Z'),
  })
  await service.ensureAccount('user-1')

  const account = await repository.getAccount('user-1')
  await repository.saveAccount('user-1', {
    ...account,
    refreshLock: {
      refreshId: 'other',
      lockedAt: '2026-11-26T10:00:00.000Z',
      expiresAt: '2026-11-26T10:10:00.000Z',
    },
  })

  const refresh = createPaperRefreshService({
    repository,
    marketData: providerWithCandles({}),
    now: () => new Date('2026-11-26T10:01:00.000Z'),
    createRefreshId: () => 'mine',
  })

  const result = await refresh.refresh('user-1')
  assert.equal(result.success, false)
  assert.match(result.errors[0], /already in progress/)
})
