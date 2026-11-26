import type { CapabilityKnowledge } from './exchangeCompatibility'

export type SpotOrderCapabilities = {
  limitBuy: CapabilityKnowledge
  limitSell: CapabilityKnowledge
  conditionalStopMarket: CapabilityKnowledge
  oco: CapabilityKnowledge
  ocoTakeProfitLimitAfterTrigger: CapabilityKnowledge
  ocoStopLossMarket: CapabilityKnowledge
  multipleIndependentOcoOrders: CapabilityKnowledge
  sharedInventoryAcrossMultipleOco: CapabilityKnowledge
  attachedSplitTakeProfitsWithStopLossSpot: CapabilityKnowledge
  attachedTpLimitKindSpot: CapabilityKnowledge
}

/** Static OKX Spot snapshot from docs/superpowers/research/okx-spot-order-capabilities.md */
export const okxSpotCapabilities: SpotOrderCapabilities = {
  limitBuy: 'documented',
  limitSell: 'documented',
  conditionalStopMarket: 'unverified',
  oco: 'documented',
  ocoTakeProfitLimitAfterTrigger: 'documented',
  ocoStopLossMarket: 'documented',
  multipleIndependentOcoOrders: 'documented',
  sharedInventoryAcrossMultipleOco: 'unverified',
  attachedSplitTakeProfitsWithStopLossSpot: 'unsupported',
  attachedTpLimitKindSpot: 'unsupported',
}

/** Paper simulation capabilities — never reuse as OKX snapshot. */
export const paperSpotCapabilities: SpotOrderCapabilities = {
  limitBuy: 'documented',
  limitSell: 'documented',
  conditionalStopMarket: 'documented',
  oco: 'documented',
  ocoTakeProfitLimitAfterTrigger: 'documented',
  ocoStopLossMarket: 'documented',
  multipleIndependentOcoOrders: 'unverified',
  sharedInventoryAcrossMultipleOco: 'documented',
  attachedSplitTakeProfitsWithStopLossSpot: 'unsupported',
  attachedTpLimitKindSpot: 'unsupported',
}
