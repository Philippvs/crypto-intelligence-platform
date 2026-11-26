import * as v from 'valibot'

export const marketBiasSchema = v.picklist(['bullish', 'bearish', 'neutral', 'mixed'] as const)
export type MarketBias = v.InferOutput<typeof marketBiasSchema>

/** Short-term (intraday/swing), long-term (daily+), or mixed when both appear. */
export const analysisHorizonKindSchema = v.picklist(['short_term', 'long_term', 'mixed'] as const)
export type AnalysisHorizonKind = v.InferOutput<typeof analysisHorizonKindSchema>

export const analysisHorizonSchema = v.object({
  kind: analysisHorizonKindSchema,
  reason: v.pipe(v.string(), v.minLength(1), v.maxLength(2000)),
})
export type AnalysisHorizon = v.InferOutput<typeof analysisHorizonSchema>

export const priceZoneKindSchema = v.picklist([
  'support',
  'resistance',
  'target',
  'invalidation',
] as const)

/**
 * Accepts ranges via `low`/`high` (preferred) or legacy `price`/`priceMax`.
 * A single level is represented as low === high.
 */
const priceZoneInputSchema = v.pipe(
  v.object({
    id: v.optional(v.pipe(v.string(), v.minLength(1))),
    kind: priceZoneKindSchema,
    label: v.optional(v.string()),
    low: v.optional(v.number()),
    high: v.optional(v.number()),
    price: v.optional(v.number()),
    priceMax: v.optional(v.number()),
    timeframe: v.optional(v.string()),
    note: v.optional(v.string()),
  }),
  v.check(
    (zone) => zone.low !== undefined || zone.price !== undefined,
    'price zone needs low (preferred) or legacy price',
  ),
)

function optionalTrimmed(value: string | undefined): string | undefined {
  if (value === undefined) return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

export const priceZoneSchema = v.pipe(
  priceZoneInputSchema,
  v.transform((zone) => {
    const low = (zone.low ?? zone.price) as number
    const high = zone.high ?? zone.priceMax ?? low
    const label = optionalTrimmed(zone.label)
    const timeframe = optionalTrimmed(zone.timeframe)
    const note = optionalTrimmed(zone.note)
    return {
      id: zone.id ?? `${zone.kind}-${low}${high !== low ? `-${high}` : ''}`,
      kind: zone.kind,
      low,
      high,
      // Omit optional keys when absent — Firestore rejects `undefined` field values.
      ...(label !== undefined ? { label } : {}),
      ...(timeframe !== undefined ? { timeframe } : {}),
      ...(note !== undefined ? { note } : {}),
    }
  }),
  v.check((zone) => zone.high >= zone.low, 'price zone high must be >= low'),
)

export type PriceZone = v.InferOutput<typeof priceZoneSchema>

export const scenarioSchema = v.object({
  direction: v.picklist(['bullish', 'bearish'] as const),
  title: v.pipe(v.string(), v.minLength(1)),
  description: v.pipe(v.string(), v.minLength(1)),
  conditions: v.optional(v.array(v.string()), []),
  invalidation: v.optional(v.string()),
})

const priceZoneChangeInputSchema = v.object({
  changeType: v.picklist(['added', 'removed', 'moved', 'unchanged', 'relabeled'] as const),
  kind: v.optional(priceZoneKindSchema),
  previousLow: v.optional(v.number()),
  previousHigh: v.optional(v.number()),
  currentLow: v.optional(v.number()),
  currentHigh: v.optional(v.number()),
  previousPrice: v.optional(v.number()),
  previousPriceMax: v.optional(v.number()),
  currentPrice: v.optional(v.number()),
  currentPriceMax: v.optional(v.number()),
  note: v.optional(v.string()),
})

export const priceZoneChangeSchema = v.pipe(
  priceZoneChangeInputSchema,
  v.transform((change) => {
    const previousLow = change.previousLow ?? change.previousPrice
    const currentLow = change.currentLow ?? change.currentPrice
    return {
      changeType: change.changeType,
      kind: change.kind,
      previousLow,
      previousHigh: change.previousHigh ?? change.previousPriceMax ?? previousLow,
      currentLow,
      currentHigh: change.currentHigh ?? change.currentPriceMax ?? currentLow,
      note: change.note,
    }
  }),
)

/**
 * Loose comparison block: only `narrative` is required when comparison is present.
 * IDs, timestamps, and zone diffs are optional.
 */
export const analysisComparisonSchema = v.object({
  previousAnalysisIds: v.optional(v.array(v.string()), []),
  comparedAt: v.optional(v.string()),
  narrative: v.pipe(v.string(), v.minLength(1)),
  biasChange: v.optional(
    v.object({
      from: marketBiasSchema,
      to: marketBiasSchema,
    }),
  ),
  thesisChangeSummary: v.optional(v.string()),
  priceZoneChanges: v.optional(v.array(priceZoneChangeSchema), []),
})

export const analystSchema = v.object({
  name: v.pipe(v.string(), v.minLength(1)),
  sourceType: v.literal('youtube_channel'),
  channelId: v.optional(v.string()),
})

const invalidationLevelSchema = v.pipe(
  v.object({
    low: v.optional(v.number()),
    high: v.optional(v.number()),
    price: v.optional(v.number()),
    priceMax: v.optional(v.number()),
    note: v.optional(v.string()),
  }),
  v.check(
    (level) => level.low !== undefined || level.price !== undefined,
    'invalidation level needs low (preferred) or legacy price',
  ),
  v.transform((level) => {
    const low = (level.low ?? level.price) as number
    const high = level.high ?? level.priceMax ?? low
    const note = optionalTrimmed(level.note)
    return {
      low,
      high,
      ...(note !== undefined ? { note } : {}),
    }
  }),
)

/** Payload accepted from Grok / MCP before server-assigned id + createdAt. */
export const analysisInputSchema = v.object({
  asset: v.pipe(v.string(), v.minLength(1), v.maxLength(32)),
  analyst: analystSchema,
  sourceVideoIds: v.pipe(v.array(v.pipe(v.string(), v.minLength(1))), v.minLength(1)),
  analyzedAt: v.pipe(v.string(), v.minLength(1)),
  marketBias: marketBiasSchema,
  summary: v.pipe(v.string(), v.minLength(1)),
  thesis: v.pipe(v.string(), v.minLength(1)),
  priceZones: v.array(priceZoneSchema),
  /** Tag whether the analysis is short-term, long-term, or mixed (with one-line reason). */
  horizon: v.optional(analysisHorizonSchema),
  scenarios: v.optional(v.array(scenarioSchema), []),
  conditions: v.optional(v.array(v.string()), []),
  invalidationLevels: v.optional(v.array(invalidationLevelSchema), []),
  comparison: v.optional(v.nullable(analysisComparisonSchema)),
})

export type AnalysisInput = v.InferOutput<typeof analysisInputSchema>

export const analysisDocumentSchema = v.object({
  ...analysisInputSchema.entries,
  id: v.pipe(v.string(), v.minLength(1)),
  schemaVersion: v.literal(2),
  createdAt: v.pipe(v.string(), v.minLength(1)),
  createdBy: v.literal('grok_mcp'),
})

export type AnalysisDocument = v.InferOutput<typeof analysisDocumentSchema>

export function parseAnalysisInput(raw: unknown): AnalysisInput {
  return v.parse(analysisInputSchema, raw)
}

export const ANALYSIS_SCHEMA_HINT =
  'priceZones use low/high for ranges (e.g. support 0.795–0.86 → {kind:"support", low:0.795, high:0.86}). Set timeframe only when MCO named a chart (e.g. "4h", "1d", "1w"); omit the field when unsure — never "not specified". Put model/wave context in label/note. Set horizon:{kind:"short_term"|"long_term"|"mixed", reason:"..."} (reason max 2000 chars). Single levels: only low, or low=high. comparison needs only narrative; previousAnalysisIds, comparedAt, and priceZoneChanges are optional. Legacy price/priceMax still accepted.'
