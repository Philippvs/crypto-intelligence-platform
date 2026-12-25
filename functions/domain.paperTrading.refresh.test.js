import assert from 'node:assert/strict'
import test from 'node:test'

import { UnsupportedMarketError } from './lib/domain/market/marketErrors.js'
import { createPaperTradingService } from './lib/domain/paperTrading/service.js'
import { createPaperRefreshService } from './lib/domain/paperTrading/refresh.js'
import { createMemoryPaperRepository, tradableMarket } from './domain.paperTrading.memoryRepo.js'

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

async function seedOwnedPaperExchange(repository) {
  await repository.saveExchange('user-1', {
    id: 'ex-paper-1',
    venue: 'paper',
    mode: 'simulated',
    label: 'Test Paper',
  })
}

test('Scenario C: overlapping refresh does not duplicate fills or snapshots', async () => {
  const repository = createMemoryPaperRepository()
  await seedOwnedPaperExchange(repository)
  const service = createPaperTradingService({
    marketData: tradableMarket,
    repository,
    now: () => new Date('2026-11-26T09:00:00.000Z'),
    createId: () => 'order-1',
  })
  await service.ensureAccount('user-1')
  await service.createOrder('user-1', {
    exchangeId: 'ex-paper-1',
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
  await seedOwnedPaperExchange(repository)
  const service = createPaperTradingService({
    marketData: tradableMarket,
    repository,
    now: () => new Date('2026-11-26T09:00:00.000Z'),
    createId: (() => {
      let n = 0
      return () => `order-${++n}`
    })(),
  })
  await service.ensureAccount('user-1')
  await service.createOrder('user-1', {
    exchangeId: 'ex-paper-1',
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
    marketData: tradableMarket,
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

const DAY_MS = 24 * 60 * 60 * 1000
const CANDLE_MS = 15 * 60 * 1000
const START_MS = Date.parse('2026-11-01T00:00:00.000Z')

/** Paper stack on a movable clock with a flat candle per 15m priced by `priceAt`. */
async function createWorld({ priceAt, onFetch, tickOnFetchMs = 0 }) {
  let clockMs = START_MS + 60_000
  let nextId = 0
  const now = () => new Date(clockMs)
  const repository = createMemoryPaperRepository()
  await seedOwnedPaperExchange(repository)
  const service = createPaperTradingService({
    marketData: tradableMarket,
    repository,
    now,
    createId: () => `id-${++nextId}`,
  })
  const marketData = {
    async fetchOHLCV({ symbol, since, limit }) {
      if (symbol === 'GONE/USDT') throw new UnsupportedMarketError(`${symbol} is not traded`)
      const candles = []
      const first = Math.ceil((since - CANDLE_MS) / CANDLE_MS) * CANDLE_MS
      for (let open = first; candles.length < limit && open <= clockMs; open += CANDLE_MS) {
        const price = String(priceAt(open))
        candles.push({
          openTime: open,
          open: price,
          high: price,
          low: price,
          close: price,
          volume: '1',
        })
      }
      clockMs += tickOnFetchMs
      if (onFetch) await onFetch(service)
      return candles
    },
    async fetchLatestPrices(symbols) {
      return symbols.map((symbol) => ({ symbol, price: String(priceAt(clockMs)), fetchedAt: '' }))
    },
  }
  const refresh = createPaperRefreshService({
    repository,
    marketData,
    now,
    createRefreshId: () => `refresh-${++nextId}`,
    createCycleId: () => `cycle-${++nextId}`,
  })
  await service.ensureAccount('user-1')
  return {
    repository,
    service,
    refresh: () => refresh.refresh('user-1'),
    setDay: (day) => {
      clockMs = START_MS + day * DAY_MS
    },
  }
}

const btcBuy = {
  exchangeId: 'ex-paper-1',
  symbol: 'BTC/USDT',
  side: 'BUY',
  limitPrice: '100',
  quantity: '10',
}

test('first refresh after 30 days still fills an early dip', async () => {
  const world = await createWorld({
    priceAt: (open) => (open >= START_MS + DAY_MS && open < START_MS + 2 * DAY_MS ? 90 : 110),
  })
  await world.service.createOrder('user-1', btcBuy)
  world.setDay(30)

  const result = await world.refresh()
  assert.equal(result.success, true)
  assert.equal(result.executedOrders, 1)
})

test('one refresh catches up a new order behind a stale cursor', async () => {
  const world = await createWorld({
    priceAt: (open) => (open >= START_MS + 41 * DAY_MS ? 90 : 110),
  })
  const old = await world.service.createOrder('user-1', btcBuy)
  world.setDay(1)
  await world.refresh()
  await world.service.cancelOrder('user-1', old.id)
  world.setDay(40)
  await world.service.createOrder('user-1', btcBuy)
  world.setDay(42)

  const result = await world.refresh()
  assert.equal(result.success, true)
  assert.equal(result.executedOrders, 1)
  assert.ok(result.processedCandles < 250, 'idle weeks are skipped')
})

test('refresh that runs out of time reports incomplete and resumes', async () => {
  const world = await createWorld({ priceAt: () => 110, tickOnFetchMs: 150_000 })
  await world.service.createOrder('user-1', btcBuy)
  world.setDay(60)

  const first = await world.refresh()
  assert.equal(first.success, false)
  assert.equal(first.snapshotId, null)
  assert.match(first.errors[0], /only processed up to .* Refresh again/)

  let last = first
  for (let i = 0; i < 5 && !last.success; i += 1) last = await world.refresh()
  assert.equal(last.success, true)
})

test('changes during a refresh are rejected and leave the ledger consistent', async () => {
  const rejections = []
  const world = await createWorld({
    priceAt: () => 110,
    onFetch: async (service) => {
      await service.createOrder('user-1', btcBuy).catch((error) => rejections.push(error.message))
      await service
        .updateSettings('user-1', { feeRate: '0.002' })
        .catch((error) => rejections.push(error.message))
    },
  })
  await world.service.createOrder('user-1', btcBuy)
  world.setDay(1)

  assert.equal((await world.refresh()).success, true)
  assert.ok(rejections.length >= 2)
  for (const message of rejections) assert.match(message, /refresh is running/i)

  const account = await world.repository.getAccount('user-1')
  assert.equal((await world.repository.listOpenOrders('user-1')).length, 1)
  assert.equal(account.reservedCash, '1001')
  assert.equal(account.feeRate, '0.001')
  assert.equal(account.refreshLock, null)
})

test('two refreshes started together: only one gets the lock', async () => {
  const world = await createWorld({ priceAt: () => 90 })
  await world.service.createOrder('user-1', btcBuy)
  world.setDay(1)

  const results = await Promise.all([world.refresh(), world.refresh()])
  assert.deepEqual(results.map((result) => result.success).sort(), [false, true])
  assert.equal(world.repository.fills.size, 1)
})

test('a failed commit does not change cash', async () => {
  const world = await createWorld({ priceAt: () => 90 })
  await world.service.createOrder('user-1', btcBuy)
  world.setDay(1)
  world.repository.commitFillBatch = async () => {
    throw new Error('write failed')
  }

  assert.equal((await world.refresh()).success, false)
  const account = await world.repository.getAccount('user-1')
  assert.equal(account.reservedCash, '1001')
  assert.equal(account.refreshLock, null)
})

const bracketInput = {
  exchangeId: 'ex-paper-1',
  setupId: 'setup-1',
  setupRevision: 1,
  asset: 'BTC',
  quoteCurrency: 'USDT',
  direction: 'long',
  plan: {
    ok: true,
    mode: 'preview',
    market: 'spot',
    instrumentHint: 'BTC-USDT',
    quoteCurrency: 'USDT',
    quoteAmount: 1000,
    ladderCount: 1,
    entryLow: 100,
    entryHigh: 100,
    entries: [{ side: 'buy', ordType: 'limit', px: 100, sz: 10, quote: 1000 }],
    totalBase: 10,
    stop: { side: 'sell', ordType: 'stop-market', triggerPx: 95, sz: 10, rule: 'from_setup' },
    takeProfits: [{ side: 'sell', ordType: 'limit', px: 120, sz: 10 }],
    warnings: [],
  },
}

test('active stop and take-profit cannot be cancelled; the stop still executes', async () => {
  const world = await createWorld({
    priceAt: (open) => (open < START_MS + DAY_MS ? 100 : 50),
  })
  const bracket = await world.service.placeBracket('user-1', bracketInput)
  world.setDay(1)
  await world.refresh()

  for (const orderId of [bracket.stop.workingOrderId, bracket.takeProfits[0].workingOrderId]) {
    await assert.rejects(
      () => world.service.cancelOrder('user-1', orderId),
      /protects an open position/,
    )
  }

  world.setDay(2)
  assert.equal((await world.refresh()).executedOrders, 1)
  assert.equal((await world.repository.getPosition('user-1', 'BTC/USDT')).quantity, '0')
})

test('cancelling the only unfilled entry cancels bracket, exits and reservation', async () => {
  const world = await createWorld({ priceAt: () => 110 })
  const bracket = await world.service.placeBracket('user-1', bracketInput)
  await world.service.cancelOrder('user-1', bracket.entryOrderIds[0])

  assert.equal((await world.repository.getBracket('user-1', bracket.id)).status, 'CANCELLED')
  const orders = await world.repository.listOrders('user-1')
  assert.deepEqual(
    orders.map((order) => order.status),
    ['CANCELLED', 'CANCELLED', 'CANCELLED'],
  )
  assert.equal((await world.repository.getAccount('user-1')).availableCash, '10000')
})

test('an untradable coin does not block the refresh of the others', async () => {
  const world = await createWorld({ priceAt: () => 90 })
  await world.service.createOrder('user-1', { ...btcBuy, symbol: 'GONE/USDT', quantity: '1' })
  await world.service.createOrder('user-1', btcBuy)
  world.setDay(1)

  const result = await world.refresh()
  assert.equal(result.success, true)
  assert.equal(result.executedOrders, 1)
  assert.ok(result.snapshotId)
  assert.match(result.warnings.join(), /GONE\/USDT is not traded.*cannot fill/)
})
