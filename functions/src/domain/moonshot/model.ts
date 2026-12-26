/** `users/{uid}.role` decides who may change anything here. Grok only has its own tools. */
export const COIN_MARKS = ['NONE', 'FAVORITE', 'HIDDEN'] as const
export type CoinMark = (typeof COIN_MARKS)[number]

/** Groups with their own search and rules, see `segments.ts`. */
export const COIN_SEGMENTS = ['SMALL_CAP', 'MID_CAP'] as const
export type CoinSegment = (typeof COIN_SEGMENTS)[number]

export const SCORE_PARTS = ['usage', 'upside', 'tokens', 'development', 'trading'] as const
export type ScorePart = (typeof SCORE_PARTS)[number]
export type CriterionId =
  | 'fees'
  | 'holderIncome'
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
/** Reasons why a coin gets at most `CAPPED_TOTAL` points, however good the rest is. */
export type CapReason = 'CONCENTRATED' | 'USAGE_COLLAPSED' | 'NO_HOLDER_INCOME'
/** Calculated in `score.ts`, never given by an agent. */
export type CoinScore = {
  formula: number
  /** 0 to 100; null for an excluded coin. */
  total: number | null
  /** How much of the 100 points could be checked. The total is never higher. */
  dataPercent: number
  exclusions: Exclusion[]
  /** True when `capReasons` lowered the total. */
  isCapped: boolean
  /** Missing in scores of the formulas 1 to 3, which knew only `CONCENTRATED`. */
  capReasons?: CapReason[]
  parts: Record<ScorePart, { points: number; maxPoints: number; criteria: ScoreCriterion[] }>
}

/** A figure that Grok found. It only counts where the server has no figure of its own. */
export type ResearchedFact = { value: number; source: string }
export type CoinFacts = {
  fees30dUsd: ResearchedFact | null
  revenue30dUsd: ResearchedFact | null
  activeUsers30d: ResearchedFact | null
  /** Paid to token holders or spent on buybacks. Missing in research from before formula 4. */
  holdersRevenue30dUsd?: ResearchedFact | null
  /** Shows how many tokens are still to come. Missing in research from before 26 December 2026. */
  maxSupply?: ResearchedFact | null
}

/** Holders that are no single seller. The documentation of the project must name the address. */
export const HOLDER_KINDS = ['STAKING', 'VESTING', 'EXCHANGE', 'POOL'] as const
export type HolderLabel = {
  address: string
  kind: (typeof HOLDER_KINDS)[number]
  source: string
}
export type TokenAddress = { chain: string; contractAddress: string }

/** WATCHLIST: interesting, but not checked well enough yet. Decided in `stage.ts`. */
export type CoinStage = 'VALIDATED' | 'WATCHLIST'
/** What keeps a coin on the watchlist. */
export type OpenPoint =
  | 'EXCLUDED'
  | 'PRICE_CONFLICT'
  | 'MARKET_CAP_CONFLICT'
  | 'NO_PRODUCT_PROOF'
  | 'NO_USAGE_FIGURE'
  | 'LITTLE_USAGE'
  | 'TOO_NEW'
  | 'USAGE_COLLAPSED'
  | 'CONCENTRATED'
  | 'HOLDER_CONFLICT'
  | 'NO_SECURITY_CHECK'
  | 'LITTLE_DATA'
  | 'NO_HOLDER_INCOME'
  | 'NO_HOLDER_FIGURE'
  | 'LOW_SCORE'

export type OtherChainMarket = TokenAddress & {
  /** Can cover only the tokens on that chain. Missing in older figures. */
  marketCapUsd?: number | null
  liquidityUsd: number | null
  volume24hUsd: number | null
}

/** Figures are null when the source does not know them, never 0. */
export type CoinMarket = {
  asOf: string
  url: string
  priceUsd: number | null
  marketCapUsd: number | null
  /** Null also when it is lower than the market cap, because it then covers only one chain. */
  fdvUsd: number | null
  /** Of all known chains together, like the volume. */
  liquidityUsd: number | null
  volume24hUsd: number | null
  /** Parts of the sums above. Missing in figures from before the watchlist. */
  otherChains?: OtherChainMarket[]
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
  /** The same without locked and burned tokens, trading pools and labelled holders. */
  unlockedTopHoldersPercent: number | null
  /** The holders behind that figure, from 1 percent. Missing in older figures. */
  unexplainedHolders?: { address: string; percent: number; isContract: boolean | null }[]
  creatorPercent: number | null
}

export type CoinUsage = {
  asOf: string
  url: string
  /** Null for bridges, because money parked there shows no use of a product. */
  tvlUsd: number | null
  tvlChange7dPercent: number | null
  fees7dUsd: number | null
  fees30dUsd: number | null
  /** Average month within the 90 days before. Missing in older figures. */
  feesAverageMonthBeforeUsd?: number | null
  /** Days on which users paid fees. Missing in older figures. */
  feeDays?: number | null
  revenue30dUsd: number | null
  /** Part of the fees that reaches token holders, also through buybacks. Missing in older figures. */
  holdersRevenue30dUsd?: number | null
}

/** Only used to check the market cap of DEX Screener. */
export type CoinListing = { asOf: string; marketCapUsd: number | null }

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
  /** Two sources disagree about the price, so `market` is an older value. */
  hasPriceConflict?: boolean
  /** Missing in older figures; null while CoinMarketCap was never reached. */
  coinMarketCap?: CoinListing | null
  /** Nobody knows which market cap is right, so the score does not use it. */
  hasMarketCapConflict?: boolean
  /** The holders of GoPlus cannot be complete, so the score does not use them. */
  hasHolderConflict?: boolean
  /** What could not be loaded last time, in plain words. */
  problems: string[]
}

export type DataWarning = {
  code:
    | 'USAGE_NOT_FOUND'
    | 'FEES_DIFFER'
    | 'SCORE_JUMP'
    | 'SOURCE_SILENT'
    | 'REFRESH_FAILED'
    | 'CHECK_INCOMPLETE'
  /** Null when the warning is about a source. */
  coinId: string | null
  coinName: string | null
  detail: string
  firstSeenAt: string
}
/** Result of `dataCheck.ts` after the last refresh of all coins. */
export type DataCheck = { checkedAt: string; coins: number; warnings: DataWarning[] }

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
  /** Page of the working product. These three are missing in coins from before the watchlist. */
  productUrl?: string | null
  /** The same token on other chains. */
  otherAddresses?: TokenAddress[]
  holderLabels?: HolderLabel[]
  /** Decided by the server. Missing in coins from before there were groups: small caps. */
  segment?: CoinSegment
  stage?: CoinStage
  openPoints?: OpenPoint[]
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
  /** Each group has its own scale. Missing in older entries: small caps. */
  segment?: CoinSegment
  score: CoinScore
}

/** Missing data is no code on purpose: such a coin belongs on the watchlist. */
export const REJECT_CODES = [
  'CONFIRMED_SCAM',
  'NO_PRODUCT',
  'NOT_TRADABLE',
  'TOO_LARGE',
  'TOO_SMALL',
  'COPY_OR_WRAPPED',
  'USAGE_COLLAPSED',
  'TOO_WEAK',
] as const
export type RejectCode = (typeof REJECT_CODES)[number]
export type RejectedCandidate = {
  code: RejectCode
  reason: string
  /** Page that shows the reason. */
  url: string
  tokens: (TokenAddress & { name: string })[]
  /** Null: never check again. */
  recheckAt: string | null
}
/** From before the watchlist. Without an address nobody can tell which token was meant. */
export type OldRejectedCandidate = { name: string; reason: string; url?: string }
/** Neither saved nor rejected, so the next search has to look at it. */
export type OpenCandidate = TokenAddress & { name: string; reason: string }
/** Result of one search by Grok. */
export type MoonshotSearch = {
  id: string
  /** Missing in older reports: small caps. */
  segment?: CoinSegment
  finishedAt: string
  summary: string
  rejected: (RejectedCandidate | OldRejectedCandidate)[]
  sourcesFailed: string[]
  /** Missing in older reports. */
  openCandidates?: OpenCandidate[]
}

/** `NOT_LISTED`: rejected, refused by the server or left open. */
export const OUTCOME_GROUPS = ['VALIDATED', 'WATCHLIST', 'NOT_LISTED'] as const
export type OutcomeGroup = (typeof OUTCOME_GROUPS)[number]

export type OutcomeCheck = {
  days: number
  checkedAt: string
  bitcoinUsd: number
  /** `GONE`: no pool any more, counted as a total loss. `UNKNOWN`: not counted. */
  status: 'PRICED' | 'GONE' | 'UNKNOWN'
  priceUsd: number | null
}

/** Id: `<coinId>_<group>`. The first time that a coin got into this group. */
export type CoinOutcome = TokenAddress & {
  id: string
  coinId: string
  name: string
  segment: CoinSegment
  group: OutcomeGroup
  reason: CoinStage | RejectCode | 'OPEN'
  /** Null for coins outside of the list. */
  score: number | null
  startedAt: string
  priceUsd: number
  bitcoinUsd: number
  checks: OutcomeCheck[]
}

export type OutcomeResult = {
  days: number
  /** Coins with a result. */
  count: number
  medianPercent: number | null
  againstBitcoinPercent: number | null
  doubled: number
  halved: number
}
export type OutcomeSummary = {
  updatedAt: string
  segments: {
    segment: CoinSegment
    firstStartedAt: string | null
    groups: { group: OutcomeGroup; tracked: number; results: OutcomeResult[] }[]
  }[]
}
