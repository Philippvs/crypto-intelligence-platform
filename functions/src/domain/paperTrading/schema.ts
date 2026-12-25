import * as v from 'valibot'

export const PAPER_ACCOUNT_ID = 'default' as const
export const PAPER_INITIAL_CAPITAL = '10000' as const
export const PAPER_DEFAULT_CURRENCY = 'USDT' as const
/** Configurable placeholder fee — not an exchange-advertised rate. */
export const PAPER_DEFAULT_FEE_RATE = '0.001' as const
export const PAPER_TIMEFRAME = '15m' as const
export const PAPER_EXECUTION_MODEL = 'CONSERVATIVE' as const

export const DEFAULT_ALLOWED_PAIRS = ['BTC/USDT', 'ETH/USDT', 'XRP/USDT', 'SOL/USDT'] as const

export const paperAccountStatusSchema = v.picklist(['ACTIVE', 'ARCHIVED'] as const)
export type PaperAccountStatus = v.InferOutput<typeof paperAccountStatusSchema>

export const paperOrderSideSchema = v.picklist(['BUY', 'SELL'] as const)
export type PaperOrderSide = v.InferOutput<typeof paperOrderSideSchema>

export const paperOrderStatusSchema = v.picklist([
  'OPEN',
  'FILLED',
  'CANCELLED',
  'CONDITIONAL',
] as const)
export type PaperOrderStatus = v.InferOutput<typeof paperOrderStatusSchema>

export const paperOrderTypeSchema = v.picklist(['LIMIT', 'STOP_MARKET'] as const)
export type PaperOrderType = v.InferOutput<typeof paperOrderTypeSchema>

export const paperOrderRoleSchema = v.picklist(['ENTRY', 'STOP', 'TAKE_PROFIT'] as const)
export type PaperOrderRole = v.InferOutput<typeof paperOrderRoleSchema>

const decimalStringSchema = v.pipe(
  v.string(),
  v.check((value) => {
    try {
      const n = Number(value)
      return Number.isFinite(n)
    } catch {
      return false
    }
  }, 'must be a decimal string'),
)

const positiveDecimalStringSchema = v.pipe(
  decimalStringSchema,
  v.check((value) => Number(value) > 0, 'must be greater than zero'),
)

export const tradingPairSchema = v.pipe(
  v.string(),
  v.transform((value) => value.trim().toUpperCase()),
  v.check((value) => /^[A-Z0-9]+\/[A-Z0-9]+$/.test(value), 'pair must look like BASE/QUOTE'),
)

export type TradingPair = v.InferOutput<typeof tradingPairSchema>

export type PaperRefreshLock = {
  refreshId: string
  lockedAt: string
  expiresAt: string
}

export type PaperAccount = {
  id: typeof PAPER_ACCOUNT_ID
  name: string
  currency: string
  initialCapital: string
  availableCash: string
  reservedCash: string
  feeRate: string
  /** Pairs offered for new orders; every traded pair is added automatically. */
  allowedPairs: string[]
  marketDataExchange: 'binance'
  status: PaperAccountStatus
  refreshLock: PaperRefreshLock | null
  lastSuccessfulRefreshAt: string | null
  createdAt: string
  updatedAt: string
}

export function isRefreshLockActive(account: PaperAccount, nowMs: number): boolean {
  return account.refreshLock !== null && Date.parse(account.refreshLock.expiresAt) > nowMs
}

export type PaperPortfolioSnapshot = {
  id: string
  refreshId: string | null
  timestamp: string
  cash: string
  reservedCash: string
  investedValue: string
  portfolioValue: string
  realizedPnl: string
  unrealizedPnl: string
  totalPnl: string
  totalReturnPercentage: string
}

export type PaperOrder = {
  id: string
  symbol: string
  side: PaperOrderSide
  type: PaperOrderType
  limitPrice: string
  quantity: string
  status: PaperOrderStatus
  /** Paper exchange link under users/{uid}/exchanges — scopes desk lists. */
  exchangeId?: string
  triggerPrice?: string
  bracketId?: string
  ocoGroupId?: string
  role?: PaperOrderRole
  note?: string
  strategyId?: string
  reservedCash?: string
  reservedQuantity?: string
  /** Earliest 15m candle openTime (ms) when this exit quantity may execute. */
  exitEligibleAfterOpenTime?: number
  createdAt: string
  filledAt?: string
  cancelledAt?: string
  fillId?: string
}

export type PaperFill = {
  id: string
  orderId: string
  symbol: string
  side: PaperOrderSide
  price: string
  quantity: string
  notional: string
  fee: string
  candleTimestamp: string
  executedAt: string
  executionModel: typeof PAPER_EXECUTION_MODEL
  refreshId: string
  /** Copied from the filled order so trades filter by account. */
  exchangeId?: string
}

export type PaperPosition = {
  symbol: string
  quantity: string
  reservedQuantity: string
  averageEntryPrice: string
  currentPrice: string
  marketValue: string
  realizedPnl: string
  unrealizedPnl: string
  priceUpdatedAt: string | null
  valuationStale: boolean
  updatedAt: string
}

export type PaperPositionCycle = {
  id: string
  symbol: string
  status: 'OPEN' | 'CLOSED'
  openedAt: string
  closedAt?: string
  realizedPnl: string
  totalBuyFees: string
  totalSellFees: string
  netPnl: string
}

export type PaperMarketSync = {
  symbol: string
  timeframe: typeof PAPER_TIMEFRAME
  lastProcessedCandleAt: number | null
  lastSuccessfulSyncAt: string | null
}

export const createPaperOrderInputSchema = v.object({
  exchangeId: v.pipe(
    v.string(),
    v.transform((value) => value.trim()),
    v.minLength(1, 'exchangeId is required'),
  ),
  symbol: tradingPairSchema,
  side: paperOrderSideSchema,
  limitPrice: positiveDecimalStringSchema,
  quantity: positiveDecimalStringSchema,
  note: v.optional(
    v.pipe(
      v.string(),
      v.transform((value) => value.trim()),
      v.maxLength(280),
    ),
  ),
  strategyId: v.optional(
    v.pipe(
      v.string(),
      v.transform((value) => value.trim()),
      v.maxLength(64),
    ),
  ),
})

export type CreatePaperOrderInput = v.InferOutput<typeof createPaperOrderInputSchema>

export const updatePaperSettingsInputSchema = v.object({
  feeRate: v.optional(positiveDecimalStringSchema),
  allowedPairs: v.optional(v.pipe(v.array(tradingPairSchema), v.minLength(1))),
})

export type UpdatePaperSettingsInput = v.InferOutput<typeof updatePaperSettingsInputSchema>

export function parseCreatePaperOrderInput(raw: unknown): CreatePaperOrderInput {
  return v.parse(createPaperOrderInputSchema, raw)
}

export function parseUpdatePaperSettingsInput(raw: unknown): UpdatePaperSettingsInput {
  return v.parse(updatePaperSettingsInputSchema, raw)
}

export function symbolIdFromPair(symbol: string): string {
  return symbol.trim().toUpperCase().replace('/', '_')
}

export function pairFromSymbolId(symbolId: string): string {
  const parts = symbolId.split('_')
  if (parts.length < 2) return symbolId
  const quote = parts[parts.length - 1]
  const base = parts.slice(0, -1).join('_')
  return `${base}/${quote}`
}

export function buildInitialAccount(nowIso: string): PaperAccount {
  return {
    id: PAPER_ACCOUNT_ID,
    name: 'Paper Trading',
    currency: PAPER_DEFAULT_CURRENCY,
    initialCapital: PAPER_INITIAL_CAPITAL,
    availableCash: PAPER_INITIAL_CAPITAL,
    reservedCash: '0',
    feeRate: PAPER_DEFAULT_FEE_RATE,
    allowedPairs: [...DEFAULT_ALLOWED_PAIRS],
    marketDataExchange: 'binance',
    status: 'ACTIVE',
    refreshLock: null,
    lastSuccessfulRefreshAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  }
}

export function buildInitialSnapshot(nowIso: string): PaperPortfolioSnapshot {
  return {
    id: `snapshot_init_${nowIso}`,
    refreshId: null,
    timestamp: nowIso,
    cash: PAPER_INITIAL_CAPITAL,
    reservedCash: '0',
    investedValue: '0',
    portfolioValue: PAPER_INITIAL_CAPITAL,
    realizedPnl: '0',
    unrealizedPnl: '0',
    totalPnl: '0',
    totalReturnPercentage: '0',
  }
}
