import { recordActivity, type MoonshotContext } from './context'
import { MoonshotError } from './errors'
import type {
  Actor,
  AgentRun,
  DiscoveryRun,
  FindingCategory,
  MoonshotProject,
  ResearchRun,
} from './model'
import { assertProjectTransition, assertRunTransition } from './stateMachines'
import type { MoonshotTransaction } from './store'

/** A run without any write for this long counts as abandoned. */
export const RUN_IDLE_TIMEOUT_MS = 3 * 60 * 60 * 1000
export const MAX_RESEARCH_ATTEMPTS = 3

export type WritableRun =
  | { kind: 'discovery'; run: DiscoveryRun }
  | { kind: 'research'; run: ResearchRun }
  | { kind: 'agent'; run: AgentRun }

export async function loadRun(
  reader: Pick<MoonshotTransaction, 'get'>,
  runId: string,
): Promise<WritableRun> {
  if (runId.startsWith('disc_')) {
    const run = await reader.get('moonshotDiscoveryRuns', runId)
    if (run !== null) return { kind: 'discovery', run }
  } else if (runId.startsWith('res_')) {
    const run = await reader.get('moonshotResearchRuns', runId)
    if (run !== null) return { kind: 'research', run }
  } else if (runId.startsWith('agt_')) {
    const run = await reader.get('moonshotAgentRuns', runId)
    if (run !== null) return { kind: 'agent', run }
  }
  throw new MoonshotError(
    'NOT_FOUND',
    `Run ${runId} does not exist. Use the runId a start tool returned.`,
  )
}

/** Loads a run that may receive data, optionally for one project. */
export async function loadWritableRun(
  tx: MoonshotTransaction,
  runId: string,
  projectId?: string,
): Promise<WritableRun> {
  const loaded = await loadRun(tx, runId)
  const { run } = loaded
  if (run.status !== 'RUNNING') {
    throw new MoonshotError(
      'INVALID_STATE',
      `Run ${runId} is ${run.status} and accepts no more data`,
    )
  }
  if (loaded.kind === 'agent' && loaded.run.agentId !== 'monitoring') {
    throw new MoonshotError(
      'INVALID_STATE',
      `Save data of the ${loaded.run.agentId} agent under its research run ${loaded.run.parentRunId ?? ''}`,
    )
  }
  if (loaded.kind !== 'discovery' && projectId !== undefined) {
    const allowed = loaded.run.projectId
    if (allowed !== undefined && allowed !== projectId) {
      throw new MoonshotError(
        'CONFLICT',
        `Run ${runId} belongs to project ${allowed}, not ${projectId}`,
      )
    }
  }
  return loaded
}

export type RunEffect =
  | { type: 'touch' }
  | { type: 'source' }
  | { type: 'observation' }
  | { type: 'score' }
  | { type: 'finding'; category: FindingCategory }
  | { type: 'project'; projectId: string; outcome: 'CREATED' | 'UPDATED' }

/** Counters come from the writes themselves; Grok never reports them. */
export function applyRunEffect(
  tx: MoonshotTransaction,
  ctx: MoonshotContext,
  loaded: WritableRun,
  effect: RunEffect,
): void {
  const lastActivityAt = ctx.now().toISOString()
  if (loaded.kind === 'agent') {
    tx.set('moonshotAgentRuns', { ...loaded.run, lastActivityAt })
    return
  }
  if (loaded.kind === 'research') {
    const run = { ...loaded.run, lastActivityAt }
    if (effect.type === 'source') run.sourceCount += 1
    if (effect.type === 'finding') {
      run.findingsCount += 1
      run.coveredCategories = [...new Set([...run.coveredCategories, effect.category])]
    }
    tx.set('moonshotResearchRuns', run)
    return
  }
  const run = { ...loaded.run, lastActivityAt }
  if (effect.type === 'source') run.sourceCount += 1
  if (effect.type === 'observation') run.observationCount += 1
  if (effect.type === 'score') run.scoreCount += 1
  if (effect.type === 'project') {
    if (effect.outcome === 'CREATED') {
      run.discoveredProjectIds = [...run.discoveredProjectIds, effect.projectId]
    } else if (
      !run.discoveredProjectIds.includes(effect.projectId) &&
      !run.updatedProjectIds.includes(effect.projectId)
    ) {
      run.updatedProjectIds = [...run.updatedProjectIds, effect.projectId]
    }
    run.projectsDiscovered = run.discoveredProjectIds.length
    run.projectsUpdated = run.updatedProjectIds.length
  }
  tx.set('moonshotDiscoveryRuns', run)
}

/** Ends a research run and either queues the next attempt or returns the project to review. */
export function writeResearchFailure(
  tx: MoonshotTransaction,
  ctx: MoonshotContext,
  input: {
    run: ResearchRun
    project: MoonshotProject
    error: string
    retryable: boolean
    actor: Actor
  },
): { failed: ResearchRun; retry: ResearchRun | null } {
  const { run, project, actor } = input
  assertRunTransition(run.status, 'FAILED')
  const at = ctx.now().toISOString()
  const failed: ResearchRun = {
    ...run,
    status: 'FAILED',
    completedAt: at,
    lastActivityAt: at,
    errors: [...run.errors, input.error],
  }
  const retry: ResearchRun | null =
    input.retryable && run.attempt < MAX_RESEARCH_ATTEMPTS
      ? {
          ...newResearchRun(ctx, {
            project,
            researchType: run.researchType,
            focus: run.focus,
            approvalDecisionId: run.approvalDecisionId,
          }),
          attempt: run.attempt + 1,
          previousRunId: run.id,
        }
      : null

  tx.set('moonshotResearchRuns', failed)
  if (retry !== null) tx.create('moonshotResearchRuns', retry)

  const next: MoonshotProject = {
    ...project,
    activeResearchRunId: retry?.id ?? null,
    latestResearchRunId: retry?.id ?? run.id,
    updatedAt: at,
  }
  if (retry === null && project.status === 'RESEARCH') {
    assertProjectTransition(project.status, 'PENDING_REVIEW')
    next.status = 'PENDING_REVIEW'
    next.statusReason = `Research failed: ${input.error}`
    next.statusChangedBy = actor.type
  }
  tx.set('moonshotProjects', next)
  recordActivity(tx, ctx, {
    actor,
    action: 'RESEARCH_FAILED',
    summary: `Research on ${project.name} failed (attempt ${run.attempt}): ${input.error}${retry === null ? '' : ' A new attempt is queued.'}`,
    projectId: project.id,
    entityId: run.id,
  })
  return { failed, retry }
}

export function newResearchRun(
  ctx: MoonshotContext,
  input: Pick<ResearchRun, 'researchType' | 'focus' | 'approvalDecisionId'> & {
    project: MoonshotProject
  },
): ResearchRun {
  const at = ctx.now().toISOString()
  return {
    id: `res_${ctx.createId()}`,
    projectId: input.project.id,
    projectName: input.project.name,
    status: 'PENDING',
    researchType: input.researchType,
    focus: input.focus,
    approvalDecisionId: input.approvalDecisionId,
    attempt: 1,
    requestedAt: at,
    lastActivityAt: at,
    findingsCount: 0,
    sourceCount: 0,
    coveredCategories: [],
    uncoveredCategories: [],
    sourcesQueried: [],
    sourcesFailed: [],
    reportVersion: 0,
    missingInformation: [],
    errors: [],
  }
}

/**
 * Fails runs that Grok abandoned, so they cannot block new ones. Called before every operation
 * that depends on "is something running?".
 */
export async function expireStaleRuns(ctx: MoonshotContext): Promise<void> {
  const cutoff = new Date(ctx.now().getTime() - RUN_IDLE_TIMEOUT_MS).toISOString()
  const [discovery, research, agents] = await Promise.all([
    ctx.store.list('moonshotDiscoveryRuns', { status: 'RUNNING' }),
    ctx.store.list('moonshotResearchRuns', { status: 'RUNNING' }),
    ctx.store.list('moonshotAgentRuns', { status: 'RUNNING' }),
  ])
  const stale = [...discovery, ...research, ...agents].filter((run) => run.lastActivityAt < cutoff)
  for (const { id } of stale) {
    await ctx.store.runTransaction(async (tx) => {
      const loaded = await loadRun(tx, id)
      const { run } = loaded
      if (run.status !== 'RUNNING' || run.lastActivityAt >= cutoff) return
      const error = `No activity since ${run.lastActivityAt}. The run was ended after 3 hours without a write.`
      const actor: Actor = { type: 'system', id: 'run_timeout' }
      if (loaded.kind === 'research') {
        const project = await tx.get('moonshotProjects', loaded.run.projectId)
        if (project === null) return
        writeResearchFailure(tx, ctx, { run: loaded.run, project, error, retryable: true, actor })
        return
      }
      const ended = {
        status: 'FAILED' as const,
        completedAt: ctx.now().toISOString(),
        errors: [...run.errors, error],
      }
      if (loaded.kind === 'discovery') {
        tx.set('moonshotDiscoveryRuns', { ...loaded.run, ...ended })
      } else {
        tx.set('moonshotAgentRuns', { ...loaded.run, ...ended })
      }
      recordActivity(tx, ctx, {
        actor,
        action: 'RUN_TIMED_OUT',
        summary: `A ${loaded.kind} run was ended: no activity for 3 hours.`,
        entityId: id,
      })
    })
  }
}
