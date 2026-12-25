import { describe, expect, it } from 'vitest'

import { ordersEndedByClose } from './ordersEndedByClose'

const order = (id: string, extra: object = {}) => ({
  id,
  symbol: 'BTC/USDT',
  side: 'BUY' as const,
  status: 'OPEN' as const,
  ...extra,
})

describe('ordersEndedByClose', () => {
  it('ends the trades that hold the position and all sells, but no other buys', () => {
    const ended = ordersEndedByClose(
      'BTC/USDT',
      [
        order('buy', { bracketId: 'held' }),
        order('stop', { bracketId: 'held', side: 'SELL', status: 'CONDITIONAL' }),
        order('done', { bracketId: 'held', status: 'FILLED' }),
        order('other setup', { bracketId: 'waiting' }),
        order('other setup exit', { bracketId: 'waiting', side: 'SELL', status: 'CONDITIONAL' }),
        order('manual buy'),
        order('manual sell', { side: 'SELL' }),
        order('other coin', { symbol: 'ETH/USDT', side: 'SELL' }),
      ],
      [
        { id: 'held', filledBase: '1', exitedBase: '0' },
        { id: 'waiting', filledBase: '0', exitedBase: '0' },
      ],
    )
    expect(ended.map((row) => row.id)).toEqual(['buy', 'stop', 'manual sell'])
  })
})
