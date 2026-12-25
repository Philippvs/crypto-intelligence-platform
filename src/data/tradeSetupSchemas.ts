import * as v from 'valibot'

import { optionalNullableString } from './schemas'

export const setupDirectionSchema = v.picklist(['long', 'short'] as const)
export type SetupDirection = v.InferOutput<typeof setupDirectionSchema>
export const setupStatusSchema = v.picklist([
  'ACTIVE',
  'TRIGGERED',
  'INVALIDATED',
  'EXPIRED',
  'COMPLETED',
] as const)
export const setupConfidenceSchema = v.picklist(['high', 'medium', 'low'] as const)
export const setupCompletenessSchema = v.picklist(['complete', 'incomplete'] as const)

export const tradeSetupDocumentSchema = v.object({
  id: v.string(),
  asset: v.string(),
  direction: setupDirectionSchema,
  entryLow: v.number(),
  entryHigh: v.number(),
  stop: v.optional(v.nullable(v.number())),
  targets: v.optional(v.array(v.number()), []),
  timeframe: optionalNullableString,
  confidence: setupConfidenceSchema,
  completeness: setupCompletenessSchema,
  status: setupStatusSchema,
  note: optionalNullableString,
  sourceChannel: v.string(),
  sourceMessageIds: v.array(v.string()),
  sourceMessageAt: v.string(),
  analyzedAt: v.string(),
  supersedesSetupId: optionalNullableString,
  createdAt: v.string(),
  updatedAt: v.string(),
  revision: v.number(),
  createdBy: v.optional(v.string()),
})

export type TradeSetupDocument = v.InferOutput<typeof tradeSetupDocumentSchema>

export function parseTradeSetupDocument(data: unknown): TradeSetupDocument | null {
  try {
    return v.parse(tradeSetupDocumentSchema, data)
  } catch {
    return null
  }
}

export type EntryPosition = 'below' | 'inside' | 'above'

export function compareSpotToEntry(
  spot: number,
  entryLow: number,
  entryHigh: number,
): { position: EntryPosition; distancePct: number } {
  if (spot < entryLow) {
    return { position: 'below', distancePct: ((spot - entryLow) / entryLow) * 100 }
  }
  if (spot > entryHigh) {
    return { position: 'above', distancePct: ((spot - entryHigh) / entryHigh) * 100 }
  }
  return { position: 'inside', distancePct: 0 }
}
