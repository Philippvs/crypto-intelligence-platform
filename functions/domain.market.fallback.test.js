import assert from 'node:assert/strict'
import test from 'node:test'

import { createBinancePublicMarketClient } from './lib/domain/market/client.js'
import { UnknownSymbolError, UnsupportedMarketError } from './lib/domain/market/marketErrors.js'
import { createOkxPublicMarketClient } from './lib/domain/market/okxClient.js'
import { createFallbackMarketClient } from './lib/domain/market/publicMarketClient.js'
import { createResilientFetch } from './lib/domain/market/resilientFetch.js'

const NOW = Date.parse('2026-12-25T12:00:00.000Z')
const CANDLE_MS = 15 * 60 * 1000
const link = { asset: 'LINK', quote: 'USDT' }

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status })
}

function fakeClient(source, klines) {
  return {
    getKlines: async () => klines(),
    getSpotPrice: async () => ({ source }),
    get24hTicker: async () => ({ source }),
  }
}
const fresh = () => [{ openTime: NOW - CANDLE_MS }]
const delisted = () => [{ openTime: NOW - 400 * 24 * 60 * 60 * 1000 }]
const unknown = () => {
  throw new UnknownSymbolError('unknown')
}
const offline = () => {
  throw new Error('network down')
}

async function sourceFor(first, second) {
  const client = createFallbackMarketClient(
    [fakeClient('binance', first), fakeClient('okx', second)],
    () => NOW,
  )
  return (await client.getSpotPrice(link)).source
}

test('fallback uses the first exchange that really trades the pair', async () => {
  assert.equal(await sourceFor(fresh, fresh), 'binance')
  assert.equal(await sourceFor(unknown, fresh), 'okx')
  assert.equal(await sourceFor(delisted, fresh), 'okx')
  assert.equal(await sourceFor(offline, fresh), 'okx')
})

test('fallback separates unsupported pairs from temporary failures', async () => {
  await assert.rejects(() => sourceFor(delisted, unknown), UnsupportedMarketError)
  await assert.rejects(() => sourceFor(unknown, offline), /network down/)
  await assert.rejects(() => sourceFor(offline, unknown), /network down/)
})

test('Binance and OKX report unknown pairs as UnknownSymbolError', async () => {
  const binance = createBinancePublicMarketClient(async () =>
    json({ code: -1121, msg: 'Invalid symbol.' }, 400),
  )
  const okx = createOkxPublicMarketClient(async () => json({ code: '51001', data: [], msg: 'x' }))
  for (const client of [binance, okx]) {
    await assert.rejects(() => client.getSpotPrice(link), UnknownSymbolError)
    await assert.rejects(
      () => client.getKlines({ ...link, interval: '15m', limit: 1 }),
      UnknownSymbolError,
    )
  }
})

/** OKX history-candles: newest first, exclusive bounds, at most 300 rows. */
function fakeOkxFetch(firstOpen) {
  return async (url) => {
    const after = Number(url.searchParams.get('after') ?? NOW + 1)
    const before = Number(url.searchParams.get('before') ?? 0)
    const limit = Number(url.searchParams.get('limit'))
    const data = []
    for (let open = NOW; open >= firstOpen && data.length < limit; open -= CANDLE_MS) {
      if (open < after && open > before) data.push([String(open), '1', '2', '0.5', '1.5', '9'])
    }
    return json({ code: '0', data })
  }
}

test('OKX candles since a time are complete, ascending and page over 300', async () => {
  const client = createOkxPublicMarketClient(fakeOkxFetch(0), () => NOW)
  const since = NOW - 699 * CANDLE_MS
  const all = await client.getKlines({ ...link, interval: '15m', limit: 1000, since })
  assert.deepEqual(
    all.map((candle) => candle.openTime),
    Array.from({ length: 700 }, (_, index) => since + index * CANDLE_MS),
  )

  const capped = await client.getKlines({ ...link, interval: '15m', limit: 400, since })
  assert.equal(capped.length, 400)
  assert.equal(capped[0].openTime, since)
})

test('OKX candles skip the time before a coin was listed', async () => {
  const listedAt = NOW - 100 * CANDLE_MS
  const client = createOkxPublicMarketClient(fakeOkxFetch(listedAt), () => NOW)
  const candles = await client.getKlines({
    ...link,
    interval: '15m',
    limit: 1000,
    since: NOW - 2000 * CANDLE_MS,
  })
  assert.equal(candles[0].openTime, listedAt)
  assert.equal(candles.length, 101)
})

test('OKX latest candles page backwards from now', async () => {
  const client = createOkxPublicMarketClient(fakeOkxFetch(0), () => NOW)
  const candles = await client.getKlines({ ...link, interval: '15m', limit: 500 })
  assert.equal(candles.length, 500)
  assert.equal(candles[499].openTime, NOW)
  assert.equal(candles[0].openTime, NOW - 499 * CANDLE_MS)
})

test('resilient fetch retries temporary failures only', async () => {
  const run = async (responses) => {
    let calls = 0
    const fetchWithRetry = createResilientFetch(
      async () => {
        const next = responses[calls++]
        if (next instanceof Error) throw next
        return json({}, next)
      },
      async () => {},
    )
    const status = await fetchWithRetry('https://example.test').then(
      (response) => response.status,
      (error) => error.message,
    )
    return { status, calls }
  }
  assert.deepEqual(await run([new Error('reset'), 503, 200]), { status: 200, calls: 3 })
  assert.deepEqual(await run([400]), { status: 400, calls: 1 })
  assert.deepEqual(await run([500, 500, new Error('down')]), { status: 'down', calls: 3 })
})
