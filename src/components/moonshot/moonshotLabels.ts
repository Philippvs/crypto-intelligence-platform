import type {
  Classification,
  EvidenceStatus,
  InvestmentProposal,
  ProjectPhase,
  ProjectStatus,
  ResearchRun,
  RunStatus,
} from '../../data/moonshotSchemas'

export const projectStatusLabels: Readonly<Record<ProjectStatus, string>> = {
  DISCOVERED: 'New, not scored',
  PENDING_REVIEW: 'Waiting for you',
  RESEARCH: 'In research',
  WATCHLIST: 'Watching',
  HIGH_PRIORITY: 'High priority',
  RISK_ALERT: 'Risk alert',
  REJECTED: 'Rejected',
  ARCHIVED: 'Archived',
}

export const projectPhaseLabels: Readonly<Record<ProjectPhase, string>> = {
  PRE_LAUNCH: 'Before launch',
  TESTNET: 'Testnet',
  PRE_TOKEN: 'No token yet',
  NEWLY_LAUNCHED: 'Newly launched',
  EARLY_TRADABLE: 'Early, tradable',
  ESTABLISHED: 'Established',
}

export const runStatusLabels: Readonly<Record<RunStatus, string>> = {
  PENDING: 'Waiting for Grok',
  RUNNING: 'Running',
  COMPLETED: 'Completed',
  PARTIAL: 'Partly completed',
  FAILED: 'Failed',
}

export const classificationLabels: Readonly<Record<Classification, string>> = {
  FACT: 'Verified fact',
  PROJECT_CLAIM: 'Project says',
  EXTERNAL_OBSERVATION: 'Others report',
  INTERPRETATION: 'AI interpretation',
  HYPOTHESIS: 'Hypothesis',
}

export const evidenceStatusLabels: Readonly<Record<EvidenceStatus, string>> = {
  VERIFIED: 'Verified',
  PROJECT_REPORTED: 'Reported by the project',
  UNVERIFIED: 'Not verified',
  CONTRADICTED: 'Contradicted',
}

export const outcomeLabels: Readonly<Record<NonNullable<ResearchRun['outcome']>, string>> = {
  PROPOSE_INVESTMENT: 'Investment proposed',
  WATCH: 'Keep watching',
  UNSUITABLE: 'Not suitable',
  RISK_ALERT: 'Risk alert',
}

export const proposalStatusLabels: Readonly<Record<InvestmentProposal['status'], string>> = {
  PENDING_APPROVAL: 'Waiting for you',
  APPROVED: 'Approved, not executed',
  REJECTED: 'Rejected',
  EXPIRED: 'Expired',
  SUPERSEDED: 'Replaced by a newer version',
  RESEARCH_REQUESTED: 'More research requested',
}

export const horizonLabels: Readonly<Record<InvestmentProposal['horizon'], string>> = {
  SHORT_TERM: 'Short term',
  MEDIUM_TERM: 'Medium term',
  LONG_TERM: 'Long term',
}

const SPELLINGS: ReadonlyMap<string, string> = new Map([
  ...['ai', 'zk', 'rwa', 'fhe', 'mpc', 'l1', 'l2', 'bsc'].map(
    (word) => [word, word.toUpperCase()] as const,
  ),
  ['depin', 'DePIN'],
  ['zkvm', 'zkVM'],
])

/** `ai-agents` → `AI agents`, `TOKEN_UNLOCKS` → `Token unlocks`, `tokenDilution` → `Token dilution` */
export function readable(code: string): string {
  const words = code
    .replace(/^other:/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[-_\s]+/)
    .map((word) => word.toLowerCase())
    .map((word) => SPELLINGS.get(word) ?? word)
  const sentence = words.join(' ')
  return sentence.charAt(0).toUpperCase() + sentence.slice(1)
}

export function formatDateTime(iso: string | undefined): string {
  if (iso === undefined) return 'never'
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

const NO_DATA = 'No data'

export function formatUsd(value: number | undefined): string {
  if (value === undefined) return NO_DATA
  return value.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    ...(value >= 100_000
      ? { notation: 'compact' as const, maximumFractionDigits: 1 }
      : { maximumFractionDigits: value < 1 ? 8 : 2 }),
  })
}

export function formatAmount(value: number | undefined): string {
  if (value === undefined) return NO_DATA
  return value.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 2 })
}

export function countOf(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}
