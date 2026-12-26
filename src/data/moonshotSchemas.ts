import * as v from 'valibot'

/** Read side of the documents in functions/src/domain/moonshot/model.ts. */

export const coinMarks = ['NONE', 'FAVORITE', 'HIDDEN'] as const
const coinMarkSchema = v.picklist(coinMarks)
export type CoinMark = v.InferOutput<typeof coinMarkSchema>

export const scoreParts = ['usage', 'upside', 'tokens', 'development', 'trading'] as const
export type ScorePart = (typeof scoreParts)[number]

const text = v.string()
const figure = v.nullable(v.number())
const criterionSchema = v.object({
  id: v.picklist([
    'fees',
    'revenue',
    'tvl',
    'users',
    'feesTrend',
    'feeMultiple',
    'size',
    'topHolders',
    'circulating',
    'creator',
    'commits',
    'contributors',
    'releaseAge',
    'liquidityShare',
    'traders',
  ]),
  value: figure,
  points: v.number(),
  maxPoints: v.number(),
  isHalf: v.boolean(),
})
export type ScoreCriterion = v.InferOutput<typeof criterionSchema>
const exclusionSchema = v.picklist(['CRITICAL_SECURITY', 'LOW_LIQUIDITY', 'HIGH_SELL_TAX'])
export type Exclusion = v.InferOutput<typeof exclusionSchema>
const partSchema = v.object({
  points: v.number(),
  maxPoints: v.number(),
  criteria: v.array(criterionSchema),
})
const factSchema = v.nullable(v.object({ value: v.number(), source: text }))
const findingSchema = v.object({ check: text, meaning: text })
const noteFields = {
  version: v.number(),
  text,
  author: v.picklist(['app', 'chatgpt']),
  savedAt: text,
}
const noteSchema = v.object(noteFields)
export type CoinNote = v.InferOutput<typeof noteSchema>

const marketSchema = v.object({
  asOf: text,
  url: text,
  priceUsd: figure,
  marketCapUsd: figure,
  fdvUsd: figure,
  liquidityUsd: figure,
  volume24hUsd: figure,
  isLowerBound: v.boolean(),
})
const securitySchema = v.object({
  asOf: text,
  critical: v.array(findingSchema),
  warnings: v.array(findingSchema),
  unknownChecks: v.array(text),
  buyTaxPercent: figure,
  sellTaxPercent: figure,
  holderCount: figure,
  topHoldersPercent: figure,
  creatorPercent: figure,
})
export type CoinSecurity = v.InferOutput<typeof securitySchema>
const usageSchema = v.object({
  asOf: text,
  url: text,
  tvlUsd: figure,
  tvlChange7dPercent: figure,
  fees30dUsd: figure,
  revenue30dUsd: figure,
})

export const moonshotCoinSchema = v.object({
  id: text,
  chain: text,
  contractAddress: text,
  name: text,
  symbol: text,
  description: text,
  thesis: text,
  mainRisk: text,
  links: v.object({
    website: v.optional(text),
    x: v.optional(text),
    github: v.optional(text),
    docs: v.optional(text),
  }),
  sources: v.array(v.object({ title: text, url: text })),
  facts: v.object({
    fees30dUsd: factSchema,
    revenue30dUsd: factSchema,
    activeUsers30d: factSchema,
    maxSupply: v.optional(factSchema),
  }),
  score: v.object({
    total: figure,
    dataPercent: v.number(),
    exclusions: v.array(exclusionSchema),
    // Missing in scores of the first formula.
    isCapped: v.optional(v.boolean(), false),
    parts: v.object({
      usage: partSchema,
      upside: partSchema,
      tokens: partSchema,
      development: partSchema,
      trading: partSchema,
    }),
  }),
  figures: v.object({
    market: marketSchema,
    security: v.nullable(securitySchema),
    usage: v.nullable(usageSchema),
    development: v.nullable(v.object({ url: text, isConfirmed: v.boolean(), isFork: v.boolean() })),
    problems: v.array(text),
  }),
  mark: coinMarkSchema,
  note: v.nullable(noteSchema),
  foundAt: text,
  reviewedAt: text,
})
export type MoonshotCoin = v.InferOutput<typeof moonshotCoinSchema>

export const storedNoteSchema = v.object({ ...noteFields, coinId: text })

export const moonshotSearchSchema = v.object({
  finishedAt: text,
  summary: text,
  rejected: v.array(v.object({ name: text, reason: text, url: v.optional(text) })),
  sourcesFailed: v.array(text),
})
export type MoonshotSearch = v.InferOutput<typeof moonshotSearchSchema>
