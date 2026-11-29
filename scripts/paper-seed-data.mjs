/** Stable paper-trading seed ids/values (asserted by e2e/paper-trading.spec.ts). */
export const PAPER_SEED = Object.freeze({
  exchangeId: 'seed-exchange-paper',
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
  availableCash: '8350',
  reservedCash: '600.6',
  positionQty: '0.5',
  snapshotId: 'seed-snapshot-init',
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
