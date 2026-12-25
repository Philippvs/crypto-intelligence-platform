import { MoonshotError } from './errors'
import type { ProjectStatus, ProposalStatus, RunStatus } from './model'

export const PROJECT_TRANSITIONS: Readonly<Record<ProjectStatus, readonly ProjectStatus[]>> = {
  DISCOVERED: ['PENDING_REVIEW', 'RESEARCH', 'WATCHLIST', 'REJECTED', 'ARCHIVED'],
  PENDING_REVIEW: ['RESEARCH', 'WATCHLIST', 'REJECTED', 'ARCHIVED'],
  // Back to review when research failed for good or found the project unsuitable.
  RESEARCH: ['PENDING_REVIEW', 'WATCHLIST', 'HIGH_PRIORITY', 'RISK_ALERT', 'REJECTED', 'ARCHIVED'],
  WATCHLIST: ['PENDING_REVIEW', 'RESEARCH', 'REJECTED', 'ARCHIVED'],
  HIGH_PRIORITY: ['RESEARCH', 'REJECTED', 'ARCHIVED'],
  RISK_ALERT: ['RESEARCH', 'REJECTED', 'ARCHIVED'],
  // Only a user decision leaves these two.
  REJECTED: ['RESEARCH', 'WATCHLIST'],
  ARCHIVED: ['RESEARCH', 'WATCHLIST'],
}

export const RUN_TRANSITIONS: Readonly<Record<RunStatus, readonly RunStatus[]>> = {
  PENDING: ['RUNNING', 'FAILED'],
  RUNNING: ['COMPLETED', 'PARTIAL', 'FAILED'],
  COMPLETED: [],
  PARTIAL: [],
  FAILED: [],
}

export const PROPOSAL_TRANSITIONS: Readonly<Record<ProposalStatus, readonly ProposalStatus[]>> = {
  PENDING_APPROVAL: ['APPROVED', 'REJECTED', 'EXPIRED', 'SUPERSEDED', 'RESEARCH_REQUESTED'],
  APPROVED: [],
  REJECTED: [],
  EXPIRED: [],
  SUPERSEDED: [],
  RESEARCH_REQUESTED: [],
}

function assertTransition<Status extends string>(
  kind: string,
  table: Readonly<Record<Status, readonly Status[]>>,
  from: Status,
  to: Status,
): void {
  if (table[from].includes(to)) return
  throw new MoonshotError('INVALID_STATE', `${kind} cannot change from ${from} to ${to}`)
}

export function assertProjectTransition(from: ProjectStatus, to: ProjectStatus): void {
  assertTransition('Project', PROJECT_TRANSITIONS, from, to)
}

export function assertRunTransition(from: RunStatus, to: RunStatus): void {
  assertTransition('Run', RUN_TRANSITIONS, from, to)
}

export function assertProposalTransition(from: ProposalStatus, to: ProposalStatus): void {
  assertTransition('Proposal', PROPOSAL_TRANSITIONS, from, to)
}
