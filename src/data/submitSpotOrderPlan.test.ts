import { describe, expect, it, vi } from 'vitest'

import type { SpotOrderPlanOk } from './buildSpotOrderPlan'
import type { ExchangeDocument } from './exchangeSchemas'
import { submitSpotOrderPlan } from './submitSpotOrderPlan'
import { validateOkxSpotPreview } from './validateOkxSpotPreview'

const paperExchange: ExchangeDocument = {
  id: 'ex-paper',
  label: 'Paper',
  venue: 'paper',
  mode: 'simulated',
  quoteCurrency: 'USDT',
  createdAt: '2026-01-01T00:00:00.000Z',
}

const okxExchange: ExchangeDocument = {
  id: 'ex-okx',
  label: 'OKX',
  venue: 'okx',
  mode: 'preview',
  quoteCurrency: 'USDT',
  createdAt: '2026-01-01T00:00:00.000Z',
}

const plan: SpotOrderPlanOk = {
  ok: true,
  mode: 'preview',
  market: 'spot',
  instrumentHint: 'BTC/USDT',
  quoteCurrency: 'USDT',
  quoteAmount: 300,
  ladderCount: 3,
  entryLow: 100,
  entryHigh: 110,
  entries: [
    { side: 'buy', ordType: 'limit', px: 110, sz: 0.1, quote: 100 },
    { side: 'buy', ordType: 'limit', px: 105, sz: 0.1, quote: 100 },
    { side: 'buy', ordType: 'limit', px: 100, sz: 0.1, quote: 100 },
  ],
  totalBase: 0.3,
  stop: {
    side: 'sell',
    ordType: 'stop-market',
    triggerPx: 95,
    sz: 0.3,
    rule: 'from_setup',
  },
  takeProfits: [{ side: 'sell', ordType: 'limit', px: 120, sz: 0.15 }],
  warnings: [],
}

describe('submitSpotOrderPlan', () => {
  it('routes paper to placePaperBracket after ensuring account', async () => {
    const ensurePaperAccount = vi.fn().mockResolvedValue({ created: false })
    const placePaperBracket = vi.fn().mockResolvedValue({ id: 'bracket-1' })

    const result = await submitSpotOrderPlan(
      {
        userId: 'user-1',
        exchange: paperExchange,
        setup: { id: 'setup-1', revision: 2, asset: 'BTC', direction: 'long' },
        plan,
      },
      { ensurePaperAccount, placePaperBracket },
    )

    expect(ensurePaperAccount).toHaveBeenCalledOnce()
    expect(placePaperBracket).toHaveBeenCalledWith({
      exchangeId: 'ex-paper',
      setupId: 'setup-1',
      setupRevision: 2,
      asset: 'BTC',
      quoteCurrency: 'USDT',
      direction: 'long',
      plan,
    })
    expect(result).toEqual({ status: 'accepted', bracketId: 'bracket-1' })
  })

  it('returns unsupported for okx without calling network', async () => {
    const ensurePaperAccount = vi.fn()
    const placePaperBracket = vi.fn()

    const result = await submitSpotOrderPlan(
      {
        userId: 'user-1',
        exchange: okxExchange,
        setup: { id: 'setup-1', revision: 0, asset: 'BTC', direction: 'long' },
        plan,
      },
      { ensurePaperAccount, placePaperBracket },
    )

    expect(result).toEqual({ status: 'unsupported', reason: 'okx_preview_only' })
    expect(ensurePaperAccount).not.toHaveBeenCalled()
    expect(placePaperBracket).not.toHaveBeenCalled()
    // Preview may annotate the plan; it must never open a place path.
    expect(validateOkxSpotPreview({ plan }).executionReady).toBe(false)
  })
})
