import * as v from 'valibot'

/** Preview (OKX) and simulated (Paper) exchange connections. */
export const exchangeVenueSchema = v.picklist(['okx', 'paper'] as const)
export const exchangeModeSchema = v.picklist(['preview', 'simulated'] as const)

const exchangeSharedFields = {
  id: v.string(),
  label: v.pipe(v.string(), v.minLength(1), v.maxLength(64)),
  quoteCurrency: v.pipe(v.string(), v.minLength(1), v.maxLength(16)),
  createdAt: v.string(),
}

export const exchangeDocumentSchema = v.variant('venue', [
  v.object({
    ...exchangeSharedFields,
    venue: v.literal('okx'),
    mode: v.literal('preview'),
  }),
  v.object({
    ...exchangeSharedFields,
    venue: v.literal('paper'),
    mode: v.literal('simulated'),
  }),
])

export type ExchangeDocument = v.InferOutput<typeof exchangeDocumentSchema>
export type ExchangeVenue = v.InferOutput<typeof exchangeVenueSchema>
export type ExchangeMode = v.InferOutput<typeof exchangeModeSchema>

export const createExchangeInputSchema = v.object({
  venue: exchangeVenueSchema,
  label: v.pipe(v.string(), v.minLength(1), v.maxLength(64)),
  quoteCurrency: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(16)), 'USDT'),
})

export type CreateExchangeInput = v.InferOutput<typeof createExchangeInputSchema>

export function parseExchangeDocument(id: string, data: unknown): ExchangeDocument | null {
  try {
    return v.parse(exchangeDocumentSchema, { ...(data as object), id })
  } catch {
    return null
  }
}

export function parseCreateExchangeInput(raw: unknown): CreateExchangeInput {
  return v.parse(createExchangeInputSchema, raw)
}
