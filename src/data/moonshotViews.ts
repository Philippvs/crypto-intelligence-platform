import type {
  Classification,
  InvestmentProposal,
  MoonshotFinding,
  MoonshotObservation,
  MoonshotProject,
  ProjectPhase,
  ProjectStatus,
  ResearchRun,
  RunStatus,
} from './moonshotSchemas'

export type DiscoveryFilter = {
  narrative?: string | undefined
  chain?: string | undefined
  phase?: ProjectPhase | undefined
  status?: ProjectStatus | undefined
}

const CLOSED: ReadonlySet<ProjectStatus> = new Set(['REJECTED', 'ARCHIVED'])

/** Without a status filter, rejected and archived projects stay out of the way. */
export function filterProjects(
  projects: readonly MoonshotProject[],
  filter: DiscoveryFilter,
): MoonshotProject[] {
  return projects.filter(
    (project) =>
      (filter.status === undefined
        ? !CLOSED.has(project.status)
        : project.status === filter.status) &&
      (filter.narrative === undefined || project.narratives.includes(filter.narrative)) &&
      (filter.chain === undefined || project.chains.includes(filter.chain)) &&
      (filter.phase === undefined || project.projectPhase === filter.phase),
  )
}

const TRADABLE_PHASES: ReadonlySet<ProjectPhase> = new Set([
  'NEWLY_LAUNCHED',
  'EARLY_TRADABLE',
  'ESTABLISHED',
])

/** Projects without a token cannot be bought, so their scores must not compete with the others. */
export function groupByTradability(projects: readonly MoonshotProject[]): {
  tradable: MoonshotProject[]
  notTradable: MoonshotProject[]
} {
  const sorted = [...projects].sort((a, b) => (b.investmentScore ?? -1) - (a.investmentScore ?? -1))
  return {
    tradable: sorted.filter((project) => TRADABLE_PHASES.has(project.projectPhase)),
    notTradable: sorted.filter((project) => !TRADABLE_PHASES.has(project.projectPhase)),
  }
}

export function filterOptions(projects: readonly MoonshotProject[]): {
  narratives: string[]
  chains: string[]
} {
  const sorted = (values: string[]): string[] => [...new Set(values)].sort()
  return {
    narratives: sorted(projects.flatMap((project) => project.narratives)),
    chains: sorted(projects.flatMap((project) => project.chains)),
  }
}

export const MAX_COMPARED = 4

export function toggleCompared(compared: readonly string[], projectId: string): string[] {
  if (compared.includes(projectId)) return compared.filter((id) => id !== projectId)
  return compared.length >= MAX_COMPARED ? [...compared] : [...compared, projectId]
}

export type ProjectActions = {
  approve: boolean
  reject: boolean
  requestMore: boolean
}

/** Mirrors the transitions the server allows; the server has the last word. */
export function availableActions(
  project: Pick<MoonshotProject, 'status' | 'activeResearchRunId' | 'lastResearchedAt'>,
): ProjectActions {
  const idle = project.activeResearchRunId === null
  const researched = project.lastResearchedAt !== undefined
  return {
    approve: idle && !researched,
    requestMore: idle && researched,
    reject: project.status !== 'REJECTED',
  }
}

const HIGH_RISK = 75

export function riskWarning(
  project: Pick<MoonshotProject, 'status' | 'statusReason' | 'riskScore' | 'scoreChange'>,
): string | null {
  if (project.status === 'RISK_ALERT') return project.statusReason ?? 'Research found a high risk.'
  if (project.riskScore !== undefined && project.riskScore >= HIGH_RISK) {
    return `The risk score is ${project.riskScore} of 100.`
  }
  const change = project.scoreChange?.risk
  return change !== undefined && change >= 10 ? `The risk score rose by ${change}.` : null
}

const RUN_IDLE_TIMEOUT_MS = 3 * 60 * 60 * 1000

/** The server ends such runs the next time Grok starts something. */
export function isStalled(run: { status: RunStatus; lastActivityAt: string }, now: Date): boolean {
  return (
    run.status === 'RUNNING' && now.getTime() - Date.parse(run.lastActivityAt) > RUN_IDLE_TIMEOUT_MS
  )
}

const RESEARCH_CATEGORY_COUNT = 10

/** Share of the required categories that have a finding. */
export function researchProgress(run: Pick<ResearchRun, 'status' | 'coveredCategories'>): number {
  if (run.status === 'COMPLETED') return 100
  const covered = run.coveredCategories.filter((category) => category !== 'OTHER').length
  return Math.round((covered / RESEARCH_CATEGORY_COUNT) * 100)
}

export function proposalStatusAt(
  proposal: Pick<InvestmentProposal, 'status' | 'expiresAt'>,
  now: Date,
): InvestmentProposal['status'] {
  return proposal.status === 'PENDING_APPROVAL' && Date.parse(proposal.expiresAt) <= now.getTime()
    ? 'EXPIRED'
    : proposal.status
}

export type Statement = {
  id: string
  topic: string
  statement: string
  classification: Classification
  sentiment: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL'
  sourceIds: string[]
  at: string
}

export type StatementGroups = {
  openQuestions: Statement[]
  positive: Statement[]
  negative: Statement[]
  neutral: Statement[]
}

export function groupStatements(
  observations: readonly MoonshotObservation[],
  findings: readonly MoonshotFinding[],
): StatementGroups {
  const all: Statement[] = [
    ...observations.map((row) => ({ ...row, topic: row.kind, at: row.createdAt })),
    ...findings.map((row) => ({ ...row, topic: row.category, at: row.createdAt })),
  ].sort((a, b) => b.at.localeCompare(a.at))
  const known = all.filter((row) => row.topic !== 'OPEN_QUESTION')
  return {
    openQuestions: all.filter((row) => row.topic === 'OPEN_QUESTION'),
    positive: known.filter((row) => row.sentiment === 'POSITIVE'),
    negative: known.filter((row) => row.sentiment === 'NEGATIVE'),
    neutral: known.filter((row) => row.sentiment === 'NEUTRAL'),
  }
}

/** Topics the project page always lists, so that a gap is visible. */
const EXPECTED_TOPICS: ReadonlyArray<{ label: string; topics: readonly string[] }> = [
  { label: 'Token unlocks', topics: ['TOKEN_UNLOCKS'] },
  { label: 'Holder distribution', topics: ['HOLDER_DISTRIBUTION'] },
  { label: 'On-chain activity', topics: ['ONCHAIN_ACTIVITY', 'ADOPTION'] },
  { label: 'Developer activity', topics: ['DEVELOPER_ACTIVITY', 'DEVELOPERS'] },
  { label: 'Team', topics: ['TEAM'] },
  { label: 'Investors', topics: ['INVESTORS'] },
]

export function keyTopics(
  groups: StatementGroups,
): Array<{ label: string; latest: Statement | null }> {
  const all = [...groups.positive, ...groups.negative, ...groups.neutral].sort((a, b) =>
    b.at.localeCompare(a.at),
  )
  return EXPECTED_TOPICS.map(({ label, topics }) => ({
    label,
    latest: all.find((row) => topics.includes(row.topic)) ?? null,
  }))
}

/** Links come from an agent, so only web addresses may become clickable. */
export function safeHref(url: string): string | undefined {
  return /^https?:\/\//i.test(url) ? url : undefined
}
