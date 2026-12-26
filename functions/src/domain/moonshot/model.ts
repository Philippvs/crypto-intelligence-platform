/** `users/{uid}.role` decides who may change anything here. Grok only has its own tools. */
export const COIN_MARKS = ['NONE', 'FAVORITE', 'HIDDEN'] as const
export type CoinMark = (typeof COIN_MARKS)[number]

/** Each part gives 0 to 20 points, so the total is out of 100. */
export const SCORE_PARTS = ['product', 'adoption', 'team', 'tokenomics', 'upside'] as const
export type ScorePart = (typeof SCORE_PARTS)[number]
/** `points` is null when there is no evidence. It then adds nothing to the total. */
export type ScoreRating = { points: number | null; reason: string }
export type CoinScore = { total: number; parts: Record<ScorePart, ScoreRating> }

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
  creatorPercent: number | null
}

export type CoinUsage = {
  asOf: string
  url: string
  tvlUsd: number | null
  tvlChange7dPercent: number | null
  fees30dUsd: number | null
  revenue30dUsd: number | null
}

/** Loaded by the server itself, never taken from an agent. */
export type CoinFigures = {
  market: CoinMarket
  security: CoinSecurity | null
  usage: CoinUsage | null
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

export type RejectedCandidate = { name: string; reason: string; url?: string }
/** Result of one search by Grok. */
export type MoonshotSearch = {
  id: string
  finishedAt: string
  summary: string
  rejected: RejectedCandidate[]
  sourcesFailed: string[]
}
