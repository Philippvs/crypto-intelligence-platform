import assert from 'node:assert/strict'
import test from 'node:test'

import { candleLimitFor, isChartInterval } from './lib/domain/market/chartParams.js'
import { toBinanceSymbol } from './lib/domain/market/client.js'
import { createMarketService } from './lib/domain/market/service.js'
import { biasFromCloses, describeStructure } from './lib/domain/market/trend.js'
import {
  comparePriceToZone,
  normalizePriceZone,
  summarizeZoneComparisons,
  comparePriceToZones,
} from './lib/domain/market/zoneCompare.js'

test('toBinanceSymbol maps USD quote to USDT', () => {
  assert.equal(toBinanceSymbol('xrp', 'USDT'), 'XRPUSDT')
  assert.equal(toBinanceSymbol('XRP', 'USD'), 'XRPUSDT')
})

test('candleLimitFor defaults chart ranges', () => {
  assert.equal(isChartInterval('1d'), true)
  assert.equal(candleLimitFor('1d', '6M'), 180)
  assert.equal(candleLimitFor('4h', '1M'), 180)
})

test('trend helpers classify closes', () => {
  assert.equal(biasFromCloses([1, 1.05]), 'bullish')
  assert.equal(biasFromCloses([1, 0.9]), 'bearish')
  assert.equal(describeStructure([1, 1.1, 1.05, 1.2, 1.15, 1.3]).includes('higher'), true)
})

test('normalizePriceZone accepts v2 low/high and v1 price/priceMax', () => {
  assert.deepEqual(normalizePriceZone({ kind: 'support', low: 0.795, high: 0.86 }), {
    id: 'support-0.795-0.86',
    kind: 'support',
    low: 0.795,
    high: 0.86,
  })
  assert.equal(
    Object.prototype.hasOwnProperty.call(
      normalizePriceZone({ kind: 'support', low: 1, high: 1, timeframe: null }),
      'timeframe',
    ),
    false,
  )
  const legacy = normalizePriceZone({ id: 's1', kind: 'support', price: 0.5, priceMax: 0.55 })
  assert.equal(legacy?.low, 0.5)
  assert.equal(legacy?.high, 0.55)
})

test('comparePriceToZone reports below/inside/above', () => {
  const zone = { id: 's1', kind: 'support', low: 0.8, high: 0.9 }
  assert.equal(comparePriceToZone(0.7, zone).position, 'below')
  assert.equal(comparePriceToZone(0.85, zone).position, 'inside')
  assert.equal(comparePriceToZone(1.0, zone).position, 'above')
})

test('summarizeZoneComparisons picks nearest support/resistance', () => {
  const zones = [
    { id: 's1', kind: 'support', low: 0.7, high: 0.75 },
    { id: 'r1', kind: 'resistance', low: 1.0, high: 1.1 },
  ]
  const summary = summarizeZoneComparisons(comparePriceToZones(0.9, zones))
  assert.equal(summary.nearestSupport?.zone.id, 's1')
  assert.equal(summary.nearestResistance?.zone.id, 'r1')
})

test('marketService getSpotPrice and compareZonesToMarket', async () => {
  const snapshots = []
  const service = createMarketService({
    client: {
      async getSpotPrice({ asset }) {
        return {
          asset: asset.toUpperCase(),
          quote: 'USDT',
          symbol: `${asset.toUpperCase()}USDT`,
          price: 0.82,
          source: 'binance_public',
          fetchedAt: '2026-11-22T21:30:00.000Z',
        }
      },
      async getKlines({ limit }) {
        return Array.from({ length: Math.min(limit, 3) }, (_, i) => ({
          openTime: i,
          open: 0.8,
          high: 0.84,
          low: 0.79,
          close: 0.8 + i * 0.01,
          volume: 1000,
        }))
      },
      async get24hTicker() {
        return {
          symbol: 'XRPUSDT',
          lastPrice: 0.82,
          priceChangePercent: -1.2,
          highPrice: 0.85,
          lowPrice: 0.8,
          volume: 1e6,
          quoteVolume: 8e5,
          fetchedAt: '2026-11-22T21:30:00.000Z',
        }
      },
    },
    snapshots: {
      async create(spot) {
        const snapshot = { ...spot, id: 'snap-1', createdAt: spot.fetchedAt }
        snapshots.push(snapshot)
        return snapshot
      },
    },
    analyses: {
      async create(document) {
        return document
      },
      async getById(id) {
        assert.equal(id, 'a1')
        return {
          id: 'a1',
          asset: 'XRP',
          priceZones: [{ kind: 'support', low: 0.795, high: 0.86 }],
        }
      },
      async listByAsset() {
        return []
      },
    },
  })

  const priced = await service.getSpotPrice({ asset: 'XRP', persist: true })
  assert.equal(priced.spot.price, 0.82)
  assert.equal(priced.snapshotId, 'snap-1')
  assert.equal(snapshots.length, 1)

  const compared = await service.compareZonesToMarket({
    asset: 'XRP',
    analysisId: 'a1',
    interval: '1d',
    range: '6M',
  })
  assert.equal(compared.zones[0].position, 'inside')
  assert.equal(compared.summary.insideKinds[0], 'support')
  assert.equal(compared.series.interval, '1d')
  assert.equal(compared.series.range, '6M')
  assert.ok(compared.series.candles[0].open !== undefined)
  assert.equal(compared.ticker24h?.priceChangePercent, -1.2)
  assert.equal(compared.trends.length, 4)
})
