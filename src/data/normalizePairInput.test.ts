import { describe, expect, it } from 'vitest'

import { normalizePairInput } from './normalizePairInput'

describe('normalizePairInput', () => {
  it.each(['link', ' LINK ', 'LINKUSDT', 'link/usdt', 'link-usdt'])('accepts %s', (input) => {
    expect(normalizePairInput(input)).toBe('LINK/USDT')
  })

  it.each(['', '/', 'USDT', 'LINK/BTC', 'LI$NK'])('rejects "%s"', (input) => {
    expect(normalizePairInput(input)).toBeNull()
  })
})
