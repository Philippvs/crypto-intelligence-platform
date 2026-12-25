import assert from 'node:assert/strict'
import test from 'node:test'

import { createPaperCloseService } from './lib/domain/paperTrading/closePosition.js'
import { createPaperRefreshService } from './lib/domain/paperTrading/refresh.js'
import { createPaperTradingService } from './lib/domain/paperTrading/service.js'
import { createMemoryPaperRepository } from './domain.paperTrading.memoryRepo.js'

const CANDLE_MS = 15 * 60 * 1000
const START_MS = Date.parse('2026-11-01T00:00:00.000Z')
const USER = 'user-1'
const EXCHANGE = 'ex-paper-1'

/** Paper stack on a movable clock; every candle is flat at the price set for its time. */
async function createWorld() {
  let clockMs = START_MS + 60_000
  let nextId = 0
  const steps = [{ from: 0, price: 110 }]
  const market = { candlesFail: false, pricesFail: false }
  const priceAt = (time) => steps.filter((step) => step.from <= time).at(-1).price
  const now = () => new Date(clockMs)
  const createId = () => `id-${++nextId}`
  const repository = createMemoryPaperRepository()
  await repository.saveExchange(USER, {
    id: EXCHANGE,
    venue: 'paper',
    mode: 'simulated',
    label: 'Paper',
  })
  const marketData = {
    assertAvailable: async () => {},
    async fetchOHLCV({ since, limit }) {
      if (market.candlesFail) throw new Error('network down')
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
      return candles
    },
    fetchLatestPrices: async (symbols) =>
      market.pricesFail
        ? []
        : symbols.map((symbol) => ({ symbol, price: String(priceAt(clockMs)), fetchedAt: '' })),
  }
  const service = createPaperTradingService({ marketData, repository, now, createId })
  const refresh = createPaperRefreshService({
    repository,
    marketData,
    now,
    createRefreshId: createId,
    createCycleId: createId,
  })
  const closer = createPaperCloseService({ repository, marketData, refresh, now, createId })
  await service.ensureAccount(USER)
  return {
    repository,
    service,
    market,
    refresh: () => refresh.refresh(USER),
    close: (symbol = 'BTC/USDT') => closer.close(USER, { symbol, exchangeId: EXCHANGE }),
    /** Let one hour pass at `price`. */
    hourAt(price) {
      steps.push({ from: clockMs, price })
      clockMs += 4 * CANDLE_MS
    },
  }
}

const bracketInput = (setupId, prices) => ({
  exchangeId: EXCHANGE,
  setupId,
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
    quoteAmount: 200,
    ladderCount: prices.length,
    entryLow: Math.min(...prices),
    entryHigh: Math.max(...prices),
    entries: prices.map((px) => ({ side: 'buy', ordType: 'limit', px, sz: 1, quote: px })),
    totalBase: prices.length,
    stop: {
      side: 'sell',
      ordType: 'stop-market',
      triggerPx: 50,
      sz: prices.length,
      rule: 'from_setup',
    },
    takeProfits: [
      { side: 'sell', ordType: 'limit', px: 150, sz: prices.length / 2 },
      { side: 'sell', ordType: 'limit', px: 160, sz: prices.length / 2 },
    ],
    warnings: [],
  },
})

async function worldInPosition() {
  const world = await createWorld()
  const held = await world.service.placeBracket(USER, bracketInput('held', [100, 80]))
  world.hourAt(95) // fills the buy at 100, not the one at 80
  await world.refresh()
  return { world, held }
}

test('close sells at the current price and ends the whole trade', async () => {
  const { world, held } = await worldInPosition()
  const waiting = await world.service.placeBracket(USER, bracketInput('waiting', [70]))
  world.hourAt(120)

  const result = await world.close()

  assert.equal(result.outcome, 'CLOSED')
  assert.equal(result.fill.price, '120')
  assert.equal(result.fill.quantity, '1')
  assert.equal(result.cancelledOrders, 4) // buy at 80, stop, two take-profits

  const position = await world.repository.getPosition(USER, 'BTC/USDT')
  assert.equal(position.quantity, '0')
  assert.equal(position.reservedQuantity, '0')
  assert.equal(position.unrealizedPnl, '0')
  // Bought for 100 + 0.1, sold for 120 - 0.12.
  assert.equal(position.realizedPnl, '19.78')

  const orders = await world.repository.listOrders(USER)
  const ofHeld = orders.filter((order) => order.bracketId === held.id)
  assert.equal(
    ofHeld.some((order) => ['OPEN', 'CONDITIONAL'].includes(order.status)),
    false,
  )
  assert.equal((await world.repository.getBracket(USER, held.id)).status, 'CLOSED')

  // The other setup only has an open buy and is untouched.
  assert.equal((await world.repository.getBracket(USER, waiting.id)).status, 'OPEN')
  const account = await world.repository.getAccount(USER)
  assert.equal(account.reservedCash, '70.07')
  assert.equal(account.availableCash, '9949.71') // 10000 + 19.78 - 70.07

  assert.equal((await world.repository.listOpenCycles(USER)).length, 0)
  assert.equal((await world.repository.listFills(USER)).length, 2)

  // A later crash through the old stop must not sell anything again.
  world.hourAt(75)
  world.hourAt(40)
  await world.refresh()
  const afterCrash = await world.repository.listOrders(USER)
  assert.equal(afterCrash.filter((order) => order.bracketId === held.id && order.fillId).length, 1)
})

test('a stop that was hit before counts instead of the current price', async () => {
  const { world } = await worldInPosition()
  world.hourAt(45)
  world.hourAt(130)

  const result = await world.close()

  assert.equal(result.outcome, 'ALREADY_CLOSED')
  const fills = await world.repository.listFills(USER)
  assert.equal(
    fills.some((fill) => fill.side === 'SELL' && fill.price === '130'),
    false,
  )
})

test('manual sells are cancelled, manual buys stay', async () => {
  const world = await createWorld()
  const manual = { exchangeId: EXCHANGE, symbol: 'BTC/USDT', limitPrice: '100', quantity: '2' }
  await world.service.createOrder(USER, { ...manual, side: 'BUY' })
  world.hourAt(95)
  await world.refresh()
  const sell = await world.service.createOrder(USER, { ...manual, side: 'SELL', limitPrice: '200' })
  const buy = await world.service.createOrder(USER, { ...manual, side: 'BUY', limitPrice: '60' })

  const result = await world.close()

  assert.equal(result.fill.quantity, '2')
  assert.equal((await world.repository.getOrder(USER, sell.id)).status, 'CANCELLED')
  assert.equal((await world.repository.getOrder(USER, buy.id)).status, 'OPEN')
  assert.equal((await world.repository.getPosition(USER, 'BTC/USDT')).reservedQuantity, '0')
})

test('nothing changes without current market data', async () => {
  for (const failure of ['candlesFail', 'pricesFail']) {
    const { world } = await worldInPosition()
    world.hourAt(120)
    world.market[failure] = true
    await assert.rejects(() => world.close(), /Nothing was closed/)
    assert.equal((await world.repository.getPosition(USER, 'BTC/USDT')).quantity, '1')
    assert.equal((await world.repository.listFills(USER)).length, 1)
  }
})

test('close rejects foreign exchanges and coins without a position', async () => {
  const { world } = await worldInPosition()
  await assert.rejects(() => world.close('ETH/USDT'), /No open ETH\/USDT position/)
  await world.repository.saveExchange(USER, {
    id: EXCHANGE,
    venue: 'okx',
    mode: 'preview',
    label: 'x',
  })
  await assert.rejects(() => world.close(), /Paper exchange not found/)
})
