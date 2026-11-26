import assert from 'node:assert/strict'
import test from 'node:test'

import {
  parsePlacePaperBracketInput,
  symbolFromAssetQuote,
} from './lib/domain/paperTrading/brackets.js'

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