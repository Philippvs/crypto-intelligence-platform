import { describe, expect, it } from 'vitest'

import { knowledgeToCompatibility } from './exchangeCompatibility'
import { okxSpotCapabilities, paperSpotCapabilities } from './spotOrderCapabilities'

describe('spotOrderCapabilities', () => {
  it('okx marks shared inventory across multiple OCO as unverified', () => {
    expect(okxSpotCapabilities.sharedInventoryAcrossMultipleOco).toBe('unverified')
  })

  it('okx attached split TP+SL spot is unsupported', () => {
    expect(okxSpotCapabilities.attachedSplitTakeProfitsWithStopLossSpot).toBe('unsupported')
  })

  it('okx attached TP limit kind spot is unsupported', () => {
    expect(okxSpotCapabilities.attachedTpLimitKindSpot).toBe('unsupported')
  })

  it('okx documents limit buy/sell and standalone oco params', () => {
    expect(okxSpotCapabilities.limitBuy).toBe('documented')
    expect(okxSpotCapabilities.limitSell).toBe('documented')
    expect(okxSpotCapabilities.oco).toBe('documented')
    expect(okxSpotCapabilities.ocoTakeProfitLimitAfterTrigger).toBe('documented')
    expect(okxSpotCapabilities.ocoStopLossMarket).toBe('documented')
    expect(okxSpotCapabilities.multipleIndependentOcoOrders).toBe('documented')
  })

  it('okx conditional stop-market Paper-shaped leg is unverified', () => {
    expect(okxSpotCapabilities.conditionalStopMarket).toBe('unverified')
  })

  it('paper and okx capability objects are not the same reference', () => {
    expect(paperSpotCapabilities).not.toBe(okxSpotCapabilities)
    expect(paperSpotCapabilities.sharedInventoryAcrossMultipleOco).not.toBe(
      okxSpotCapabilities.sharedInventoryAcrossMultipleOco,
    )
  })

  it('knowledgeToCompatibility maps documented/unsupported/unverified', () => {
    expect(knowledgeToCompatibility('documented')).toBe('DOCUMENTED')
    expect(knowledgeToCompatibility('unsupported')).toBe('UNSUPPORTED')
    expect(knowledgeToCompatibility('unverified')).toBe('UNVERIFIED')
  })
})
