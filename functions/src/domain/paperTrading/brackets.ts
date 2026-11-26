import * as v from 'valibot'

const positiveNumberSchema = v.pipe(
  v.number(),
  v.check((value) => Number.isFinite(value) && value > 0, 'must be a positive number'),
)

const nonNegativeIntegerSchema = v.pipe(
  v.number(),
  v.check((value) => Number.isInteger(value) && value >= 0, 'must be a non-negative integer'),
)

const spotPlanEntrySchema = v.object({
  side: v.literal('buy'),
  ordType: v.literal('limit'),
  px: positiveNumberSchema,
  sz: positiveNumberSchema,
  quote: positiveNumberSchema,
})

const spotPlanStopRuleSchema = v.picklist(['from_setup', 'floor_minus_1pct'] as const)

const spotPlanStopSchema = v.object({
  side: v.literal('sell'),
  ordType: v.literal('stop-market'),
  triggerPx: positiveNumberSchema,
  sz: positiveNumberSchema,
  rule: spotPlanStopRuleSchema,
})

const spotPlanTakeProfitSchema = v.object({
  side: v.literal('sell'),
  ordType: v.literal('limit'),
  px: positiveNumberSchema,
  sz: positiveNumberSchema,
})

const spotOrderPlanWarningSchema = v.picklist([
  'missing_targets',
  'missing_stop',
  'stop_nudged_off_floor',
] as const)

export const spotOrderPlanOkSchema = v.object({
  ok: v.literal(true),
  mode: v.literal('preview'),
  market: v.literal('spot'),
  instrumentHint: v.pipe(v.string(), v.minLength(1)),
  quoteCurrency: v.pipe(
    v.string(),
    v.transform((value) => value.trim().toUpperCase()),
    v.minLength(1),
  ),
  quoteAmount: positiveNumberSchema,
  ladderCount: v.pipe(
    v.number(),
    v.check((value) => Number.isInteger(value) && value >= 1 && value <= 20, 'invalid ladder count'),
  ),
  entryLow: positiveNumberSchema,
  entryHigh: positiveNumberSchema,
  entries: v.pipe(v.array(spotPlanEntrySchema), v.minLength(1, 'entries must not be empty')),
  totalBase: positiveNumberSchema,
  stop: spotPlanStopSchema,
  takeProfits: v.array(spotPlanTakeProfitSchema),
  warnings: v.array(spotOrderPlanWarningSchema),
})

export type SpotOrderPlanOkParsed = v.InferOutput<typeof spotOrderPlanOkSchema>

export type PaperBracketStop = {
  triggerPx: string
  rule: 'from_setup' | 'floor_minus_1pct'
  plannedQty: string
  activatedQty: string
  filledQty: string
  workingOrderId: string | null
}

export type PaperBracketTakeProfit = {
  id: string
  px: string
  plannedQty: string
  activatedQty: string
  filledQty: string
  workingOrderId: string | null
}

export type PaperBracketStatus = 'OPEN' | 'CLOSED' | 'CANCELLED'

export type PaperBracket = {
  id: string
  exchangeId: string
  setupId: string
  setupRevision: number
  asset: string
  symbol: string
  status: PaperBracketStatus
  quoteCurrency: string
  quoteAmount: string
  ladderCount: number
  entryLow: string
  entryHigh: string
  plannedTotalBase: string
  filledBase: string
  exitedBase: string
  entryOrderIds: string[]
  stop: PaperBracketStop
  takeProfits: PaperBracketTakeProfit[]
  createdAt: string
  updatedAt: string
}

const placePaperBracketInputSchema = v.object({
  exchangeId: v.pipe(
    v.string(),
    v.transform((value) => value.trim()),
    v.minLength(1),
  ),
  setupId: v.pipe(
    v.string(),
    v.transform((value) => value.trim()),
    v.minLength(1),
  ),
  setupRevision: nonNegativeIntegerSchema,
  asset: v.pipe(
    v.string(),
    v.transform((value) => value.trim()),
    v.minLength(1),
  ),
  quoteCurrency: v.pipe(
    v.string(),
    v.transform((value) => value.trim().toUpperCase()),
    v.minLength(1),
  ),
  direction: v.picklist(['long', 'short'] as const),
  plan: spotOrderPlanOkSchema,
})

export type PlacePaperBracketInput = {
  exchangeId: string
  setupId: string
  setupRevision: number
  asset: string
  quoteCurrency: string
  plan: SpotOrderPlanOkParsed
}

export function symbolFromAssetQuote(asset: string, quoteCurrency: string): string {
  const base = asset.trim().toUpperCase()
  const quote = quoteCurrency.trim().toUpperCase()
  return `${base}/${quote}`
}

export function parsePlacePaperBracketInput(raw: unknown): PlacePaperBracketInput {
  const input = v.parse(placePaperBracketInputSchema, raw)
  if (input.direction !== 'long') {
    throw new Error('short_not_supported')
  }

  return {
    exchangeId: input.exchangeId,
    setupId: input.setupId,
    setupRevision: input.setupRevision,
    asset: input.asset,
    quoteCurrency: input.quoteCurrency,
    plan: input.plan,
  }
}