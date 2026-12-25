import * as v from 'valibot'

/** Read side of the documents in functions/src/domain/moonshot/model.ts. */

export const projectPhases = [
  'PRE_LAUNCH',
  'TESTNET',
  'PRE_TOKEN',
  'NEWLY_LAUNCHED',
  'EARLY_TRADABLE',
  'ESTABLISHED',
] as const
export const projectPhaseSchema = v.picklist(projectPhases)
export type ProjectPhase = v.InferOutput<typeof projectPhaseSchema>

export const projectStatuses = [
  'DISCOVERED',
  'PENDING_REVIEW',
  'RESEARCH',
  'WATCHLIST',
  'HIGH_PRIORITY',
  'RISK_ALERT',
  'REJECTED',
  'ARCHIVED',
] as const
export const projectStatusSchema = v.picklist(projectStatuses)
export type ProjectStatus = v.InferOutput<typeof projectStatusSchema>

const runStatusSchema = v.picklist(['PENDING', 'RUNNING', 'COMPLETED', 'PARTIAL', 'FAILED'])
export type RunStatus = v.InferOutput<typeof runStatusSchema>

const actorTypeSchema = v.picklist(['agent', 'user', 'system'])
const text = v.string()
const optionalText = v.optional(v.string())
const optionalNumber = v.optional(v.number())
const texts = v.array(v.string())

const scoreFields = {
  investmentScore: optionalNumber,
  tradingScore: optionalNumber,
  riskScore: optionalNumber,
  evidenceConfidence: optionalNumber,
}
export type ScoreFields = {
  investmentScore?: number | undefined
  tradingScore?: number | undefined
  riskScore?: number | undefined
  evidenceConfidence?: number | undefined
}

export const moonshotProjectSchema = v.object({
  ...scoreFields,
  id: text,
  canonicalId: text,
  name: text,
  description: text,
  website: optionalText,
  githubUrl: optionalText,
  docsUrl: optionalText,
  socialUrls: texts,
  narratives: texts,
  chains: texts,
  projectPhase: projectPhaseSchema,
  status: projectStatusSchema,
  statusReason: optionalText,
  statusChangedBy: actorTypeSchema,
  watchlisted: v.boolean(),
  watchlistedAt: optionalText,
  watchlistedBy: v.optional(actorTypeSchema),
  dataCoverage: optionalNumber,
  scoredAt: optionalText,
  scoreChange: v.optional(
    v.object({ investment: optionalNumber, trading: optionalNumber, risk: optionalNumber }),
  ),
  activeResearchRunId: v.nullable(text),
  latestResearchRunId: optionalText,
  latestProposalId: optionalText,
  firstDiscoveryRunId: optionalText,
  lastChangeSummary: optionalText,
  createdAt: text,
  updatedAt: text,
  lastDiscoveredAt: text,
  lastResearchedAt: optionalText,
})
export type MoonshotProject = v.InferOutput<typeof moonshotProjectSchema>

export const moonshotTokenSchema = v.object({
  id: text,
  projectId: text,
  symbol: optionalText,
  name: optionalText,
  chain: text,
  contractAddress: optionalText,
  addressCheck: v.picklist(['FORMAT_VALID', 'FORMAT_UNKNOWN', 'NATIVE', 'NO_CONTRACT']),
  launchStatus: v.picklist(['NOT_LAUNCHED', 'PRE_LAUNCH', 'TRADABLE', 'UNKNOWN']),
  market: v.optional(
    v.object({
      asOf: text,
      sourceIds: texts,
      priceUsd: optionalNumber,
      marketCap: optionalNumber,
      fdv: optionalNumber,
      circulatingSupply: optionalNumber,
      totalSupply: optionalNumber,
      maxSupply: optionalNumber,
      liquidityUsd: optionalNumber,
      volume24hUsd: optionalNumber,
      holderCount: optionalNumber,
    }),
  ),
  supersededByTokenId: optionalText,
  updatedAt: text,
})
export type MoonshotToken = v.InferOutput<typeof moonshotTokenSchema>

const evidenceStatusSchema = v.picklist([
  'VERIFIED',
  'PROJECT_REPORTED',
  'UNVERIFIED',
  'CONTRADICTED',
])
export type EvidenceStatus = v.InferOutput<typeof evidenceStatusSchema>

export const moonshotSourceSchema = v.object({
  id: text,
  projectId: text,
  runId: text,
  type: text,
  url: text,
  title: optionalText,
  publishedAt: optionalText,
  retrievedAt: text,
  evidenceStatus: evidenceStatusSchema,
  evidenceExcerpt: optionalText,
  dataReference: optionalText,
  createdAt: text,
})
export type MoonshotSource = v.InferOutput<typeof moonshotSourceSchema>

const classificationSchema = v.picklist([
  'FACT',
  'PROJECT_CLAIM',
  'EXTERNAL_OBSERVATION',
  'INTERPRETATION',
  'HYPOTHESIS',
])
export type Classification = v.InferOutput<typeof classificationSchema>

const statementFields = {
  id: text,
  projectId: text,
  statement: text,
  classification: classificationSchema,
  sentiment: v.picklist(['POSITIVE', 'NEGATIVE', 'NEUTRAL']),
  sourceIds: texts,
  createdAt: text,
}

export const moonshotObservationSchema = v.object({
  ...statementFields,
  runId: text,
  kind: text,
  observedAt: text,
})
export type MoonshotObservation = v.InferOutput<typeof moonshotObservationSchema>

export const moonshotFindingSchema = v.object({
  ...statementFields,
  researchRunId: text,
  category: text,
  confidence: v.number(),
})
export type MoonshotFinding = v.InferOutput<typeof moonshotFindingSchema>

const dimensionsSchema = v.record(
  text,
  v.object({
    score: v.nullable(v.number()),
    weight: v.number(),
    reasoning: text,
    evidenceIds: texts,
    cappedFrom: optionalNumber,
  }),
)

export const moonshotScoreSchema = v.object({
  ...scoreFields,
  id: text,
  projectId: text,
  runId: text,
  scoreVersion: text,
  discoveryDiversity: v.number(),
  dataCoverage: v.number(),
  coverage: v.object({ investment: v.number(), trading: v.number(), risk: v.number() }),
  dimensions: v.object({
    investment: dimensionsSchema,
    trading: dimensionsSchema,
    risk: dimensionsSchema,
  }),
  createdAt: text,
})
export type MoonshotScore = v.InferOutput<typeof moonshotScoreSchema>

export const discoveryRunSchema = v.object({
  id: text,
  status: runStatusSchema,
  startedAt: text,
  lastActivityAt: text,
  completedAt: optionalText,
  projectsDiscovered: v.number(),
  projectsUpdated: v.number(),
  discoveredProjectIds: texts,
  sourceCount: v.number(),
  sourcesQueried: texts,
  sourcesFailed: texts,
  sourcesUnavailable: texts,
  noSignificantChange: v.optional(v.boolean()),
  summary: optionalText,
  errors: texts,
  report: v.optional(
    v.object({
      narratives: v.array(v.object({ narrative: text, note: text })),
      criticalRisks: texts,
      missingData: texts,
      screenedOut: v.optional(v.array(v.object({ name: text, url: optionalText, reason: text }))),
    }),
  ),
})
export type DiscoveryRun = v.InferOutput<typeof discoveryRunSchema>

export const researchRunSchema = v.object({
  id: text,
  projectId: text,
  projectName: text,
  status: runStatusSchema,
  researchType: v.picklist(['INITIAL_DUE_DILIGENCE', 'UPDATE', 'RISK_REVIEW']),
  focus: optionalText,
  attempt: v.number(),
  requestedAt: text,
  startedAt: optionalText,
  lastActivityAt: text,
  completedAt: optionalText,
  findingsCount: v.number(),
  sourceCount: v.number(),
  coveredCategories: texts,
  uncoveredCategories: texts,
  sourcesQueried: texts,
  sourcesFailed: texts,
  investmentThesis: optionalText,
  riskSummary: optionalText,
  outcome: v.optional(v.picklist(['PROPOSE_INVESTMENT', 'WATCH', 'UNSUITABLE', 'RISK_ALERT'])),
  missingInformation: texts,
  errors: texts,
  dispatch: v.optional(
    v.object({
      status: v.picklist(['NOT_CONFIGURED', 'ACCEPTED', 'FAILED']),
      at: text,
      detail: text,
    }),
  ),
})
export type ResearchRun = v.InferOutput<typeof researchRunSchema>

const verdictSchema = v.picklist(['YES', 'NO', 'UNKNOWN'])

export const researchReportSchema = v.object({
  id: text,
  researchRunId: text,
  version: v.number(),
  investmentThesis: text,
  riskSummary: text,
  opportunities: texts,
  risks: texts,
  openQuestions: texts,
  outcomeReason: text,
  verdicts: v.object({
    goodProject: verdictSchema,
    goodToken: verdictSchema,
    goodEntryPrice: verdictSchema,
    goodTradingOpportunity: verdictSchema,
    sufficientLiquidity: verdictSchema,
    acceptableRisk: verdictSchema,
  }),
  createdAt: text,
})
export type ResearchReport = v.InferOutput<typeof researchReportSchema>

export const investmentProposalSchema = v.object({
  ...scoreFields,
  id: text,
  projectId: text,
  projectName: text,
  tokenSymbol: optionalText,
  chain: text,
  contractAddress: optionalText,
  researchRunId: text,
  version: v.number(),
  thesis: text,
  horizon: v.picklist(['SHORT_TERM', 'MEDIUM_TERM', 'LONG_TERM']),
  positionSizePct: v.number(),
  budgetUsd: v.number(),
  rationale: text,
  entryConditions: optionalText,
  opportunities: texts,
  risks: texts,
  invalidationConditions: texts,
  liquidityCheck: v.object({
    status: v.picklist(['PASS', 'WARN', 'FAIL', 'UNKNOWN']),
    reason: text,
    budgetToLiquidityPct: optionalNumber,
    asOf: optionalText,
  }),
  tradingReadiness: v.object({
    status: v.picklist(['READY', 'NOT_READY', 'UNKNOWN']),
    reason: text,
  }),
  createdAt: text,
  expiresAt: text,
  parametersHash: text,
  status: v.picklist([
    'PENDING_APPROVAL',
    'APPROVED',
    'REJECTED',
    'EXPIRED',
    'SUPERSEDED',
    'RESEARCH_REQUESTED',
  ]),
  decidedAt: optionalText,
  decisionReason: optionalText,
  executionStatus: v.literal('DISABLED'),
})
export type InvestmentProposal = v.InferOutput<typeof investmentProposalSchema>

export const moonshotDecisionSchema = v.object({
  id: text,
  kind: text,
  projectId: text,
  actor: v.object({ type: actorTypeSchema, id: text, via: optionalText }),
  reason: optionalText,
  decidedAt: text,
  proposalVersion: optionalNumber,
})
export type MoonshotDecision = v.InferOutput<typeof moonshotDecisionSchema>

export const agentRunSchema = v.object({
  id: text,
  agentId: text,
  status: runStatusSchema,
  projectId: optionalText,
  parentRunId: optionalText,
  task: text,
  result: optionalText,
  startedAt: text,
  lastActivityAt: text,
  completedAt: optionalText,
  errors: texts,
})
export type AgentRun = v.InferOutput<typeof agentRunSchema>

export const moonshotActivitySchema = v.object({
  id: text,
  at: text,
  actor: v.object({ type: actorTypeSchema, id: text, via: optionalText }),
  action: text,
  summary: text,
  projectId: optionalText,
})
export type MoonshotActivity = v.InferOutput<typeof moonshotActivitySchema>
