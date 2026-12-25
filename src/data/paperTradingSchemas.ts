import * as v from 'valibot'

const decimalString = v.pipe(v.string(), v.minLength(1))

export const paperAccountSchema = v.object({
  id: v.string(),
  name: v.string(),
  currency: v.string(),
  initialCapital: decimalString,
  availableCash: decimalString,
  reservedCash: decimalString,
  feeRate: decimalString,
  allowedPairs: v.array(v.string()),
  marketDataExchange: v.string(),
  status: v.picklist(['ACTIVE', 'ARCHIVED'] as const),
  refreshLock: v.nullable(
    v.object({
      refreshId: v.string(),
      lockedAt: v.string(),
      expiresAt: v.string(),
    }),
  ),
  lastSuccessfulRefreshAt: v.nullable(v.string()),
  createdAt: v.string(),
  updatedAt: v.string(),
})

export type PaperAccount = v.InferOutput<typeof paperAccountSchema>

export const paperOrderSchema = v.object({
  id: v.string(),
  symbol: v.string(),
  side: v.picklist(['BUY', 'SELL'] as const),
  type: v.picklist(['LIMIT', 'STOP_MARKET'] as const),
  limitPrice: decimalString,
  quantity: decimalString,
  status: v.picklist(['OPEN', 'FILLED', 'CANCELLED', 'CONDITIONAL'] as const),
  exchangeId: v.optional(v.string()),
  triggerPrice: v.optional(decimalString),
  bracketId: v.optional(v.string()),
  ocoGroupId: v.optional(v.string()),
  role: v.optional(v.picklist(['ENTRY', 'STOP', 'TAKE_PROFIT'] as const)),
  note: v.optional(v.string()),
  strategyId: v.optional(v.string()),
  reservedCash: v.optional(decimalString),
  reservedQuantity: v.optional(decimalString),
  createdAt: v.string(),
  filledAt: v.optional(v.string()),
  cancelledAt: v.optional(v.string()),
  fillId: v.optional(v.string()),
})

export type PaperOrder = v.InferOutput<typeof paperOrderSchema>

export const paperFillSchema = v.object({
  id: v.string(),
  orderId: v.string(),
  symbol: v.string(),
  side: v.picklist(['BUY', 'SELL'] as const),
  price: decimalString,
  quantity: decimalString,
  notional: decimalString,
  fee: decimalString,
  candleTimestamp: v.string(),
  executedAt: v.string(),
  executionModel: v.literal('CONSERVATIVE'),
  refreshId: v.string(),
  exchangeId: v.optional(v.string()),
})

export type PaperFill = v.InferOutput<typeof paperFillSchema>

export const paperPositionSchema = v.object({
  symbol: v.string(),
  quantity: decimalString,
  reservedQuantity: decimalString,
  averageEntryPrice: decimalString,
  currentPrice: decimalString,
  marketValue: decimalString,
  realizedPnl: decimalString,
  unrealizedPnl: decimalString,
  priceUpdatedAt: v.nullable(v.string()),
  valuationStale: v.boolean(),
  updatedAt: v.string(),
})

export type PaperPosition = v.InferOutput<typeof paperPositionSchema>

export const paperSnapshotSchema = v.object({
  id: v.string(),
  refreshId: v.nullable(v.string()),
  timestamp: v.string(),
  cash: decimalString,
  reservedCash: decimalString,
  investedValue: decimalString,
  portfolioValue: decimalString,
  realizedPnl: decimalString,
  unrealizedPnl: decimalString,
  totalPnl: decimalString,
  totalReturnPercentage: decimalString,
})

export type PaperSnapshot = v.InferOutput<typeof paperSnapshotSchema>

export const paperRefreshResultSchema = v.object({
  success: v.boolean(),
  refreshId: v.string(),
  startedAt: v.string(),
  completedAt: v.string(),
  processedCandles: v.number(),
  processedPairs: v.array(v.string()),
  executedOrders: v.number(),
  updatedPositions: v.number(),
  portfolioValue: v.string(),
  totalPnl: v.string(),
  snapshotId: v.nullable(v.string()),
  warnings: v.array(v.string()),
  errors: v.array(v.string()),
})

export type PaperRefreshResult = v.InferOutput<typeof paperRefreshResultSchema>

const paperBracketActivationLotSchema = v.object({
  qty: decimalString,
  eligibleAfterOpenTime: v.number(),
})

const paperBracketStopSchema = v.object({
  triggerPx: decimalString,
  rule: v.picklist(['from_setup', 'floor_minus_1pct'] as const),
  plannedQty: decimalString,
  activatedQty: decimalString,
  filledQty: decimalString,
  workingOrderId: v.nullable(v.string()),
  activationLots: v.optional(v.array(paperBracketActivationLotSchema)),
})

const paperBracketTakeProfitSchema = v.object({
  id: v.string(),
  px: decimalString,
  plannedQty: decimalString,
  activatedQty: decimalString,
  filledQty: decimalString,
  workingOrderId: v.nullable(v.string()),
  activationLots: v.optional(v.array(paperBracketActivationLotSchema)),
})

const paperBracketProtectionStatusSchema = v.picklist([
  'NOT_FILLED',
  'AWAITING_PROTECTION',
  'PROTECTION_PENDING',
  'PROTECTED',
  'PARTIALLY_PROTECTED',
  'PROTECTION_FAILED',
  'EXIT_PARTIALLY_FILLED',
  'EXIT_COMPLETED',
  'UNPROTECTED',
] as const)

const protectionFailureRecordSchema = v.object({
  reason: v.string(),
  at: v.string(),
  remainingBase: decimalString,
})

export const paperBracketSchema = v.object({
  id: v.string(),
  exchangeId: v.string(),
  setupId: v.string(),
  setupRevision: v.number(),
  asset: v.string(),
  symbol: v.string(),
  status: v.picklist(['OPEN', 'CLOSED', 'CANCELLED'] as const),
  quoteCurrency: v.string(),
  quoteAmount: decimalString,
  ladderCount: v.number(),
  entryLow: decimalString,
  entryHigh: decimalString,
  plannedTotalBase: decimalString,
  filledBase: decimalString,
  exitedBase: decimalString,
  processedFilledBase: decimalString,
  processedEntryFillIds: v.array(v.string()),
  processedExitFillIds: v.array(v.string()),
  protectedBase: decimalString,
  unprotectedBase: decimalString,
  protectionStatus: paperBracketProtectionStatusSchema,
  protectionFailureReason: v.nullable(v.string()),
  protectionFailureHistory: v.array(protectionFailureRecordSchema),
  entryOrderIds: v.array(v.string()),
  stop: paperBracketStopSchema,
  takeProfits: v.array(paperBracketTakeProfitSchema),
  createdAt: v.string(),
  updatedAt: v.string(),
})

export type PaperBracket = v.InferOutput<typeof paperBracketSchema>

export const closePaperPositionResultSchema = v.variant('outcome', [
  v.object({
    outcome: v.literal('CLOSED'),
    fill: paperFillSchema,
    cancelledOrders: v.number(),
  }),
  v.object({ outcome: v.literal('ALREADY_CLOSED') }),
])

export type ClosePaperPositionResult = v.InferOutput<typeof closePaperPositionResultSchema>

export function parsePaperAccount(data: unknown): PaperAccount | null {
  const result = v.safeParse(paperAccountSchema, data)
  return result.success ? result.output : null
}

export function parsePaperOrder(data: unknown): PaperOrder | null {
  const result = v.safeParse(paperOrderSchema, data)
  return result.success ? result.output : null
}

export function parsePaperFill(data: unknown): PaperFill | null {
  const result = v.safeParse(paperFillSchema, data)
  return result.success ? result.output : null
}

export function parsePaperPosition(data: unknown): PaperPosition | null {
  const result = v.safeParse(paperPositionSchema, data)
  return result.success ? result.output : null
}

export function parsePaperSnapshot(data: unknown): PaperSnapshot | null {
  const result = v.safeParse(paperSnapshotSchema, data)
  return result.success ? result.output : null
}

export function parsePaperBracket(data: unknown): PaperBracket | null {
  const result = v.safeParse(paperBracketSchema, data)
  return result.success ? result.output : null
}
