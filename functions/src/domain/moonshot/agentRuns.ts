import type { z } from 'zod'

import { AGENTS, type AgentDefinition } from './catalog'
import { GROK, recordActivity, type MoonshotContext } from './context'
import { MoonshotError } from './errors'
import type {
  agentHistorySchema,
  completeAgentRunSchema,
  failRunSchema,
  startAgentRunSchema,
} from './inputs'
import type { AgentId, AgentRun, DiscoveryRun, ResearchRun, RunStatus } from './model'
import { requireProject } from './projects'
import { expireStaleRuns, loadRun, loadWritableRun } from './runs'
import { assertRunTransition } from './stateMachines'

/** One shape for the runs of all agents, whichever collection they live in. */
export type AgentRunSummary = {
  runId: string
  agentId: AgentId
  status: RunStatus
  task: string
  projectId?: string
  startedAt?: string
  completedAt?: string
  result?: string
  errors: string[]
}

function fromDiscovery(run: DiscoveryRun): AgentRunSummary {
  return {
    runId: run.id,
    agentId: 'discovery',
    status: run.status,
    task: 'Find new projects and update known ones',
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    result: run.summary,
    errors: run.errors,
  }
}

function fromResearch(run: ResearchRun): AgentRunSummary {
  return {
    runId: run.id,
    agentId: 'research',
    status: run.status,
    task: `Research ${run.projectName}`,
    projectId: run.projectId,
    startedAt: run.startedAt ?? run.requestedAt,
    completedAt: run.completedAt,
    result: run.outcome,
    errors: run.errors,
  }
}

function fromAgent(run: AgentRun): AgentRunSummary {
  const { id, agentId, status, task, projectId, startedAt, completedAt, result, errors } = run
  return { runId: id, agentId, status, task, projectId, startedAt, completedAt, result, errors }
}

async function loadAllRuns(ctx: MoonshotContext): Promise<AgentRunSummary[]> {
  await expireStaleRuns(ctx)
  const [discovery, research, agents] = await Promise.all([
    ctx.store.list('moonshotDiscoveryRuns'),
    ctx.store.list('moonshotResearchRuns'),
    ctx.store.list('moonshotAgentRuns'),
  ])
  return [
    ...discovery.map(fromDiscovery),
    ...research.map(fromResearch),
    ...agents.map(fromAgent),
  ].sort((a, b) => (b.startedAt ?? '').localeCompare(a.startedAt ?? ''))
}

export async function listAgents(
  ctx: MoonshotContext,
): Promise<{ agents: Array<AgentDefinition & { lastRun: AgentRunSummary | null }> }> {
  const runs = await loadAllRuns(ctx)
  return {
    agents: AGENTS.map((agent) => ({
      ...agent,
      lastRun: runs.find((run) => run.agentId === agent.id) ?? null,
    })),
  }
}

export async function getAgentRunHistory(
  ctx: MoonshotContext,
  input: z.output<typeof agentHistorySchema>,
): Promise<{ runs: AgentRunSummary[] }> {
  const runs = await loadAllRuns(ctx)
  return {
    runs: runs
      .filter((run) => input.agentId === undefined || run.agentId === input.agentId)
      .slice(0, input.limit ?? 20),
  }
}

export async function getAgentRun(ctx: MoonshotContext, runId: string): Promise<AgentRunSummary> {
  const loaded = await loadRun(ctx.store, runId)
  if (loaded.kind === 'discovery') return fromDiscovery(loaded.run)
  if (loaded.kind === 'research') return fromResearch(loaded.run)
  return fromAgent(loaded.run)
}

export async function startAgentRun(
  ctx: MoonshotContext,
  input: z.output<typeof startAgentRunSchema>,
): Promise<{ runId: string; created: boolean; run: AgentRun }> {
  const agent = AGENTS.find((row) => row.id === input.agentId)
  if (agent === undefined || !agent.enabled) {
    throw new MoonshotError(
      'FORBIDDEN',
      'The execution agent is disabled. No transaction can be made.',
    )
  }
  if (agent.runs !== 'agent') {
    throw new MoonshotError(
      'VALIDATION',
      `Use ${agent.id === 'discovery' ? 'start_moonshot_discovery_run' : 'start_moonshot_research'} for the ${agent.name}`,
    )
  }
  if (agent.id !== 'monitoring' && input.parentRunId === undefined) {
    throw new MoonshotError(
      'VALIDATION',
      `The ${agent.name} needs the parentRunId of a research run`,
    )
  }
  await expireStaleRuns(ctx)
  return ctx.store.runTransaction(async (tx) => {
    let projectId = input.projectId
    if (input.parentRunId !== undefined) {
      const parent = await loadWritableRun(tx, input.parentRunId, projectId)
      if (parent.kind !== 'research') {
        throw new MoonshotError('VALIDATION', 'parentRunId must be a research run (res_…)')
      }
      projectId = parent.run.projectId
    }
    if (projectId !== undefined) await requireProject(tx, projectId)
    const active = (await tx.list('moonshotAgentRuns', { status: 'RUNNING' })).find(
      (run) =>
        run.agentId === agent.id &&
        run.projectId === projectId &&
        run.parentRunId === input.parentRunId,
    )
    if (active !== undefined) return { runId: active.id, created: false, run: active }

    const at = ctx.now().toISOString()
    const run: AgentRun = {
      id: `agt_${ctx.createId()}`,
      agentId: agent.id,
      status: 'RUNNING',
      projectId,
      parentRunId: input.parentRunId,
      task: input.task,
      startedAt: at,
      lastActivityAt: at,
      errors: [],
    }
    tx.create('moonshotAgentRuns', run)
    recordActivity(tx, ctx, {
      actor: GROK,
      action: 'AGENT_STARTED',
      summary: `${agent.name} started: ${input.task}`,
      projectId,
      entityId: run.id,
    })
    return { runId: run.id, created: true, run }
  })
}

async function endAgentRun(
  ctx: MoonshotContext,
  runId: string,
  end: { status: 'COMPLETED' | 'PARTIAL' | 'FAILED'; result?: string; errors: string[] },
): Promise<AgentRun> {
  return ctx.store.runTransaction(async (tx) => {
    const run = await tx.get('moonshotAgentRuns', runId)
    if (run === null) throw new MoonshotError('NOT_FOUND', `Agent run ${runId} does not exist`)
    if (run.status === end.status) return run
    assertRunTransition(run.status, end.status)
    const at = ctx.now().toISOString()
    const next: AgentRun = {
      ...run,
      status: end.status,
      result: end.result,
      errors: [...run.errors, ...end.errors],
      completedAt: at,
      lastActivityAt: at,
    }
    tx.set('moonshotAgentRuns', next)
    recordActivity(tx, ctx, {
      actor: GROK,
      action: 'AGENT_FINISHED',
      summary: `${AGENTS.find((agent) => agent.id === run.agentId)?.name ?? run.agentId} ended as ${end.status}.`,
      projectId: run.projectId,
      entityId: run.id,
    })
    return next
  })
}

export async function completeAgentRun(
  ctx: MoonshotContext,
  input: z.output<typeof completeAgentRunSchema>,
): Promise<AgentRun> {
  return endAgentRun(ctx, input.runId, {
    status: input.errors.length > 0 ? 'PARTIAL' : 'COMPLETED',
    result: input.result,
    errors: input.errors,
  })
}

export async function failAgentRun(
  ctx: MoonshotContext,
  input: z.output<typeof failRunSchema>,
): Promise<AgentRun> {
  return endAgentRun(ctx, input.runId, { status: 'FAILED', errors: [input.error] })
}
