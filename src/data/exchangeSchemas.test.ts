import { describe, expect, it } from 'vitest'

import {
  parseCreateExchangeInput,
  parseExchangeDocument,
  type ExchangeDocument,
} from './exchangeSchemas'

const baseFields = {
  id: 'ex-1',
  label: 'My exchange',
  quoteCurrency: 'USDT',
  createdAt: '2026-01-01T00:00:00.000Z',
}

describe('parseExchangeDocument', () => {
  it('accepts okx with preview mode', () => {
    const doc = parseExchangeDocument(baseFields.id, {
      ...baseFields,
      venue: 'okx',
      mode: 'preview',
    })
    expect(doc).toEqual({
      ...baseFields,
      venue: 'okx',
      mode: 'preview',
    } satisfies ExchangeDocument)
  })

  it('accepts paper with simulated mode', () => {
    const doc = parseExchangeDocument(baseFields.id, {
      ...baseFields,
      venue: 'paper',
      mode: 'simulated',
    })
    expect(doc).toEqual({
      ...baseFields,
      venue: 'paper',
      mode: 'simulated',
    } satisfies ExchangeDocument)
  })

  it('rejects paper with preview mode', () => {
    expect(
      parseExchangeDocument(baseFields.id, {
        ...baseFields,
        venue: 'paper',
        mode: 'preview',
      }),
    ).toBeNull()
  })

  it('rejects okx with simulated mode', () => {
    expect(
      parseExchangeDocument(baseFields.id, {
        ...baseFields,
        venue: 'okx',
        mode: 'simulated',
      }),
    ).toBeNull()
  })
})

describe('parseCreateExchangeInput', () => {
  it('accepts paper venue', () => {
    expect(parseCreateExchangeInput({ venue: 'paper', label: 'Paper spot' })).toEqual({
      venue: 'paper',
      label: 'Paper spot',
      quoteCurrency: 'USDT',
    })
  })
})
