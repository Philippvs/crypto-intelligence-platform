export type SpotInstrumentSpec = {
  instId: string
  tickSz: string
  lotSz: string
  minSz: string
}

/**
 * Static BTC-USDT Spot fixture for preview/tests only.
 * Not fetched from a live instruments API.
 */
export const btcUsdtSpotFixture: SpotInstrumentSpec = {
  instId: 'BTC-USDT',
  tickSz: '0.1',
  lotSz: '0.00000001',
  minSz: '0.00001',
}
