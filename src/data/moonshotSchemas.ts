import * as v from 'valibot'

/** Read side of the documents in functions/src/domain/moonshot/model.ts. */

export const coinMarks = ['NONE', 'FAVORITE', 'HIDDEN'] as const
const coinMarkSchema = v.picklist(coinMarks)
export type CoinMark = v.InferOutput<typeof coinMarkSchema>

/** Groups with their own search and rules, see functions/src/domain/moonshot/segments.ts. */
export const coinSegments = ['SMALL_CAP', 'MID_CAP'] as const
export type CoinSegment = (typeof coinSegments)[number]
/** Coins and reports from before there were groups are small caps. */
const segmentSchema = v.optional(v.picklist(coinSegments), 'SMALL_CAP')

export const scoreParts = ['usage', 'upside', 'tokens', 'development', 'trading'] as const
export type ScorePart = (typeof scoreParts)[number]

const text = v.string()
const figure = v.nullable(v.number())
const criterionSchema = v.object({
  id: v.picklist([
    'fees',
    'holderIncome',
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
/** Formulas 1 to 3 rated the revenue of the project. Left out until the next refresh. */
const oldCriterionSchema = v.object({ ...criterionSchema.entries, id: v.literal('revenue') })
const exclusionSchema = v.picklist(['CRITICAL_SECURITY', 'LOW_LIQUIDITY', 'HIGH_SELL_TAX'])
const capReasonSchema = v.picklist(['CONCENTRATED', 'USAGE_COLLAPSED', 'NO_HOLDER_INCOME'])
export type CapReason = v.InferOutput<typeof capReasonSchema>
export type Exclusion = v.InferOutput<typeof exclusionSchema>
const openPointSchema = v.picklist([
  'EXCLUDED',
  'PRICE_CONFLICT',
  'MARKET_CAP_CONFLICT',
  'NO_PRODUCT_PROOF',
  'NO_USAGE_FIGURE',
  'LITTLE_USAGE',
  'TOO_NEW',
  'USAGE_COLLAPSED',
  'CONCENTRATED',
  'HOLDER_CONFLICT',
  'NO_SECURITY_CHECK',
  'LITTLE_DATA',
  'NO_HOLDER_INCOME',
  'NO_HOLDER_FIGURE',
  'LOW_SCORE',
])
export type OpenPoint = v.InferOutput<typeof openPointSchema>
const partSchema = v.object({
  points: v.number(),
  maxPoints: v.number(),
  criteria: v.pipe(
    v.array(v.union([criterionSchema, oldCriterionSchema])),
    v.transform((all) => all.filter((criterion) => criterion.id !== 'revenue')),
  ),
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
  otherChains: v.optional(v.array(v.object({ chain: text }))),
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
  // Missing in older figures.
  feeDays: v.nullish(v.number()),
  revenue30dUsd: figure,
  holdersRevenue30dUsd: v.nullish(v.number()),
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
    holdersRevenue30dUsd: v.optional(factSchema),
    maxSupply: v.optional(factSchema),
  }),
  segment: segmentSchema,
  // Coins from before the watchlist stay on it until Grok checks them again.
  stage: v.optional(v.picklist(['VALIDATED', 'WATCHLIST']), 'WATCHLIST'),
  openPoints: v.optional(v.array(openPointSchema), []),
  score: v.object({
    total: figure,
    dataPercent: v.number(),
    exclusions: v.array(exclusionSchema),
    // Missing in scores of the first formula.
    isCapped: v.optional(v.boolean(), false),
    // Missing before formula 4, which was limited only for this reason.
    capReasons: v.optional(v.array(capReasonSchema), ['CONCENTRATED']),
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

const rejectCodeSchema = v.picklist([
  'CONFIRMED_SCAM',
  'NO_PRODUCT',
  'NOT_TRADABLE',
  'TOO_LARGE',
  'TOO_SMALL',
  'COPY_OR_WRAPPED',
  'USAGE_COLLAPSED',
  'TOO_WEAK',
])
export type RejectCode = v.InferOutput<typeof rejectCodeSchema>
const tokenFields = { name: text, chain: text, contractAddress: text }
const rejectionSchema = v.object({
  code: rejectCodeSchema,
  reason: text,
  url: text,
  tokens: v.array(v.object(tokenFields)),
})
/** From before the watchlist. */
const oldRejectionSchema = v.object({ name: text, reason: text, url: v.optional(text) })

export const moonshotSearchSchema = v.object({
  segment: segmentSchema,
  finishedAt: text,
  summary: text,
  rejected: v.array(v.union([rejectionSchema, oldRejectionSchema])),
  sourcesFailed: v.array(text),
  openCandidates: v.optional(v.array(v.object({ ...tokenFields, reason: text })), []),
})
export type MoonshotSearch = v.InferOutput<typeof moonshotSearchSchema>

/** Codes are left out, because the text says everything. */
export const dataCheckSchema = v.object({
  checkedAt: text,
  coins: v.number(),
  warnings: v.array(
    v.object({
      coinId: v.nullable(text),
      coinName: v.nullable(text),
      detail: text,
      firstSeenAt: text,
    }),
  ),
})
export type DataCheck = v.InferOutput<typeof dataCheckSchema>

const outcomeResultSchema = v.object({
  days: v.number(),
  count: v.number(),
  medianPercent: v.nullable(v.number()),
  againstBitcoinPercent: v.nullable(v.number()),
  doubled: v.number(),
  halved: v.number(),
})
export type OutcomeResult = v.InferOutput<typeof outcomeResultSchema>

/** How the coins of each group did after the decision, calculated by the server once a day. */
export const outcomeSummarySchema = v.object({
  updatedAt: text,
  segments: v.array(
    v.object({
      segment: v.picklist(['SMALL_CAP', 'MID_CAP']),
      firstStartedAt: v.nullable(text),
      groups: v.array(
        v.object({
          group: v.picklist(['VALIDATED', 'WATCHLIST', 'NOT_LISTED']),
          tracked: v.number(),
          results: v.array(outcomeResultSchema),
        }),
      ),
    }),
  ),
})
export type OutcomeSummary = v.InferOutput<typeof outcomeSummarySchema>
export type SegmentOutcomes = OutcomeSummary['segments'][number]
