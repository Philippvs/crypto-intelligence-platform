import { z } from 'zod'

import {
  AGENT_IDS,
  CLASSIFICATIONS,
  EVIDENCE_STATUSES,
  FINDING_CATEGORIES,
  HORIZONS,
  LAUNCH_STATUSES,
  OBSERVATION_KINDS,
  PROJECT_PHASES,
  PROJECT_STATUSES,
  RESEARCH_OUTCOMES,
  SENTIMENTS,
  SOURCE_TYPES,
  TOP_CANDIDATE_LIMITS,
  VERDICTS,
  type ScoreFamily,
} from './model'
import { SCORE_WEIGHTS } from './scoring'

/**
 * The data contract for Grok. The MCP server publishes these same objects as tool schemas, so the
 * published contract and the validation cannot differ. Unknown fields are rejected, never dropped.
 */

const text = (max: number) => z.string().trim().min(1).max(max)
const id = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[^/]+$/, 'must be an id returned by a tool')
const url = z.string().trim().min(8).max(2000)
const isoDate = z.iso
  .datetime({ offset: true })
  .describe('ISO 8601 date-time, e.g. 2026-12-25T08:00:00Z')
const amount = z.number().nonnegative()
const runId = id.describe('Id of the RUNNING run this write belongs to (disc_…, res_… or agt_…)')
const projectId = id.describe('Project id returned by a tool. Never invent one.')
const sourceIds = z
  .array(id)
  .max(20)
  .describe('Ids returned by save_moonshot_source for the same project')

export const startDiscoverySchema = z.strictObject({
  idempotencyKey: text(80)
    .optional()
    .describe('Use "daily-YYYY-MM-DD" for the daily routine. The same key never runs twice.'),
})

export const noInputSchema = z.strictObject({})

export const runIdSchema = z.strictObject({ runId: id })

const sourceNames = z
  .array(text(80))
  .max(60)
  .describe('Source ids from requiredSources, or a short name. Only sources you really opened.')

const candidateIds = z.array(projectId).max(10)
const topCandidateIds = z.array(projectId).max(3)

export const completeDiscoverySchema = z.strictObject({
  runId: id,
  sourcesQueried: sourceNames,
  sourcesFailed: sourceNames.describe('Sources that work normally but failed during this run'),
  sourcesUnavailable: sourceNames.describe('Sources you have no access to at all'),
  noSignificantChange: z
    .boolean()
    .describe('true only when no project was discovered and nothing relevant changed'),
  errors: z.array(text(500)).max(30).default([]),
  report: z.strictObject({
    executiveSummary: text(2000),
    narratives: z.array(z.strictObject({ narrative: text(80), note: text(500) })).max(15),
    changedProjects: z.array(z.strictObject({ projectId, change: text(500) })).max(50),
    topInvestmentCandidates: topCandidateIds.describe(
      `At most 3 project ids; each needs an investment score of at least ${TOP_CANDIDATE_LIMITS.minScore}, a risk score of at most ${TOP_CANDIDATE_LIMITS.maxRisk} and a stored token that is TRADABLE. Empty is a good answer.`,
    ),
    topTradingCandidates: topCandidateIds.describe(
      `At most 3 project ids; each needs a trading score of at least ${TOP_CANDIDATE_LIMITS.minScore}, a risk score of at most ${TOP_CANDIDATE_LIMITS.maxRisk} and a stored token that is TRADABLE. Empty is a good answer.`,
    ),
    watchlistCandidates: candidateIds.describe(
      'Projects worth following; each needs a stored token that is TRADABLE',
    ),
    criticalRisks: z.array(text(500)).max(20),
    missingData: z.array(text(500)).max(30),
    screenedOut: z
      .array(z.strictObject({ name: text(120), url: url.optional(), reason: text(300) }))
      .max(15)
      .default([])
      .describe(
        'Every candidate you checked but did not save, with the reason. The next run reads this list, not the summary text.',
      ),
  }),
})

export const failRunSchema = z.strictObject({
  runId: id,
  error: text(1000).describe('What went wrong, in one or two sentences'),
})

export const listProjectsSchema = z.strictObject({
  statuses: z.array(z.enum(PROJECT_STATUSES)).max(8).optional(),
  narrative: text(80).optional(),
  chain: text(60).optional(),
  phase: z.enum(PROJECT_PHASES).optional(),
  watchlisted: z.boolean().optional(),
  search: text(200).optional().describe('Part of a name, or a website, GitHub or social URL'),
  limit: z.number().int().min(1).max(500).optional().describe('Default 200'),
})

export const projectIdSchema = z.strictObject({ projectId })

export const upsertProjectSchema = z.strictObject({
  runId,
  projectId: projectId.optional().describe('Set when updating a project you found in the list'),
  name: text(120),
  description: text(1500).describe('What the project does, in your own words, without hype'),
  website: url.optional(),
  githubUrl: url.optional().describe('Organisation or main repository'),
  docsUrl: url.optional(),
  socialUrls: z.array(url).max(10).optional().describe('Official accounts only'),
  narratives: z.array(text(60)).min(1).max(8),
  chains: z.array(text(60)).max(20).describe('Empty when the chain is not known yet'),
  projectPhase: z
    .enum(PROJECT_PHASES)
    .describe(
      'What you saw. New projects need NEWLY_LAUNCHED, EARLY_TRADABLE or ESTABLISHED: the token trades today',
    ),
  changeSummary: text(500).optional().describe('What changed since the last run'),
})

export const upsertTokenSchema = z.strictObject({
  runId,
  projectId,
  chain: text(60),
  contractAddress: text(300)
    .optional()
    .describe('Required for TRADABLE tokens unless isNative is true'),
  isNative: z.boolean().optional().describe('true for the native coin of a chain'),
  symbol: text(30).optional().describe('Display only. Never identifies a token.'),
  name: text(120).optional(),
  launchStatus: z
    .enum(LAUNCH_STATUSES)
    .describe('PRE_LAUNCH only when the project officially confirmed a token'),
  market: z
    .strictObject({
      asOf: isoDate,
      sourceIds: sourceIds.min(1),
      priceUsd: amount.optional(),
      marketCap: amount.optional(),
      fdv: amount.optional(),
      circulatingSupply: amount.optional(),
      totalSupply: amount.optional(),
      maxSupply: amount.optional(),
      liquidityUsd: amount.optional(),
      volume24hUsd: amount.optional(),
      holderCount: z.number().int().nonnegative().optional(),
    })
    .optional()
    .describe('Figures from one point in time in USD. Omit figures you do not have.'),
})

export const saveSourceSchema = z.strictObject({
  runId,
  projectId,
  type: z.enum(SOURCE_TYPES),
  url,
  title: text(300).optional(),
  publishedAt: isoDate.optional().describe('Omit when unknown'),
  retrievedAt: isoDate.describe('When you read the source'),
  evidenceStatus: z.enum(EVIDENCE_STATUSES),
  evidenceExcerpt: text(1500).optional().describe('Exact passage that supports the statement'),
  dataReference: text(500).optional().describe('Metric or query, if there is no text passage'),
  confirmedBySourceId: id
    .optional()
    .describe('Independent source that confirms a project claim; needed to mark it VERIFIED'),
})

const statement = text(1000).describe('One checkable statement')

export const saveObservationSchema = z.strictObject({
  runId,
  projectId,
  kind: z.enum(OBSERVATION_KINDS),
  statement,
  classification: z.enum(CLASSIFICATIONS),
  sentiment: z.enum(SENTIMENTS),
  sourceIds,
  metric: z
    .strictObject({ name: text(80), value: z.number(), unit: text(30) })
    .optional()
    .describe('The figure behind the statement, if there is one'),
  observedAt: isoDate,
})

export const saveFindingSchema = z.strictObject({
  runId: id.describe('Id of the RUNNING research run (res_…)'),
  category: z.enum(FINDING_CATEGORIES),
  statement,
  classification: z.enum(CLASSIFICATIONS),
  sentiment: z.enum(SENTIMENTS),
  confidence: z.number().min(0).max(1),
  sourceIds,
})

const rating = z.strictObject({
  score: z.number().min(0).max(100).nullable().describe('null when you have no data'),
  reasoning: text(600),
  evidenceIds: z
    .array(id)
    .max(20)
    .describe('Observation (obs_…) or finding (fnd_…) ids; at least one when score is set'),
})

type RatingsOf<Family extends ScoreFamily> = {
  [Dimension in keyof (typeof SCORE_WEIGHTS)[Family]]: z.ZodOptional<typeof rating>
}

function ratingsSchema<Family extends ScoreFamily>(family: Family) {
  const shape = Object.fromEntries(
    Object.keys(SCORE_WEIGHTS[family]).map((dimension) => [dimension, rating.optional()]),
  ) as RatingsOf<Family>
  return z.strictObject(shape)
}

export const saveScoreSchema = z.strictObject({
  runId,
  projectId,
  investment: ratingsSchema('investment').describe('0–100, higher is better'),
  trading: ratingsSchema('trading').describe(
    '0–100, higher is better; executionRisk 100 means easy to execute',
  ),
  risk: ratingsSchema('risk').describe('0–100, higher is RISKIER'),
})

export const historySchema = z.strictObject({
  limit: z.number().int().min(1).max(50).optional().describe('Default 14'),
})

export const saveReportSchema = z.strictObject({
  runId: id.describe('Id of the RUNNING research run (res_…)'),
  investmentThesis: text(4000).describe('Also state it when the thesis is negative'),
  riskSummary: text(3000),
  opportunities: z.array(text(500)).max(15),
  risks: z.array(text(500)).min(1).max(20),
  openQuestions: z.array(text(500)).max(20),
  verdicts: z.strictObject({
    goodProject: z.enum(VERDICTS),
    goodToken: z.enum(VERDICTS),
    goodEntryPrice: z.enum(VERDICTS),
    goodTradingOpportunity: z.enum(VERDICTS),
    sufficientLiquidity: z.enum(VERDICTS),
    acceptableRisk: z.enum(VERDICTS),
  }),
  outcome: z
    .enum(RESEARCH_OUTCOMES)
    .describe('PROPOSE_INVESTMENT is never required. UNSUITABLE is a valid result.'),
  outcomeReason: text(1000),
})

export const completeResearchSchema = z.strictObject({
  runId: id,
  sourcesQueried: sourceNames,
  sourcesFailed: sourceNames,
  missingInformation: z.array(text(500)).max(30),
  errors: z.array(text(500)).max(30).default([]),
})

export const failResearchSchema = failRunSchema.extend({
  retryable: z
    .boolean()
    .describe('true for temporary problems: a new attempt is queued (at most 3 in total)'),
})

export const agentRejectSchema = z.strictObject({
  projectId,
  runId,
  reason: text(1000),
})

export const agentWatchlistSchema = z.strictObject({
  projectId,
  reason: text(500),
})

export const createProposalSchema = z.strictObject({
  runId: id.describe('Research run (res_…) whose latest report says PROPOSE_INVESTMENT'),
  tokenId: id.describe('Token id returned by upsert_moonshot_token'),
  thesis: text(3000),
  horizon: z.enum(HORIZONS),
  positionSizePct: z.number().positive().max(100).describe('Share of the crypto portfolio in %'),
  budgetUsd: z.number().positive().max(1_000_000),
  rationale: text(2000).describe('Why this size and this time'),
  entryConditions: text(1000).optional(),
  opportunities: z.array(text(500)).min(1).max(15),
  risks: z.array(text(500)).min(1).max(20),
  invalidationConditions: z
    .array(text(500))
    .min(1)
    .max(15)
    .describe('Observable events that make the thesis wrong'),
  validForDays: z.number().int().min(1).max(30).default(7),
})

export const proposalIdSchema = z.strictObject({ proposalId: id })

export const listProposalsSchema = z.strictObject({
  projectId: projectId.optional(),
  onlyPending: z.boolean().optional(),
})

export const startAgentRunSchema = z.strictObject({
  agentId: z.enum(AGENT_IDS),
  task: text(500),
  projectId: projectId.optional(),
  parentRunId: id
    .optional()
    .describe('RUNNING research run; required for technology, onchain, market and investment'),
})

export const completeAgentRunSchema = z.strictObject({
  runId: id,
  result: text(3000),
  errors: z.array(text(500)).max(30).default([]),
})

export const agentHistorySchema = z.strictObject({
  agentId: z.enum(AGENT_IDS).optional(),
  limit: z.number().int().min(1).max(100).optional().describe('Default 20'),
})

/* User decisions: only callables use these. They are not MCP tools. */

export const approveResearchSchema = z.strictObject({
  projectId,
  reason: text(1000).optional(),
})

export const furtherResearchSchema = z.strictObject({
  projectId,
  proposalId: id.optional(),
  question: text(1000),
})

export const userRejectSchema = z.strictObject({ projectId, reason: text(1000) })

export const userWatchlistSchema = z.strictObject({ projectId, watchlisted: z.boolean() })

export const decideProposalSchema = z.strictObject({
  proposalId: id,
  version: z.number().int().positive(),
  parametersHash: text(64),
  decision: z.enum(['APPROVE', 'REJECT']),
  reason: text(1000).optional(),
})
