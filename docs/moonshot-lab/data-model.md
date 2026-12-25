# Moonshot Lab: data model

All collections are top-level in Firestore. Signed-in accounts can read them, except `moonshotProjectKeys`. No client can write: data comes from the MCP tools and from the decision callables, both through the Admin SDK.

## Collections

| Collection                | One document is                             | Id                           | Changes                           |
| ------------------------- | ------------------------------------------- | ---------------------------- | --------------------------------- |
| `moonshotProjects`        | Current state of a project                  | `prj_…`                      | Updated; old version in revisions |
| `moonshotProjectKeys`     | A link that belongs to exactly one project  | hash of the link             | Never                             |
| `moonshotTokens`          | A token on one chain                        | `tok_<chain>_<address hash>` | Updated; old version in revisions |
| `moonshotRevisions`       | An earlier version of a project or token    | entity and revision          | Never                             |
| `moonshotSources`         | Evidence with URL, excerpt and status       | `src_<content hash>`         | Never                             |
| `moonshotObservations`    | A statement from discovery or monitoring    | `obs_<content hash>`         | Never                             |
| `moonshotFindings`        | A statement from research                   | `fnd_<content hash>`         | Never                             |
| `moonshotScores`          | One rating with weights and reasons         | `scr_<content hash>`         | Never                             |
| `moonshotDiscoveryRuns`   | A discovery run with its report             | `disc_…`                     | Until finished                    |
| `moonshotResearchRuns`    | An approved research order and its progress | `res_…`                      | Until finished                    |
| `moonshotResearchReports` | One version of thesis, risks and verdicts   | `rep_<content hash>`         | Never                             |
| `moonshotProposals`       | One version of an investment proposal       | `prp_<content hash>`         | Status and decision only          |
| `moonshotDecisions`       | A decision with person, time and basis      | generated                    | Never                             |
| `moonshotAgentRuns`       | A task of a specialist or monitoring role   | `agt_…`                      | Until finished                    |
| `moonshotActivity`        | A line in the audit history                 | generated                    | Never                             |

The app also reads `users/{uid}.role` to decide who may decide.

## Rules that the server enforces

- **Projects are identified by links.** Website host, GitHub path and social handle each belong to one project. Names only produce a duplicate warning.
- **Tokens are identified by chain and contract address.** The symbol is display text.
- **Addresses:** the format is checked per chain. Ethereum checksums and the existence of the contract are not checked.
- **Market figures** are stored as one group with one date, so old and new figures never mix.
- **A FACT needs a VERIFIED source.** Project websites, documentation and social media are VERIFIED only with an independent source.
- **Missing data stays missing.** It is never stored as zero.

## Scores (version `v1`)

Grok rates single dimensions from 0 to 100 with reasons and evidence. The server calculates totals.

| Investment              | Trading                  | Risk (higher is riskier)  |
| ----------------------- | ------------------------ | ------------------------- |
| `adoption` 14%          | `liquidity` 20%          | `security` 20%            |
| `technology` 12%        | `momentum` 15%           | `liquidity` 18%           |
| `team` 12%              | `volume` 15%             | `holderConcentration` 15% |
| `product` 12%           | `marketStructure` 12%    | `tokenDilution` 15%       |
| `tokenomics` 12%        | `catalysts` 12%          | `teamTransparency` 12%    |
| `developerActivity` 10% | `holderDistribution` 10% | `volatility` 12%          |
| `market` 10%            | `socialMomentum` 8%      | `regulatory` 8%           |
| `valuation` 7%          | `executionRisk` 8%       |                           |
| `competition` 6%        |                          |                           |
| `earlyOpportunity` 5%   |                          |                           |

- A total needs data for at least 50% of its weight. Otherwise it is missing.
- `team` counts only with evidence about the people. `adoption` counts only with a usage figure. Otherwise the rating is kept as `droppedFrom` and counts as missing.
- An investment rating that rests only on social media is lowered to 40.
- **Evidence** (`evidenceConfidence`) weighs the sources behind the ratings: VERIFIED 100%, PROJECT_REPORTED 50%, UNVERIFIED 20%, CONTRADICTED 0%. Hypotheses count half. Missing ratings count as 0%, so 100% needs solid evidence for every dimension of all three scores.
- **Source diversity** (`discoveryDiversity`) is 20 points per type of source, up to 100.
- Press releases count as statements of the project and cannot be VERIFIED alone.
- Each score keeps its weights and version. Totals of different versions are not compared. Change weights in `functions/src/domain/moonshot/scoring.ts` together with `SCORE_VERSION`.

The weights are a first proposal and not tested against past results.

## Types

Copied from `functions/src/domain/moonshot/model.ts` by `pnpm docs:moonshot`.

<!-- generated: types -->

```ts
/** Stored documents. Dates are ISO strings, as in every other collection of this app. */

export const PROJECT_PHASES = [
  'PRE_LAUNCH',
  'TESTNET',
  'PRE_TOKEN',
  'NEWLY_LAUNCHED',
  'EARLY_TRADABLE',
  'ESTABLISHED',
] as const
export type ProjectPhase = (typeof PROJECT_PHASES)[number]

/** Discovery adds only projects whose token can be bought today. Older ones stay stored. */
export const TRADABLE_PHASES: readonly ProjectPhase[] = [
  'NEWLY_LAUNCHED',
  'EARLY_TRADABLE',
  'ESTABLISHED',
]

/** What a project needs before discovery may name it as a top candidate. */
export const TOP_CANDIDATE_LIMITS = { minScore: 65, maxRisk: 60 } as const

export const PROJECT_STATUSES = [
  'DISCOVERED',
  'PENDING_REVIEW',
  'RESEARCH',
  'WATCHLIST',
  'HIGH_PRIORITY',
  'RISK_ALERT',
  'REJECTED',
  'ARCHIVED',
] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

export const LAUNCH_STATUSES = ['NOT_LAUNCHED', 'PRE_LAUNCH', 'TRADABLE', 'UNKNOWN'] as const
export type LaunchStatus = (typeof LAUNCH_STATUSES)[number]

export const SOURCE_TYPES = [
  'OFFICIAL_WEBSITE',
  'DOCUMENTATION',
  'GITHUB',
  'SOCIAL',
  'ON_CHAIN',
  'MARKET_DATA',
  'RESEARCH',
  'NEWS',
  'OTHER',
] as const
export type SourceType = (typeof SOURCE_TYPES)[number]

export const EVIDENCE_STATUSES = [
  'VERIFIED',
  'PROJECT_REPORTED',
  'UNVERIFIED',
  'CONTRADICTED',
] as const
export type EvidenceStatus = (typeof EVIDENCE_STATUSES)[number]

export const CLASSIFICATIONS = [
  'FACT',
  'PROJECT_CLAIM',
  'EXTERNAL_OBSERVATION',
  'INTERPRETATION',
  'HYPOTHESIS',
] as const
export type Classification = (typeof CLASSIFICATIONS)[number]

export const SENTIMENTS = ['POSITIVE', 'NEGATIVE', 'NEUTRAL'] as const
export type Sentiment = (typeof SENTIMENTS)[number]

export const OBSERVATION_KINDS = [
  'TOKEN_UNLOCKS',
  'HOLDER_DISTRIBUTION',
  'ONCHAIN_ACTIVITY',
  'DEVELOPER_ACTIVITY',
  'SOCIAL_MOMENTUM',
  'MARKET',
  'LIQUIDITY',
  'PRODUCT',
  'TEAM',
  'INVESTORS',
  'CATALYST',
  'RISK',
  'OPEN_QUESTION',
  'OTHER',
] as const
export type ObservationKind = (typeof OBSERVATION_KINDS)[number]

export const FINDING_CATEGORIES = [
  'TECHNOLOGY',
  'TEAM',
  'PRODUCT',
  'ADOPTION',
  'TOKENOMICS',
  'MARKET',
  'DEVELOPERS',
  'COMPETITION',
  'VALUATION',
  'SECURITY',
  'OTHER',
] as const
export type FindingCategory = (typeof FINDING_CATEGORIES)[number]

/** A first due diligence without findings in one of these is stored as PARTIAL. */
export const REQUIRED_CATEGORIES: readonly FindingCategory[] = FINDING_CATEGORIES.filter(
  (category) => category !== 'OTHER',
)

export const RUN_STATUSES = ['PENDING', 'RUNNING', 'COMPLETED', 'PARTIAL', 'FAILED'] as const
export type RunStatus = (typeof RUN_STATUSES)[number]

export const RESEARCH_TYPES = ['INITIAL_DUE_DILIGENCE', 'UPDATE', 'RISK_REVIEW'] as const
export type ResearchType = (typeof RESEARCH_TYPES)[number]

export const RESEARCH_OUTCOMES = [
  'PROPOSE_INVESTMENT',
  'WATCH',
  'UNSUITABLE',
  'RISK_ALERT',
] as const
export type ResearchOutcome = (typeof RESEARCH_OUTCOMES)[number]

export const PROPOSAL_STATUSES = [
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'EXPIRED',
  'SUPERSEDED',
  'RESEARCH_REQUESTED',
] as const
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number]

export const HORIZONS = ['SHORT_TERM', 'MEDIUM_TERM', 'LONG_TERM'] as const
export type Horizon = (typeof HORIZONS)[number]

export const VERDICTS = ['YES', 'NO', 'UNKNOWN'] as const
export type Verdict = (typeof VERDICTS)[number]

export type ScoreFamily = 'investment' | 'trading' | 'risk'

export type Actor =
  | { type: 'agent'; id: 'grok_mcp' }
  /** Without `via`, the user decided in the app. */
  | { type: 'user'; id: string; via?: 'chatgpt' }
  | { type: 'system'; id: 'run_timeout' }

export type MoonshotProject = {
  id: string
  canonicalId: string
  nameKey: string
  name: string
  description: string
  website?: string
  githubUrl?: string
  docsUrl?: string
  socialUrls: string[]
  narratives: string[]
  chains: string[]
  projectPhase: ProjectPhase
  status: ProjectStatus
  statusReason?: string
  statusChangedBy: Actor['type']
  watchlisted: boolean
  watchlistedAt?: string
  watchlistedBy?: Actor['type']
  /** Copied from the latest score for lists. Missing means: not enough data. */
  investmentScore?: number
  tradingScore?: number
  riskScore?: number
  evidenceConfidence?: number
  dataCoverage?: number
  latestScoreId?: string
  scoredAt?: string
  scoreChange?: { investment?: number; trading?: number; risk?: number }
  activeResearchRunId: string | null
  latestResearchRunId?: string
  latestProposalId?: string
  firstDiscoveryRunId?: string
  lastChangeSummary?: string
  revision: number
  createdAt: string
  updatedAt: string
  lastDiscoveredAt: string
  lastResearchedAt?: string
}

export type ProjectKey = { id: string; key: string; projectId: string }

/** Figures of one point in time. Replaced as a whole, so old and new never mix. */
export type TokenMarket = {
  asOf: string
  sourceIds: string[]
  priceUsd?: number
  marketCap?: number
  fdv?: number
  circulatingSupply?: number
  totalSupply?: number
  maxSupply?: number
  liquidityUsd?: number
  volume24hUsd?: number
  holderCount?: number
}

export type MoonshotToken = {
  id: string
  projectId: string
  symbol?: string
  name?: string
  chain: string
  /** Missing only while no contract exists or for a chain's native coin. */
  contractAddress?: string
  addressCheck: 'FORMAT_VALID' | 'FORMAT_UNKNOWN' | 'NATIVE' | 'NO_CONTRACT'
  launchStatus: LaunchStatus
  market?: TokenMarket
  supersededByTokenId?: string
  revision: number
  createdAt: string
  updatedAt: string
}

/** Earlier version of a project or token, written whenever the head changes. */
export type MoonshotRevision = {
  id: string
  entity: 'project' | 'token'
  entityId: string
  projectId: string
  revision: number
  snapshot: MoonshotProject | MoonshotToken
  replacedAt: string
  replacedBy: Actor
  replacedInRunId: string
}

export type MoonshotSource = {
  id: string
  projectId: string
  runId: string
  type: SourceType
  url: string
  title?: string
  publishedAt?: string
  retrievedAt: string
  evidenceStatus: EvidenceStatus
  evidenceExcerpt?: string
  dataReference?: string
  confirmedBySourceId?: string
  createdAt: string
}

export type MoonshotObservation = {
  id: string
  projectId: string
  runId: string
  kind: ObservationKind
  statement: string
  classification: Classification
  sentiment: Sentiment
  sourceIds: string[]
  metric?: { name: string; value: number; unit: string }
  observedAt: string
  createdAt: string
}

export type MoonshotFinding = {
  id: string
  projectId: string
  researchRunId: string
  category: FindingCategory
  statement: string
  classification: Classification
  sentiment: Sentiment
  confidence: number
  sourceIds: string[]
  createdAt: string
}

export type MoonshotScore = {
  id: string
  projectId: string
  runId: string
  scoreVersion: string
  investmentScore?: number
  tradingScore?: number
  riskScore?: number
  evidenceConfidence?: number
  discoveryDiversity: number
  dataCoverage: number
  coverage: Record<ScoreFamily, number>
  dimensions: Record<
    ScoreFamily,
    Record<
      string,
      {
        score: number | null
        weight: number
        reasoning: string
        evidenceIds: string[]
        cappedFrom?: number
        droppedFrom?: number
      }
    >
  >
  previousScoreId?: string
  createdAt: string
}

export type DiscoveryReport = {
  executiveSummary: string
  narratives: Array<{ narrative: string; note: string }>
  changedProjects: Array<{ projectId: string; change: string }>
  topInvestmentCandidates: string[]
  topTradingCandidates: string[]
  watchlistCandidates: string[]
  criticalRisks: string[]
  missingData: string[]
  /** Checked but not saved, so that the next run does not start from zero. Missing in old runs. */
  screenedOut?: Array<{ name: string; url?: string; reason: string }>
}

type RunBase = {
  id: string
  status: RunStatus
  startedAt?: string
  lastActivityAt: string
  completedAt?: string
  errors: string[]
}

export type DiscoveryRun = RunBase & {
  idempotencyKey?: string
  startedAt: string
  discoveredProjectIds: string[]
  updatedProjectIds: string[]
  projectsDiscovered: number
  projectsUpdated: number
  sourceCount: number
  observationCount: number
  scoreCount: number
  sourcesQueried: string[]
  sourcesFailed: string[]
  sourcesUnavailable: string[]
  noSignificantChange?: boolean
  summary?: string
  report?: DiscoveryReport
}

export type ResearchDispatch = {
  status: 'NOT_CONFIGURED' | 'ACCEPTED' | 'FAILED'
  at: string
  detail: string
}

export type ResearchRun = RunBase & {
  projectId: string
  projectName: string
  researchType: ResearchType
  /** Question from the user that this run must answer. */
  focus?: string
  /** User decision that allows this run. */
  approvalDecisionId: string
  attempt: number
  previousRunId?: string
  requestedAt: string
  findingsCount: number
  sourceCount: number
  coveredCategories: FindingCategory[]
  uncoveredCategories: FindingCategory[]
  sourcesQueried: string[]
  sourcesFailed: string[]
  investmentThesis?: string
  riskSummary?: string
  outcome?: ResearchOutcome
  latestReportId?: string
  reportVersion: number
  missingInformation: string[]
  dispatch?: ResearchDispatch
}

export type ResearchReport = {
  id: string
  projectId: string
  researchRunId: string
  version: number
  previousReportId?: string
  investmentThesis: string
  riskSummary: string
  opportunities: string[]
  risks: string[]
  openQuestions: string[]
  outcome: ResearchOutcome
  outcomeReason: string
  verdicts: {
    goodProject: Verdict
    goodToken: Verdict
    goodEntryPrice: Verdict
    goodTradingOpportunity: Verdict
    sufficientLiquidity: Verdict
    acceptableRisk: Verdict
  }
  createdAt: string
}

export type LiquidityCheck = {
  status: 'PASS' | 'WARN' | 'FAIL' | 'UNKNOWN'
  reason: string
  budgetToLiquidityPct?: number
  liquidityUsd?: number
  volume24hUsd?: number
  asOf?: string
}

export type InvestmentProposal = {
  id: string
  projectId: string
  projectName: string
  tokenId: string
  tokenSymbol?: string
  chain: string
  contractAddress?: string
  researchRunId: string
  reportId: string
  scoreId: string
  version: number
  previousProposalId?: string
  thesis: string
  horizon: Horizon
  positionSizePct: number
  budgetUsd: number
  rationale: string
  entryConditions?: string
  opportunities: string[]
  risks: string[]
  invalidationConditions: string[]
  liquidityCheck: LiquidityCheck
  tradingReadiness: { status: 'READY' | 'NOT_READY' | 'UNKNOWN'; reason: string }
  investmentScore?: number
  tradingScore?: number
  riskScore?: number
  evidenceConfidence?: number
  createdAt: string
  expiresAt: string
  /** Hash of everything above. An approval names it, so it covers exactly this content. */
  parametersHash: string
  status: ProposalStatus
  decidedAt?: string
  decisionId?: string
  decisionReason?: string
  /** No code in this app can execute a proposal. */
  executionStatus: 'DISABLED'
}

export type MoonshotDecision = {
  id: string
  kind:
    | 'APPROVE_RESEARCH'
    | 'REQUEST_FURTHER_RESEARCH'
    | 'REJECT_PROJECT'
    | 'ADD_TO_WATCHLIST'
    | 'REMOVE_FROM_WATCHLIST'
    | 'APPROVE_PROPOSAL'
    | 'REJECT_PROPOSAL'
  projectId: string
  actor: Actor
  reason?: string
  decidedAt: string
  /** Scores the decision was based on, to judge it later. */
  scoreId?: string
  proposalId?: string
  proposalVersion?: number
  parametersHash?: string
  approvedParameters?: {
    tokenId: string
    chain: string
    contractAddress?: string
    budgetUsd: number
    positionSizePct: number
    horizon: Horizon
  }
}

export const AGENT_IDS = [
  'discovery',
  'research',
  'technology',
  'onchain',
  'market',
  'investment',
  'monitoring',
  'execution',
] as const
export type AgentId = (typeof AGENT_IDS)[number]

export type AgentRun = RunBase & {
  agentId: AgentId
  startedAt: string
  projectId?: string
  parentRunId?: string
  task: string
  result?: string
}

export type MoonshotActivity = {
  id: string
  at: string
  actor: Actor
  action: string
  summary: string
  projectId?: string
  entityId?: string
}

export type MoonshotCollections = {
  moonshotProjects: MoonshotProject
  moonshotProjectKeys: ProjectKey
  moonshotTokens: MoonshotToken
  moonshotRevisions: MoonshotRevision
  moonshotSources: MoonshotSource
  moonshotObservations: MoonshotObservation
  moonshotFindings: MoonshotFinding
  moonshotScores: MoonshotScore
  moonshotDiscoveryRuns: DiscoveryRun
  moonshotResearchRuns: ResearchRun
  moonshotResearchReports: ResearchReport
  moonshotProposals: InvestmentProposal
  moonshotDecisions: MoonshotDecision
  moonshotAgentRuns: AgentRun
  moonshotActivity: MoonshotActivity
}
```
