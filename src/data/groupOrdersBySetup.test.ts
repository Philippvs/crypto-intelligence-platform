import { describe, expect, it } from 'vitest'

import { groupOrdersBySetup } from './groupOrdersBySetup'
import type { PaperOrder } from './paperTradingSchemas'

function order(id: string, limitPrice: string, extra: Partial<PaperOrder> = {}): PaperOrder {
  return {
    id,
    symbol: 'BTC/USDT',
    side: 'BUY',
    type: 'LIMIT',
    limitPrice,
    quantity: '1',
    status: 'OPEN',
    createdAt: '2026-12-01T00:00:00.000Z',
    ...extra,
  }
}

const bracket = { id: 'b1', setupId: 's1' }

describe('groupOrdersBySetup', () => {
  it('lists the orders of a trade from highest to lowest price', () => {
    const groups = groupOrdersBySetup(
      [
        order('stop', '90', { bracketId: 'b1', role: 'STOP' }),
        order('buy', '100', { bracketId: 'b1', role: 'ENTRY' }),
        order('tp', '1200', { bracketId: 'b1', role: 'TAKE_PROFIT' }),
      ],
      [bracket],
    )
    expect(groups.setups).toHaveLength(1)
    expect(groups.setups[0]?.trades[0]?.orders.map((row) => row.id)).toEqual(['tp', 'buy', 'stop'])
    expect(groups.manual).toEqual([])
  })

  it('keeps several trades of one setup together but separate', () => {
    const { setups } = groupOrdersBySetup(
      [
        order('a', '1', { bracketId: 'b1' }),
        order('x', '1', { bracketId: 'b2' }),
        order('b', '1', { bracketId: 'b3' }),
      ],
      [bracket, { id: 'b2', setupId: 's2' }, { id: 'b3', setupId: 's1' }],
    )
    expect(setups.map((group) => group.trades.map((trade) => trade.bracketId))).toEqual([
      ['b1', 'b3'],
      ['b2'],
    ])
  })

  it('never drops orders: manual and unknown trades stay visible', () => {
    const groups = groupOrdersBySetup([order('m', '1'), order('u', '1', { bracketId: 'gone' })], [])
    expect(groups.manual.map((row) => row.id)).toEqual(['m'])
    expect(groups.setups[0]?.trades[0]).toMatchObject({ bracketId: 'gone', bracket: null })
  })
})
