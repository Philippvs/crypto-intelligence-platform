import { describe, expect, it } from 'vitest'

import { paperHoldingsFor } from './paperHoldings'
import type { PaperOrder, PaperPosition } from './paperTradingSchemas'

const order = (extra: Partial<PaperOrder>): PaperOrder => ({
  id: 'o',
  symbol: 'BTC/USDT',
  side: 'BUY',
  type: 'LIMIT',
  limitPrice: '100',
  quantity: '1',
  status: 'OPEN',
  createdAt: '2026-12-01T00:00:00.000Z',
  ...extra,
})
const position = (symbol: string, quantity: string): PaperPosition => ({
  symbol,
  quantity,
  reservedQuantity: '0',
  averageEntryPrice: '1',
  currentPrice: '1',
  marketValue: '1',
  realizedPnl: '0',
  unrealizedPnl: '0',
  priceUpdatedAt: null,
  valuationStale: false,
  updatedAt: '',
})

describe('paperHoldingsFor', () => {
  it('collects the open position and orders of one coin', () => {
    const holdings = paperHoldingsFor(
      'BTC',
      [position('ETH/USDT', '1'), position('BTC/USDT', '2')],
      [
        order({ limitPrice: '90' }),
        order({ limitPrice: '100' }),
        order({ status: 'FILLED' }),
        order({ symbol: 'ETH/USDT' }),
        order({ side: 'SELL', role: 'TAKE_PROFIT', status: 'CONDITIONAL', limitPrice: '150' }),
        order({ side: 'SELL', role: 'STOP', status: 'CONDITIONAL', triggerPrice: '80' }),
      ],
    )
    expect(holdings.position?.symbol).toBe('BTC/USDT')
    expect(holdings).toMatchObject({ buys: [100, 90], sells: [150], stops: [80] })
  })

  it('ignores closed positions', () => {
    expect(paperHoldingsFor('BTC', [position('BTC/USDT', '0')], []).position).toBeNull()
  })
})
