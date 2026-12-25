import type { z } from 'zod'

import { GROK, recordActivity, type MoonshotContext } from './context'
import type { ResearchDispatcher } from './dispatch'
import { MoonshotError } from './errors'
import type {
  agentRejectSchema,
  agentWatchlistSchema,
  approveResearchSchema,
  decideProposalSchema,
  furtherResearchSchema,
  userRejectSchema,
  userWatchlistSchema,
} from './inputs'
import type {
  Actor,
  InvestmentProposal,
  MoonshotDecision,
  MoonshotProject,
  ResearchRun,
} from './model'
import { currentProposalStatus, proposalHash } from './proposals'
import { requireProject } from './projects'
import { expireStaleRuns, loadWritableRun, newResearchRun } from './runs'
import { assertProjectTransition, assertProposalTransition } from './stateMachines'
import type { MoonshotTransaction } from './store'

const APPROVER_ROLE = 'admin'

/** `users/{uid}.role` cannot be written by clients (see firestore.rules). */
export async function requireApprover(ctx: MoonshotContext, userId: string): Promise<Actor> {
  if ((await ctx.store.getUserRole(userId)) !== APPROVER_ROLE) {
    throw new MoonshotError(
      'FORBIDDEN',
      'Your account may not decide about projects and investments. It needs the role "admin".',
    )
  }
  return { type: 'user', id: userId, ...(ctx.via === undefined ? {} : { via: ctx.via }) }
}

function newDecision(
  ctx: MoonshotContext,
  project: MoonshotProject,
  actor: Actor,
  fields: Omit<MoonshotDecision, 'id' | 'projectId' | 'actor' | 'decidedAt' | 'scoreId'>,
): MoonshotDecision {
  return {
    ...fields,
    id: `dec_${ctx.createId()}`,
    projectId: project.id,
    actor,
    decidedAt: ctx.now().toISOString(),
    scoreId: project.latestScoreId,
  }
}

async function pendingProposalOf(
  tx: MoonshotTransaction,
  project: MoonshotProject,
): Promise<InvestmentProposal | null> {
  if (project.latestProposalId === undefined) return null
  const proposal = await tx.get('moonshotProposals', project.latestProposalId)
  return proposal?.status === 'PENDING_APPROVAL' ? proposal : null
}

export type ResearchRequestResult = { run: ResearchRun; created: boolean }

async function requestResearch(
  ctx: MoonshotContext,
  dispatcher: ResearchDispatcher,
  actor: Actor,
  input: { projectId: string; reason?: string; question?: string; proposalId?: string },
): Promise<ResearchRequestResult> {
  await expireStaleRuns(ctx)
  const result = await ctx.store.runTransaction(async (tx): Promise<ResearchRequestResult> => {
    const project = await requireProject(tx, input.projectId)
    if (project.activeResearchRunId !== null) {
      const active = await tx.get('moonshotResearchRuns', project.activeResearchRunId)
      if (input.question !== undefined || active === null) {
        throw new MoonshotError('CONFLICT', 'Research on this project is already active')
      }
      return { run: active, created: false }
    }
    const pending = await pendingProposalOf(tx, project)
    if (input.proposalId !== undefined && pending?.id !== input.proposalId) {
      throw new MoonshotError('CONFLICT', 'This proposal is no longer waiting for a decision')
    }
    assertProjectTransition(project.status, 'RESEARCH')

    const decision = newDecision(ctx, project, actor, {
      kind: input.question === undefined ? 'APPROVE_RESEARCH' : 'REQUEST_FURTHER_RESEARCH',
      reason: input.question ?? input.reason,
      proposalId: pending?.id,
      proposalVersion: pending?.version,
    })
    const run = newResearchRun(ctx, {
      project,
      researchType: project.lastResearchedAt === undefined ? 'INITIAL_DUE_DILIGENCE' : 'UPDATE',
      focus: input.question,
      approvalDecisionId: decision.id,
    })
    const at = decision.decidedAt
    tx.create('moonshotDecisions', decision)
    tx.create('moonshotResearchRuns', run)
    if (pending !== null) {
      assertProposalTransition(pending.status, 'RESEARCH_REQUESTED')
      tx.set('moonshotProposals', {
        ...pending,
        status: 'RESEARCH_REQUESTED',
        decidedAt: at,
        decisionId: decision.id,
        decisionReason: decision.reason,
      })
    }
    tx.set('moonshotProjects', {
      ...project,
      status: 'RESEARCH',
      statusReason: undefined,
      statusChangedBy: 'user',
      activeResearchRunId: run.id,
      latestResearchRunId: run.id,
      updatedAt: at,
    })
    recordActivity(tx, ctx, {
      actor,
      action: decision.kind,
      summary:
        input.question === undefined
          ? `Research on ${project.name} was approved.`
          : `More research on ${project.name} was requested: ${input.question}`,
      projectId: project.id,
      entityId: run.id,
    })
    return { run, created: true }
  })
  if (!result.created) return result

  // Outside the transaction: a retried transaction must not call Grok twice.
  const dispatch = { ...(await dispatcher.notify(result.run)), at: ctx.now().toISOString() }
  const run = await ctx.store.runTransaction(async (tx) => {
    // Grok may have started the run already, so only this field is added.
    const current = await tx.get('moonshotResearchRuns', result.run.id)
    const next = { ...(current ?? result.run), dispatch }
    tx.set('moonshotResearchRuns', next)
    return next
  })
  return { run, created: true }
}

export async function approveProjectForResearch(
  ctx: MoonshotContext,
  dispatcher: ResearchDispatcher,
  userId: string,
  input: z.output<typeof approveResearchSchema>,
): Promise<ResearchRequestResult> {
  const actor = await requireApprover(ctx, userId)
  return requestResearch(ctx, dispatcher, actor, input)
}

export async function requestFurtherResearch(
  ctx: MoonshotContext,
  dispatcher: ResearchDispatcher,
  userId: string,
  input: z.output<typeof furtherResearchSchema>,
): Promise<ResearchRequestResult> {
  const actor = await requireApprover(ctx, userId)
  return requestResearch(ctx, dispatcher, actor, input)
}

export async function rejectProjectAsUser(
  ctx: MoonshotContext,
  userId: string,
  input: z.output<typeof userRejectSchema>,
): Promise<MoonshotProject> {
  const actor = await requireApprover(ctx, userId)
  return ctx.store.runTransaction(async (tx) => {
    const project = await requireProject(tx, input.projectId)
    if (project.status === 'REJECTED' && project.statusChangedBy === 'user') return project
    if (project.status !== 'REJECTED') assertProjectTransition(project.status, 'REJECTED')
    const active =
      project.activeResearchRunId === null
        ? null
        : await tx.get('moonshotResearchRuns', project.activeResearchRunId)
    const pending = await pendingProposalOf(tx, project)

    const decision = newDecision(ctx, project, actor, {
      kind: 'REJECT_PROJECT',
      reason: input.reason,
    })
    const at = decision.decidedAt
    if (active !== null && (active.status === 'PENDING' || active.status === 'RUNNING')) {
      tx.set('moonshotResearchRuns', {
        ...active,
        status: 'FAILED',
        completedAt: at,
        lastActivityAt: at,
        errors: [...active.errors, 'Stopped: you rejected the project.'],
      })
    }
    if (pending !== null) {
      assertProposalTransition(pending.status, 'REJECTED')
      tx.set('moonshotProposals', {
        ...pending,
        status: 'REJECTED',
        decidedAt: at,
        decisionId: decision.id,
        decisionReason: input.reason,
      })
    }
    return writeRejection(tx, ctx, project, decision, input.reason)
  })
}

function writeRejection(
  tx: MoonshotTransaction,
  ctx: MoonshotContext,
  project: MoonshotProject,
  decision: MoonshotDecision,
  reason: string,
): MoonshotProject {
  const next: MoonshotProject = {
    ...project,
    status: 'REJECTED',
    statusReason: reason,
    statusChangedBy: decision.actor.type,
    watchlisted: false,
    activeResearchRunId: null,
    updatedAt: decision.decidedAt,
  }
  tx.create('moonshotDecisions', decision)
  tx.set('moonshotProjects', next)
  recordActivity(tx, ctx, {
    actor: decision.actor,
    action: 'REJECT_PROJECT',
    summary: `${project.name} was rejected: ${reason}`,
    projectId: project.id,
    entityId: decision.id,
  })
  return next
}

/** Grok may sort out weak candidates, but never overrule anything the user decided. */
export async function rejectProjectAsAgent(
  ctx: MoonshotContext,
  input: z.output<typeof agentRejectSchema>,
): Promise<MoonshotProject> {
  return ctx.store.runTransaction(async (tx) => {
    const run = await loadWritableRun(tx, input.runId, input.projectId)
    const project = await requireProject(tx, input.projectId)
    if (project.status === 'REJECTED') return project
    const untouched =
      run.kind === 'discovery' &&
      project.latestResearchRunId === undefined &&
      (project.status === 'DISCOVERED' || project.status === 'PENDING_REVIEW') &&
      !project.watchlisted &&
      project.statusChangedBy !== 'user'
    if (!untouched) {
      throw new MoonshotError(
        'FORBIDDEN',
        'You may only reject new candidates during a discovery run. The user decides about this project in the app.',
      )
    }
    const decision = newDecision(ctx, project, GROK, {
      kind: 'REJECT_PROJECT',
      reason: input.reason,
    })
    return writeRejection(tx, ctx, project, decision, input.reason)
  })
}

async function changeWatchlist(
  ctx: MoonshotContext,
  actor: Actor,
  input: { projectId: string; watchlisted: boolean; reason?: string },
): Promise<MoonshotProject> {
  return ctx.store.runTransaction(async (tx) => {
    const project = await requireProject(tx, input.projectId)
    if (project.watchlisted === input.watchlisted) return project
    if (actor.type === 'agent') {
      if (input.watchlisted && (project.status === 'REJECTED' || project.status === 'ARCHIVED')) {
        throw new MoonshotError(
          'FORBIDDEN',
          `The project is ${project.status}. Only the user can bring it back.`,
        )
      }
      if (!input.watchlisted && project.watchlistedBy !== 'agent') {
        throw new MoonshotError(
          'FORBIDDEN',
          'The user added this project. Only the user can remove it.',
        )
      }
    }
    const status = input.watchlisted
      ? ['DISCOVERED', 'PENDING_REVIEW', 'REJECTED', 'ARCHIVED'].includes(project.status)
        ? 'WATCHLIST'
        : project.status
      : project.status === 'WATCHLIST'
        ? 'PENDING_REVIEW'
        : project.status
    if (status !== project.status) assertProjectTransition(project.status, status)

    const decision = newDecision(ctx, project, actor, {
      kind: input.watchlisted ? 'ADD_TO_WATCHLIST' : 'REMOVE_FROM_WATCHLIST',
      reason: input.reason,
    })
    const next: MoonshotProject = {
      ...project,
      status,
      ...(status === project.status
        ? {}
        : { statusReason: input.reason, statusChangedBy: actor.type }),
      watchlisted: input.watchlisted,
      watchlistedAt: input.watchlisted ? decision.decidedAt : undefined,
      watchlistedBy: input.watchlisted ? actor.type : undefined,
      updatedAt: decision.decidedAt,
    }
    tx.create('moonshotDecisions', decision)
    tx.set('moonshotProjects', next)
    recordActivity(tx, ctx, {
      actor,
      action: decision.kind,
      summary: `${project.name} was ${input.watchlisted ? 'added to' : 'removed from'} the watchlist.`,
      projectId: project.id,
      entityId: decision.id,
    })
    return next
  })
}

export async function setWatchlistAsUser(
  ctx: MoonshotContext,
  userId: string,
  input: z.output<typeof userWatchlistSchema>,
): Promise<MoonshotProject> {
  return changeWatchlist(ctx, await requireApprover(ctx, userId), input)
}

export async function setWatchlistAsAgent(
  ctx: MoonshotContext,
  input: z.output<typeof agentWatchlistSchema>,
  watchlisted: boolean,
): Promise<MoonshotProject> {
  return changeWatchlist(ctx, GROK, { ...input, watchlisted })
}

export async function decideProposal(
  ctx: MoonshotContext,
  userId: string,
  input: z.output<typeof decideProposalSchema>,
): Promise<InvestmentProposal> {
  const actor = await requireApprover(ctx, userId)
  const target = input.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED'
  const outcome = await ctx.store.runTransaction(async (tx) => {
    const proposal = await tx.get('moonshotProposals', input.proposalId)
    if (proposal === null) throw new MoonshotError('NOT_FOUND', 'This proposal does not exist')
    if (
      proposal.version !== input.version ||
      proposal.parametersHash !== input.parametersHash ||
      proposalHash(proposal) !== proposal.parametersHash
    ) {
      throw new MoonshotError(
        'CONFLICT',
        'The proposal is not the one you were shown. Reload the page and check it again.',
      )
    }
    if (proposal.status === target) return { proposal, expired: false }
    if (currentProposalStatus(proposal, ctx.now()) === 'EXPIRED') {
      const expired: InvestmentProposal = { ...proposal, status: 'EXPIRED' }
      if (proposal.status !== 'EXPIRED') tx.set('moonshotProposals', expired)
      return { proposal: expired, expired: true }
    }
    assertProposalTransition(proposal.status, target)
    const project = await requireProject(tx, proposal.projectId)
    if (target === 'APPROVED' && ['REJECTED', 'ARCHIVED'].includes(project.status)) {
      throw new MoonshotError('INVALID_STATE', `The project is ${project.status}`)
    }

    const decision = newDecision(ctx, project, actor, {
      kind: target === 'APPROVED' ? 'APPROVE_PROPOSAL' : 'REJECT_PROPOSAL',
      reason: input.reason,
      proposalId: proposal.id,
      proposalVersion: proposal.version,
      parametersHash: proposal.parametersHash,
      approvedParameters:
        target === 'APPROVED'
          ? {
              tokenId: proposal.tokenId,
              chain: proposal.chain,
              contractAddress: proposal.contractAddress,
              budgetUsd: proposal.budgetUsd,
              positionSizePct: proposal.positionSizePct,
              horizon: proposal.horizon,
            }
          : undefined,
    })
    const next: InvestmentProposal = {
      ...proposal,
      status: target,
      decidedAt: decision.decidedAt,
      decisionId: decision.id,
      decisionReason: input.reason,
    }
    tx.create('moonshotDecisions', decision)
    tx.set('moonshotProposals', next)
    recordActivity(tx, ctx, {
      actor,
      action: decision.kind,
      summary: `Proposal ${proposal.version} for ${project.name} was ${target === 'APPROVED' ? 'approved. Nothing was bought: execution is disabled' : 'rejected'}.`,
      projectId: project.id,
      entityId: proposal.id,
    })
    return { proposal: next, expired: false }
  })
  // Thrown after the transaction, so that EXPIRED stays stored.
  if (outcome.expired) {
    throw new MoonshotError('INVALID_STATE', 'This proposal has expired. Request new research.')
  }
  return outcome.proposal
}
