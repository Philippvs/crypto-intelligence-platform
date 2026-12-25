import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createMarketDataProvider,
  firstEligibleCandleOpenAfter,
  isClosedCandle,
  normalizeCandles,
} from './lib/domain/paperTrading/marketData.js'

test('isClosedCandle requires openTime + 15m <= now', () => {
  assert.equal(isClosedCandle({ openTime: 0 }, 15 * 60 * 1000), true)
  assert.equal(isClosedCandle({ openTime: 0 }, 15 * 60 * 1000 - 1), false)
})

test('firstEligibleCandleOpenAfter skips the candle that was open at creation', () => {
  const candleOpen = Date.parse('2026-11-26T10:00:00.000Z')
  const createdMid = Date.parse('2026-11-26T10:07:00.000Z')
  assert.equal(firstEligibleCandleOpenAfter(createdMid), candleOpen + 15 * 60 * 1000)

  const createdOnBoundary = Date.parse('2026-11-26T10:15:00.000Z')
  assert.equal(firstEligibleCandleOpenAfter(createdOnBoundary), createdOnBoundary + 15 * 60 * 1000)
})

test('normalizeCandles drops incomplete, already-processed, and duplicates', () => {
  const nowMs = Date.parse('2026-11-26T11:00:00.000Z')
  const c1 = {
    openTime: Date.parse('2026-11-26T10:00:00.000Z'),
    open: '1',
    high: '2',
    low: '1',
    close: '1.5',
    volume: '10',
  }
  const c2 = {
    openTime: Date.parse('2026-11-26T10:15:00.000Z'),
    open: '1.5',
    high: '2',
    low: '1',
    close: '1.6',
    volume: '10',
  }
  const incomplete = {
    openTime: Date.parse('2026-11-26T10:50:00.000Z'),
    open: '1',
    high: '2',
    low: '1',
    close: '1',
    volume: '1',
  }

  const normalized = normalizeCandles([c2, c1, c1, incomplete], {
    sinceProcessedOpenTime: c1.openTime,
    nowMs,
  })
  assert.equal(normalized.length, 1)
  assert.equal(normalized[0].openTime, c2.openTime)
})

test('fetchOHLCV maps Binance candles to decimal strings and passes since with overlap', async () => {
  const calls = []
  const client = {
    async getSpotPrice() {
      throw new Error('unused')
    },
    async get24hTicker() {
      throw new Error('unused')
    },
    async getKlines(input) {
      calls.push(input)
      return [
        {
          openTime: 1_000,
          open: 2.05,
          high: 2.08,
          low: 1.95,
          close: 1.98,
          volume: 100,
        },
      ]
    },
  }

  const provider = createMarketDataProvider(client)
  const candles = await provider.fetchOHLCV({
    symbol: 'XRP/USDT',
    timeframe: '15m',
    since: 10_000,
    limit: 10,
  })

  assert.equal(calls[0].interval, '15m')
  assert.equal(calls[0].asset, 'XRP')
  assert.equal(calls[0].since, 0) // overlap floors at 0 when since is small
  assert.equal(candles[0].low, '1.95')
  assert.equal(candles[0].close, '1.98')
})

test('fetchLatestPrices keeps the prices that could be loaded', async () => {
  const provider = createMarketDataProvider({
    async getSpotPrice({ asset }) {
      if (asset === 'GONE') throw new Error('unknown')
      return { price: 5 }
    },
  })
  const prices = await provider.fetchLatestPrices(['GONE/USDT', 'XRP/USDT'])
  assert.deepEqual(
    prices.map(({ symbol, price }) => ({ symbol, price })),
    [{ symbol: 'XRP/USDT', price: '5' }],
  )
})
