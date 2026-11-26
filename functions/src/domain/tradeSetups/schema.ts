import * as v from 'valibot'

export const setupDirectionSchema = v.picklist(['long', 'short'] as const)
export type SetupDirection = v.InferOutput<typeof setupDirectionSchema>

export const setupStatusSchema = v.picklist([
  'ACTIVE',
  'TRIGGERED',
  'INVALIDATED',
  'EXPIRED',
  'COMPLETED',
] as const)
export type SetupStatus = v.InferOutput<typeof setupStatusSchema>

export const setupConfidenceSchema = v.picklist(['high', 'medium', 'low'] as const)
export type SetupConfidence = v.InferOutput<typeof setupConfidenceSchema>

export const setupCompletenessSchema = v.picklist(['complete', 'incomplete'] as const)
export type SetupCompleteness = v.InferOutput<typeof setupCompletenessSchema>

const optionalTrimmed = v.pipe(
  v.optional(v.nullable(v.string())),
  v.transform((value) => {
    if (value === undefined || value === null) return undefined
    const trimmed = value.trim()
    return trimmed.length > 0 ? trimmed : undefined
  }),
)

/** Payload Grok sends (create or update). */
export const tradeSetupInputSchema = v.object({
  id: optionalTrimmed,
  asset: v.pipe(v.string(), v.minLength(1), v.maxLength(16)),
  direction: setupDirectionSchema,
  entryLow: v.number(),
  entryHigh: v.number(),
  stop: v.optional(v.nullable(v.number())),
  targets: v.optional(v.nullable(v.array(v.number())), []),
  timeframe: optionalTrimmed,
  confidence: setupConfidenceSchema,
  status: v.optional(setupStatusSchema, 'ACTIVE'),
  note: v.optional(
    v.pipe(
      v.nullable(v.string()),
      v.transform((value) => {
        if (value === null || value === undefined) return undefined
        const trimmed = value.trim()
        return trimmed.length > 0 ? trimmed.slice(0, 160) : undefined
      }),
    ),
  ),
  sourceChannel: v.pipe(v.string(), v.minLength(1)),
  // Grok often sends Telegram message ids as numbers — coerce to strings.
  sourceMessageIds: v.pipe(
    v.array(v.union([v.string(), v.number()])),
    v.minLength(1),
    v.transform((ids) =>
      ids.map((id) => String(id).trim()).filter((id) => id.length > 0),
    ),
    v.check((ids) => ids.length > 0, 'sourceMessageIds needs at least one id'),
  ),
  sourceMessageAt: v.pipe(v.string(), v.minLength(1)),
  analyzedAt: v.pipe(v.string(), v.minLength(1)),
  supersedesSetupId: optionalTrimmed,
})

export type TradeSetupInput = v.InferOutput<typeof tradeSetupInputSchema>

export type TradeSetupDocument = {
  id: string
  asset: string
  direction: SetupDirection
  entryLow: number
  entryHigh: number
  stop?: number
  targets: number[]
  timeframe?: string
  confidence: SetupConfidence
  completeness: SetupCompleteness
  status: SetupStatus
  note?: string
  sourceChannel: string
  sourceMessageIds: string[]
  sourceMessageAt: string
  analyzedAt: string
  supersedesSetupId?: string
  createdAt: string
  updatedAt: string
  revision: number
  createdBy: 'grok_mcp'
}

export type TradeSetupRevision = Omit<TradeSetupDocument, 'createdBy'> & {
  revisedAt: string
  headId: string
}

export const TRADE_SETUP_SCHEMA_HINT =
  'trade setup: asset, direction long|short, entryLow/entryHigh, optional stop/targets, confidence, sourceChannel, sourceMessageIds (strings or numbers), sourceMessageAt, analyzedAt. Optional id: update if exists, else create with that id. Long stop may equal entryLow; short stop may equal entryHigh. Multiple setups per asset OK.'

export function parseTradeSetupInput(raw: unknown): TradeSetupInput {
  return v.parse(tradeSetupInputSchema, raw)
}

/** Structural geometry checks. Throws Error with message on invalid. */
export function assertTradeSetupGeometry(input: TradeSetupInput): void {
  if (!(input.entryHigh >= input.entryLow)) {
    throw new Error('entryHigh must be >= entryLow')
  }
  if (!Number.isFinite(input.entryLow) || !Number.isFinite(input.entryHigh)) {
    throw new Error('entryLow/entryHigh must be finite numbers')
  }

  const stop = input.stop === null || input.stop === undefined ? undefined : input.stop
  if (stop !== undefined) {
    if (!Number.isFinite(stop)) throw new Error('stop must be a finite number')
    // MCO often places invalidation exactly on the zone floor/ceiling.
    if (input.direction === 'long' && !(stop <= input.entryLow)) {
      throw new Error('long setup stop must be <= entryLow')
    }
    if (input.direction === 'short' && !(stop >= input.entryHigh)) {
      throw new Error('short setup stop must be >= entryHigh')
    }
  }

  const targets = (input.targets ?? []).filter(
    (value): value is number => value !== null && value !== undefined,
  )
  for (const target of targets) {
    if (!Number.isFinite(target)) throw new Error('targets must be finite numbers')
    if (input.direction === 'long' && !(target > input.entryHigh)) {
      throw new Error('long setup targets must be above entryHigh')
    }
    if (input.direction === 'short' && !(target < input.entryLow)) {
      throw new Error('short setup targets must be below entryLow')
    }
  }
}

export function deriveCompleteness(input: {
  stop?: number | null
  targets?: number[] | null
}): SetupCompleteness {
  const hasStop = input.stop !== undefined && input.stop !== null
  const targets = input.targets ?? []
  const hasTargets = targets.length > 0
  return hasStop && hasTargets ? 'complete' : 'incomplete'
}
