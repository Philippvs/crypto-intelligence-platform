import type { Classification, EvidenceStatus, ScoreFamily, SourceType } from './model'

/** Change weights only together with this version; stored scores keep the version they used. */
export const SCORE_VERSION = 'v2' as const

/** Below this share of known weight no total is published. */
export const MIN_COVERAGE = 0.5

/** Ceiling for investment dimensions that rest on social media alone. */
export const SOCIAL_ONLY_CAP = 40

/** Investment and trading: higher is better. Risk: higher is riskier. */
export const SCORE_WEIGHTS = {
  investment: {
    technology: 0.12,
    team: 0.12,
    product: 0.12,
    adoption: 0.14,
    developerActivity: 0.1,
    market: 0.1,
    tokenomics: 0.12,
    competition: 0.06,
    valuation: 0.07,
    earlyOpportunity: 0.05,
  },
  trading: {
    momentum: 0.15,
    volume: 0.15,
    liquidity: 0.2,
    marketStructure: 0.12,
    socialMomentum: 0.08,
    catalysts: 0.12,
    holderDistribution: 0.1,
    executionRisk: 0.08,
  },
  risk: {
    security: 0.2,
    liquidity: 0.18,
    holderConcentration: 0.15,
    tokenDilution: 0.15,
    teamTransparency: 0.12,
    regulatory: 0.08,
    volatility: 0.12,
  },
} as const satisfies Record<ScoreFamily, Record<string, number>>

const STATUS_WEIGHT: Readonly<Record<EvidenceStatus, number>> = {
  VERIFIED: 1,
  PROJECT_REPORTED: 0.5,
  UNVERIFIED: 0.2,
  CONTRADICTED: 0,
}

export type ResolvedEvidence = {
  /** Observation kind or finding category. */
  topic: string
  hasMetric: boolean
  classification: Classification
  sources: ReadonlyArray<{ type: SourceType; evidenceStatus: EvidenceStatus }>
}

/**
 * Ratings that sound plausible without proof: investors say nothing about the people, and a launch
 * says nothing about usage. Without fitting evidence the rating is not counted.
 */
const REQUIRED_PROOF: Readonly<
  Record<string, { fits: (evidence: ResolvedEvidence) => boolean; needs: string }>
> = {
  team: {
    fits: ({ topic }) => topic === 'TEAM',
    needs: 'evidence about the people (observation kind or finding category TEAM)',
  },
  adoption: {
    fits: ({ topic, hasMetric }) =>
      topic === 'ADOPTION' || (hasMetric && ['ONCHAIN_ACTIVITY', 'PRODUCT'].includes(topic)),
    needs:
      'a usage figure (ADOPTION finding, or ONCHAIN_ACTIVITY or PRODUCT observation with metric)',
  },
}

export type DimensionRating = {
  score: number | null
  reasoning: string
  evidenceIds: string[]
}

export type ScoredDimension = DimensionRating & {
  weight: number
  /** Set when the submitted value was lowered. */
  cappedFrom?: number
  /** Set when the submitted value was not counted because fitting evidence is missing. */
  droppedFrom?: number
}

export type FamilyResult = {
  score: number | null
  coverage: number
  dimensions: Record<string, ScoredDimension>
}

export type ScoreResult = {
  investment: FamilyResult
  trading: FamilyResult
  risk: FamilyResult
  evidenceConfidence: number | null
  dataCoverage: number
  discoveryDiversity: number
}

function evidenceConfidenceOf(evidence: readonly ResolvedEvidence[]): number {
  const values = evidence.map((item) => {
    if (item.sources.length === 0) return 0
    const statuses = item.sources.map((source) => source.evidenceStatus)
    const mean = statuses.reduce((sum, status) => sum + STATUS_WEIGHT[status], 0) / statuses.length
    const limited = statuses.includes('CONTRADICTED') ? Math.min(mean, 0.2) : mean
    return item.classification === 'HYPOTHESIS' ? limited * 0.5 : limited
  })
  return values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

export function calculateScore(
  ratings: Record<ScoreFamily, Readonly<Record<string, DimensionRating | undefined>>>,
  evidenceById: ReadonlyMap<string, ResolvedEvidence>,
): ScoreResult {
  let confidenceSum = 0
  let hasRating = false
  const sourceTypes = new Set<SourceType>()

  const family = (name: ScoreFamily): FamilyResult => {
    const dimensions: Record<string, ScoredDimension> = {}
    let known = 0
    let sum = 0
    for (const [key, weight] of Object.entries<number>(SCORE_WEIGHTS[name])) {
      const rating = ratings[name][key]
      if (rating === undefined || rating.score === null) {
        dimensions[key] = {
          score: null,
          weight,
          reasoning: rating?.reasoning ?? 'No data submitted.',
          evidenceIds: rating?.evidenceIds ?? [],
        }
        continue
      }
      const evidence = rating.evidenceIds
        .map((id) => evidenceById.get(id))
        .filter((item): item is ResolvedEvidence => item !== undefined)
      const proof = name === 'investment' ? REQUIRED_PROOF[key] : undefined
      if (proof !== undefined && !evidence.some(proof.fits)) {
        dimensions[key] = {
          score: null,
          weight,
          reasoning: `Not counted: needs ${proof.needs}. Submitted reasoning: ${rating.reasoning}`,
          evidenceIds: rating.evidenceIds,
          droppedFrom: rating.score,
        }
        continue
      }
      const sources = evidence.flatMap((item) => item.sources)
      for (const source of sources) sourceTypes.add(source.type)

      const socialOnly = sources.every((source) => source.type === 'SOCIAL')
      const capped = name === 'investment' && socialOnly && rating.score > SOCIAL_ONLY_CAP
      const score = capped ? SOCIAL_ONLY_CAP : rating.score
      dimensions[key] = {
        ...rating,
        score,
        weight,
        ...(capped ? { cappedFrom: rating.score } : {}),
      }
      known += weight
      sum += score * weight
      confidenceSum += evidenceConfidenceOf(evidence) * weight
      hasRating = true
    }
    const coverage = round(known, 4)
    return {
      score: coverage >= MIN_COVERAGE ? Math.round(sum / known) : null,
      coverage,
      dimensions,
    }
  }

  const investment = family('investment')
  const trading = family('trading')
  const risk = family('risk')
  return {
    investment,
    trading,
    risk,
    // Each family weighs 1. Missing ratings count as 0, so gaps lower the confidence.
    evidenceConfidence: hasRating ? Math.round((confidenceSum / 3) * 100) : null,
    dataCoverage: round((investment.coverage + trading.coverage + risk.coverage) / 3, 2),
    discoveryDiversity: Math.min(100, sourceTypes.size * 20),
  }
}
