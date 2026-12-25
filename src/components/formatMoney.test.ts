import { describe, expect, it } from 'vitest'

import { formatMoney, formatSignedMoney } from './formatMoney'

describe('formatMoney', () => {
  it('rounds long ledger decimals and groups thousands', () => {
    expect(formatMoney('8149.7999999999999754755')).toBe('8,149.80')
    expect(formatMoney('-0.0000001')).toBe('0.00')
    expect(formatMoney('nope')).toBe('—')
  })

  it('adds a plus sign to gains only', () => {
    expect(formatSignedMoney(450.6)).toBe('+450.60')
    expect(formatSignedMoney(-3)).toBe('-3.00')
    expect(formatSignedMoney(0)).toBe('0.00')
  })
})
