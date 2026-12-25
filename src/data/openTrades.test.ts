import { describe, expect, it } from 'vitest'

import { listOpenTrades } from './openTrades'

type Order = Parameters<typeof listOpenTrades>[1][number]
type Bracket = NonNullable<Parameters<typeof listOpenTrades>[2]>[number]

const order = (patch: Partial<Order>): Order => ({
  symbol: 'BTC/USDT',
  side: 'BUY',
  status: 'OPEN',
  limitPrice: '100',
  quantity: '1',
  ...patch,
})
const bracket = (patch: Partial<Bracket>): Bracket => ({
  id: 'b1',
  setupId: 's1',
  asset: 'BTC',
  entryLow: '90',
  entryHigh: '100',
  filledBase: '0',
  exitedBase: '0',
  createdAt: '2026-01-01T00:00:00.000Z',
  ...patch,
})
const position = (quantity: string) => ({
  symbol: 'BTC/USDT',
  quantity,
  averageEntryPrice: '95',
})

describe('listOpenTrades', () => {
  it('lists the live levels and the average entry of a trade', () => {
    const inTrade = { bracketId: 'b1' }
    const trades = listOpenTrades(
      'BTC',
      [
        order({ ...inTrade, role: 'ENTRY', status: 'FILLED', limitPrice: '100', quantity: '1' }),
        order({ ...inTrade, role: 'ENTRY', status: 'FILLED', limitPrice: '92', quantity: '3' }),
        order({ ...inTrade, role: 'ENTRY', limitPrice: '90' }),
        order({ ...inTrade, role: 'ENTRY', status: 'CANCELLED', limitPrice: '88' }),
        order({ ...inTrade, role: 'TAKE_PROFIT', side: 'SELL', limitPrice: '120' }),
        order({
          ...inTrade,
          role: 'STOP',
          side: 'SELL',
          status: 'CONDITIONAL',
          limitPrice: '79',
          triggerPrice: '80',
        }),
      ],
      [bracket({ filledBase: '4' })],
      [position('4')],
    )
    expect(trades).toEqual([
      {
        id: 'b1',
        name: 'Trade 1',
        shortName: 'T1',
        state: 'in position · 1 buy open',
        levels: [
          { kind: 'takeProfit', price: 120 },
          { kind: 'entry', price: 94 },
          { kind: 'buy', price: 90 },
          { kind: 'stop', price: 80 },
        ],
      },
    ])
  })

  it('numbers trades from oldest to newest and skips other coins', () => {
    const trades = listOpenTrades(
      'BTC',
      [
        order({ bracketId: 'new', role: 'ENTRY' }),
        order({ bracketId: 'old', role: 'ENTRY' }),
        order({ bracketId: 'eth', role: 'ENTRY', symbol: 'ETH/USDT' }),
      ],
      [
        bracket({ id: 'new', createdAt: '2026-02-01T00:00:00.000Z' }),
        bracket({ id: 'old' }),
        bracket({ id: 'eth', asset: 'ETH' }),
      ],
      [],
    )
    expect(trades.map((trade) => [trade.id, trade.name])).toEqual([
      ['old', 'Trade 1'],
      ['new', 'Trade 2'],
    ])
  })

  it('puts orders without a setup under one manual entry', () => {
    const orders = [order({}), order({}), order({ side: 'SELL', limitPrice: '130' })]
    expect(listOpenTrades('BTC', orders, [], [])).toEqual([
      {
        id: 'manual',
        name: 'Manual orders',
        shortName: 'M',
        state: '',
        levels: [
          { kind: 'sell', price: 130 },
          { kind: 'buy', price: 100 },
        ],
      },
    ])
  })

  it('shows a manual position only for coins not held by setup trades', () => {
    const held = [bracket({ filledBase: '0.3', exitedBase: '0.1' })]
    const filled = [order({ bracketId: 'b1', role: 'ENTRY', status: 'FILLED', limitPrice: '100' })]
    expect(listOpenTrades('BTC', filled, held, [position('0.2')])).toHaveLength(1)
    expect(listOpenTrades('BTC', filled, held, [position('1.2')])[1]).toMatchObject({
      id: 'manual',
      name: 'Manual trade',
      state: 'in position',
      levels: [{ kind: 'averageEntry', price: 95 }],
    })
  })

  it('still offers open orders when the trade details are missing', () => {
    const trades = listOpenTrades('BTC', [order({ bracketId: 'b1', role: 'ENTRY' })], null, [
      position('1'),
    ])
    expect(trades).toEqual([
      {
        id: 'b1',
        name: 'Trade 1',
        shortName: 'T1',
        state: '',
        levels: [{ kind: 'buy', price: 100 }],
      },
    ])
  })

  it('is empty without open trades', () => {
    expect(listOpenTrades('BTC', [order({ status: 'FILLED' })], [], [position('0')])).toEqual([])
  })
})
