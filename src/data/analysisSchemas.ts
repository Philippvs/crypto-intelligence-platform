import * as v from 'valibot'

export const marketBiasSchema = v.picklist(['bullish', 'bearish', 'neutral', 'mixed'] as const)
export type MarketBias = v.InferOutput<typeof marketBiasSchema>

export const analysisHorizonKindSchema = v.picklist(['short_term', 'long_term', 'mixed'] as const)
export type AnalysisHorizonKind = v.InferOutput<typeof analysisHorizonKindSchema>

export const analysisHorizonSchema = v.object({
  kind: analysisHorizonKindSchema,
  reason: v.string(),
})
export type AnalysisHorizon = v.InferOutput<typeof analysisHorizonSchema>

export type ResolvedHorizon = AnalysisHorizon & {
  source: 'explicit' | 'inferred' | 'unknown'
}

const looseZoneSchema = v.object({
  id: v.optional(v.string()),
  kind: v.string(),
  label: v.optional(v.string()),
  low: v.optional(v.number()),
  high: v.optional(v.number()),
  price: v.optional(v.number()),
  priceMax: v.optional(v.number()),
  timeframe: v.optional(v.string()),
  note: v.optional(v.string()),
})

const scenarioSchema = v.object({
  direction: v.picklist(['bullish', 'bearish'] as const),
  title: v.string(),
  description: v.string(),
  conditions: v.optional(v.array(v.string()), []),
  invalidation: v.optional(v.string()),
})

const comparisonSchema = v.object({
  previousAnalysisIds: v.optional(v.array(v.string()), []),
  comparedAt: v.optional(v.string()),
  narrative: v.string(),
  biasChange: v.optional(
    v.object({
      from: marketBiasSchema,
      to: marketBiasSchema,
    }),
  ),
  thesisChangeSummary: v.optional(v.string()),
  priceZoneChanges: v.optional(
    v.array(
      v.object({
        changeType: v.string(),
        kind: v.optional(v.string()),
        note: v.optional(v.string()),
      }),
    ),
    [],
  ),
})

export const analysisDocumentSchema = v.object({
  id: v.string(),
  asset: v.string(),
  marketBias: marketBiasSchema,
  summary: v.string(),
  thesis: v.string(),
  analyzedAt: v.string(),
  createdAt: v.string(),
  sourceVideoIds: v.array(v.string()),
  schemaVersion: v.optional(v.number(), 1),
  priceZones: v.optional(v.array(looseZoneSchema), []),
  horizon: v.optional(analysisHorizonSchema),
  scenarios: v.optional(v.array(scenarioSchema), []),
  conditions: v.optional(v.array(v.string()), []),
  invalidationLevels: v.optional(
    v.array(
      v.object({
        low: v.optional(v.number()),
        high: v.optional(v.number()),
        note: v.optional(v.string()),
      }),
    ),
    [],
  ),
  comparison: v.optional(v.nullable(comparisonSchema)),
  analyst: v.optional(
    v.object({
      name: v.string(),
      sourceType: v.string(),
      channelId: v.optional(v.string()),
    }),
  ),
})

export type AnalysisDocument = v.InferOutput<typeof analysisDocumentSchema>

export function parseAnalysisDocument(id: string, data: unknown): AnalysisDocument | null {
  try {
    return v.parse(analysisDocumentSchema, {
      ...(typeof data === 'object' && data !== null ? data : {}),
      id,
    })
  } catch {
    return null
  }
}

export function deriveAnalysisStatus(
  analysis: AnalysisDocument,
  previous: AnalysisDocument | undefined,
): 'NEW' | 'CONFIRMED' | 'MODIFIED' | 'UNCHANGED' | 'UNCERTAIN' {
  if (previous === undefined) return 'NEW'
  if (analysis.comparison?.biasChange) return 'MODIFIED'
  if (analysis.comparison?.narrative) {
    const text = analysis.comparison.narrative.toLowerCase()
    if (text.includes('unchanged') || text.includes('confirm')) return 'CONFIRMED'
    return 'MODIFIED'
  }
  if (analysis.marketBias === previous.marketBias && analysis.summary === previous.summary) {
    return 'UNCHANGED'
  }
  if (analysis.marketBias !== previous.marketBias) return 'MODIFIED'
  return 'UNCERTAIN'
}

const SHORT_TF =
  /\b(30\s*m(?:inute)?s?|30m|1\s*h(?:our)?s?|1h|4\s*h(?:our)?s?|4h|micro|intraday)\b/i
const LONG_TF =
  /\b(daily|1\s*d|1d|weekly|1\s*w|1w|monthly|1\s*M|1M|cycle|larger\s*degree|power[\s-]?law|c[\s-]?wave|retracement|model\s*floor|fair\s*value|wave[\s-]?2|fifth\s*wave)\b/i

function isBlankTimeframe(value: string | undefined): boolean {
  if (value === undefined) return true
  const trimmed = value.trim()
  return trimmed.length === 0 || /^not\s*specified$/i.test(trimmed)
}

/** Classify a zone timeframe string into short/long; null if unclear or both. */
export function classifyZoneTimeframeHorizon(label: string): 'short_term' | 'long_term' | null {
  if (isBlankTimeframe(label)) return null
  const short = SHORT_TF.test(label)
  const long = LONG_TF.test(label)
  if (short && long) return null
  if (short) return 'short_term'
  if (long) return 'long_term'
  return null
}

export type ZoneHorizonFields = {
  timeframe?: string
  label?: string
  note?: string
}

/**
 * Classify a saved zone using timeframe first, then label/note.
 * Handles Grok's "not specified" by reading the narrative fields.
 */
export function classifyZoneHorizon(zone: ZoneHorizonFields): 'short_term' | 'long_term' | null {
  if (!isBlankTimeframe(zone.timeframe)) {
    const fromTf = classifyZoneTimeframeHorizon(zone.timeframe!)
    if (fromTf !== null) return fromTf
  }
  const blob = `${zone.label ?? ''} ${zone.note ?? ''}`
  if (blob.trim().length === 0) return null
  const short = SHORT_TF.test(blob)
  const long = LONG_TF.test(blob)
  if (short && !long) return 'short_term'
  if (long && !short) return 'long_term'
  if (short && long) {
    if (/\b30\s*m|\b1\s*h|\b4\s*h|\bmicro\b/i.test(blob)) return 'short_term'
    return 'long_term'
  }
  return null
}

/** Prefer explicit Grok `horizon`; otherwise infer from zone timeframes/labels. */
export function resolveAnalysisHorizon(analysis: AnalysisDocument): ResolvedHorizon {
  if (analysis.horizon !== undefined) {
    return { ...analysis.horizon, source: 'explicit' }
  }

  let short = false
  let long = false
  for (const zone of analysis.priceZones ?? []) {
    const kind = classifyZoneHorizon(zone)
    if (kind === 'short_term') short = true
    if (kind === 'long_term') long = true
  }

  if (short && long) {
    return {
      kind: 'mixed',
      reason: 'Inferred from zone timeframes/labels spanning intraday and higher-degree charts.',
      source: 'inferred',
    }
  }
  if (short) {
    return {
      kind: 'short_term',
      reason: 'Inferred from short-term zone timeframes/labels (e.g. 30m / 1h / 4h / micro).',
      source: 'inferred',
    }
  }
  if (long) {
    return {
      kind: 'long_term',
      reason: 'Inferred from higher-timeframe zone labels (daily / weekly / model / C-wave).',
      source: 'inferred',
    }
  }
  return {
    kind: 'mixed',
    reason: 'Horizon not tagged and zone timeframes/labels are missing or unclear.',
    source: 'unknown',
  }
}

export function formatHorizonKind(kind: AnalysisHorizonKind): string {
  if (kind === 'short_term') return 'short-term'
  if (kind === 'long_term') return 'long-term'
  return 'mixed'
}
