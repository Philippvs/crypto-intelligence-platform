import { describe, expect, it } from 'vitest'

import { findRelatedTrades, hasRelatedTrade, listActiveSetupTrades } from './setupTrades'

const bracket = {
  id: 'b1',
  setupId: 's1',
  asset: 'BTC',
  entryLow: '100',
  entryHigh: '110',
  filledBase: '0',
  exitedBase: '0',
}
const openEntry = { bracketId: 'b1', role: 'ENTRY', status: 'OPEN' } as const

describe('listActiveSetupTrades', () => {
  it('counts open buys per bracket', () => {
    const trades = listActiveSetupTrades(
      [bracket],
      [openEntry, openEntry, { ...openEntry, status: 'FILLED' }, { ...openEntry, bracketId: 'x' }],
    )
    expect(trades).toEqual([
      {
        bracketId: 'b1',
        setupId: 's1',
        asset: 'BTC',
        entryLow: 100,
        entryHigh: 110,
        openBuys: 2,
        inPosition: false,
      },
    ])
  })

  it('keeps a filled position without open buys', () => {
    const [trade] = listActiveSetupTrades([{ ...bracket, filledBase: '1', exitedBase: '0.4' }], [])
    expect(trade).toMatchObject({ openBuys: 0, inPosition: true })
  })

  it('drops cancelled and fully exited trades', () => {
    const cancelled = { ...openEntry, status: 'CANCELLED' } as const
    expect(listActiveSetupTrades([bracket], [cancelled])).toEqual([])
    expect(listActiveSetupTrades([{ ...bracket, filledBase: '1', exitedBase: '1' }], [])).toEqual(
      [],
    )
  })
})

describe('findRelatedTrades', () => {
  const trades = listActiveSetupTrades([bracket], [openEntry])
  const other = {
    id: 's2',
    asset: 'btc',
    direction: 'long',
    entryLow: 110,
    entryHigh: 120,
  } as const

  it('separates own trades from overlapping ones', () => {
    expect(findRelatedTrades({ ...other, id: 's1' }, trades)).toEqual({ own: trades, similar: [] })
    expect(findRelatedTrades(other, trades)).toEqual({ own: [], similar: trades })
  })

  it('ignores other assets, separate zones and shorts', () => {
    const none = { own: [], similar: [] }
    expect(findRelatedTrades({ ...other, asset: 'ETH' }, trades)).toEqual(none)
    expect(findRelatedTrades({ ...other, entryLow: 111 }, trades)).toEqual(none)
    expect(findRelatedTrades({ ...other, direction: 'short' }, trades)).toEqual(none)
  })
})

describe('hasRelatedTrade', () => {
  const trades = listActiveSetupTrades([bracket], [openEntry])
  const setup = {
    id: 's2',
    asset: 'BTC',
    direction: 'long',
    entryLow: 105,
    entryHigh: 120,
  } as const

  it('matches setups with their own trade or a similar one', () => {
    expect(hasRelatedTrade({ ...setup, id: 's1' }, trades)).toBe(true)
    expect(hasRelatedTrade(setup, trades)).toBe(true)
  })

  it('keeps setups that only share the coin', () => {
    expect(hasRelatedTrade({ ...setup, entryLow: 111 }, trades)).toBe(false)
    expect(hasRelatedTrade({ ...setup, direction: 'short' }, trades)).toBe(false)
    expect(hasRelatedTrade({ ...setup, asset: 'ETH' }, trades)).toBe(false)
  })
})
