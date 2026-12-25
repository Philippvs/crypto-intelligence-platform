import { describe, expect, it } from 'vitest'

import type { ExchangeDocument } from './exchangeSchemas'
import { filterByPaperExchange, pickExchange } from './paperExchangeScope'

const base = { label: 'x', quoteCurrency: 'USDT' }
const okx: ExchangeDocument = {
  ...base,
  id: 'okx',
  venue: 'okx',
  mode: 'preview',
  createdAt: '2026-01-01',
}
const oldPaper: ExchangeDocument = {
  ...base,
  id: 'old',
  venue: 'paper',
  mode: 'simulated',
  createdAt: '2026-02-01',
}
const newPaper: ExchangeDocument = { ...oldPaper, id: 'new', createdAt: '2026-03-01' }
const exchanges = [newPaper, oldPaper, okx]

describe('pickExchange', () => {
  it('uses the requested exchange, else the oldest Paper one, else any', () => {
    expect(pickExchange(exchanges, 'okx')?.id).toBe('okx')
    expect(pickExchange(exchanges, undefined)?.id).toBe('old')
    expect(pickExchange(exchanges, 'deleted')?.id).toBe('old')
    expect(pickExchange([okx], undefined)?.id).toBe('okx')
    expect(pickExchange([], undefined)).toBeNull()
  })
})

describe('filterByPaperExchange', () => {
  const rows = [
    { id: 'mine', exchangeId: 'new' },
    { id: 'legacy' },
    { id: 'orphan', exchangeId: 'deleted' },
    { id: 'legacy-setup', bracketId: 'b1' },
  ]
  const brackets = [{ id: 'b1', exchangeId: 'new' }]
  const idsFor = (id: string) =>
    filterByPaperExchange(rows, id, exchanges, brackets).map((row) => row.id)

  it('shows every row under exactly one Paper exchange', () => {
    expect(idsFor('new')).toEqual(['mine', 'legacy-setup'])
    expect(idsFor('old')).toEqual(['legacy', 'orphan'])
  })

  it('shows nothing for a preview exchange', () => {
    expect(idsFor('okx')).toEqual([])
  })
})
