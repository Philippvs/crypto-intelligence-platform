/** Stable paper-trading seed ids/values (asserted by e2e/paper-trading.spec.ts). */
export const PAPER_SEED = Object.freeze({
  exchangeId: 'seed-exchange-paper',
  exchangeLabel: 'Demo Paper',
  accountId: 'default',
  openOrderId: 'seed-order-open-btc',
  filledOrderId: 'seed-order-filled-eth',
  fillId: 'seed-fill-eth-1',
  positionSymbol: 'ETH/USDT',
  openOrderSymbol: 'BTC/USDT',
  openOrderQty: '0.01',
  openOrderPrice: '60000',
  filledQty: '0.5',
  filledPrice: '3000',
  filledPriceText: '3,000',
  availableCash: '8350',
  availableCashText: '8,350.00',
  reservedCash: '600.6',
  positionQty: '0.5',
  snapshotId: 'seed-snapshot-init',
})

/** Preview OKX link for demo — used by paper-trading exchange switcher e2e. */
export const DEMO_OKX_SEED = Object.freeze({
  exchangeId: 'seed-exchange-okx',
  exchangeLabel: 'Demo OKX',
})

/**
 * Second-user ledger for cross-user isolation e2e.
 * Markers must not collide with PAPER_SEED (cash, symbols, exchange label).
 */
export const OTHER_PAPER_SEED = Object.freeze({
  exchangeId: 'seed-exchange-paper-other',
  exchangeLabel: 'Other Paper Desk',
  accountId: 'default',
  openOrderId: 'seed-order-open-sol-other',
  filledOrderId: 'seed-order-filled-xrp-other',
  fillId: 'seed-fill-xrp-other-1',
  positionSymbol: 'XRP/USDT',
  openOrderSymbol: 'SOL/USDT',
  openOrderQty: '3',
  openOrderPrice: '140',
  filledQty: '200',
  filledPrice: '0.55',
  availableCash: '4242',
  availableCashText: '4,242.00',
  reservedCash: '420.42',
  positionQty: '200',
  snapshotId: 'seed-snapshot-other-init',
})

export const PAPER_COLLECTIONS = Object.freeze([
  'paperAccounts',
  'paperOrders',
  'paperFills',
  'paperPositions',
  'paperSnapshots',
  'paperPositionCycles',
  'paperMarketSync',
  'paperBrackets',
])
