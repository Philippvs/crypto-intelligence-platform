/** `users/{uid}.role` decides who may change anything here. Grok only has its own tools. */
export const COIN_MARKS = ['NONE', 'FAVORITE', 'HIDDEN'] as const
export type CoinMark = (typeof COIN_MARKS)[number]

export const SCORE_PARTS = ['usage', 'upside', 'tokens', 'development', 'trading'] as const
export type ScorePart = (typeof SCORE_PARTS)[number]
export type CriterionId =
  | 'fees'
  | 'revenue'
  | 'tvl'
  | 'users'
  | 'feesTrend'
  | 'feeMultiple'
  | 'size'
  | 'topHolders'
  | 'circulating'
  | 'creator'
  | 'commits'
  | 'contributors'
  | 'releaseAge'
  | 'liquidityShare'
  | 'traders'
export type ScoreCriterion = {
  id: CriterionId
  /** Null when unknown. It then adds nothing to points and `dataPercent`. */
  value: number | null
  points: number
  maxPoints: number
  /** The value counts half, because nobody but an agent or the project itself confirms it. */
  isHalf: boolean
}
/** Reasons why a coin gets no score at all. */
export type Exclusion = 'CRITICAL_SECURITY' | 'LOW_LIQUIDITY' | 'HIGH_SELL_TAX'
/** Calculated in `score.ts`, never given by an agent. */
export type CoinScore = {
  formula: number
  /** 0 to 100; null for an excluded coin. */
  total: number | null
  /** How much of the 100 points could be checked. The total is never higher. */
  dataPercent: number
  exclusions: Exclusion[]
  /** True when the total was lowered because few holders own almost everything. */
  isCapped: boolean
  parts: Record<ScorePart, { points: number; maxPoints: number; criteria: ScoreCriterion[] }>
}

/** A figure that Grok found. It only counts where the server has no figure of its own. */
export type ResearchedFact = { value: number; source: string }
export type CoinFacts = {
  fees30dUsd: ResearchedFact | null
  revenue30dUsd: ResearchedFact | null
  activeUsers30d: ResearchedFact | null
  /** Shows how many tokens are still to come. Missing in research from before 26 December 2026. */
  maxSupply?: ResearchedFact | null
}

/** Figures are null when the source does not know them, never 0. */
export type CoinMarket = {
  asOf: string
  url: string
  priceUsd: number | null
  marketCapUsd: number | null
  fdvUsd: number | null
  liquidityUsd: number | null
  volume24hUsd: number | null
  /** True when there may be more pools, so liquidity and volume are a lower bound. */
  isLowerBound: boolean
}

export type SecurityFinding = { check: string; meaning: string }
export type CoinSecurity = {
  asOf: string
  critical: SecurityFinding[]
  warnings: SecurityFinding[]
  /** Checks without a result. They did not pass. */
  unknownChecks: string[]
  buyTaxPercent: number | null
  sellTaxPercent: number | null
  holderCount: number | null
  topHoldersPercent: number | null
  /** The same without locked and burned tokens and without trading pools, as far as known. */
  unlockedTopHoldersPercent: number | null
  creatorPercent: number | null
}

export type CoinUsage = {
  asOf: string
  url: string
  tvlUsd: number | null
  tvlChange7dPercent: number | null
  fees7dUsd: number | null
  fees30dUsd: number | null
  revenue30dUsd: number | null
}

export type CoinTrading = {
  asOf: string
  /** Of the busiest pool. */
  uniqueTraders24h: number | null
  /** Market cap compared with the value of all tokens. */
  circulatingPercent: number | null
}

export type CoinDevelopment = {
  asOf: string
  url: string
  /** What the check was made for; other links need a new one. */
  checkedFor: string
  /** GitHub names the website or X account of the coin, so the code really belongs to it. */
  isConfirmed: boolean
  isFork: boolean
  /** Both stop at 100. */
  commits90d: number | null
  contributors: number | null
  latestReleaseAt: string | null
}

/** Loaded by the server itself, never taken from an agent. */
export type CoinFigures = {
  market: CoinMarket
  security: CoinSecurity | null
  usage: CoinUsage | null
  trading: CoinTrading | null
  /** Null without a GitHub link. */
  development: CoinDevelopment | null
  /** What could not be loaded last time, in plain words. */
  problems: string[]
}

export type NoteAuthor = 'app' | 'chatgpt'
export type CoinNote = { version: number; text: string; author: NoteAuthor; savedAt: string }

export type CoinLinks = { website?: string; x?: string; github?: string; docs?: string }

export type MoonshotCoin = {
  id: string
  chain: string
  contractAddress: string
  name: string
  symbol: string
  /** Identities of the website and X account: one project is listed once. */
  projectKeys: string[]
  description: string
  thesis: string
  mainRisk: string
  links: CoinLinks
  sources: { title: string; url: string }[]
  facts: CoinFacts
  score: CoinScore
  figures: CoinFigures
  mark: CoinMark
  /** Newest version. All versions are in `moonshotNotes`. */
  note: CoinNote | null
  foundAt: string
  /** When Grok last saved its research. */
  reviewedAt: string
}

/** Id: `<coinId>_<version>`. Never changed after it was written. */
export type StoredNote = CoinNote & { id: string; coinId: string }

/** One per coin and day. Shows later whether coins with a high score really did better. */
export type StoredScore = {
  id: string
  coinId: string
  savedAt: string
  priceUsd: number | null
  marketCapUsd: number | null
  score: CoinScore
}

export type RejectedCandidate = { name: string; reason: string; url?: string }
/** Result of one search by Grok. */
export type MoonshotSearch = {
  id: string
  finishedAt: string
  summary: string
  rejected: RejectedCandidate[]
  sourcesFailed: string[]
}
