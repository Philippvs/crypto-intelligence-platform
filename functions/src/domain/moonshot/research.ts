import type { z } from 'zod'

import { GROK, recordActivity, type MoonshotContext } from './context'
import { MoonshotError } from './errors'
import { contentId } from './identity'
import type { completeResearchSchema, failResearchSchema, saveReportSchema } from './inputs'
import {
  REQUIRED_CATEGORIES,
  type MoonshotProject,
  type ProjectStatus,
  type ResearchOutcome,
  type ResearchReport,
  type ResearchRun,
} from './model'
import { requireProject } from './projects'
import { expireStaleRuns, writeResearchFailure } from './runs'
import { assertProjectTransition, assertRunTransition } from './stateMachines'
import type { MoonshotTransaction } from './store'

async function requireResearchRun(
  reader: Pick<MoonshotTransaction, 'get'>,
  runId: string,
): Promise<ResearchRun> {
  const run = await reader.get('moonshotResearchRuns', runId)
  if (run === null) throw new MoonshotError('NOT_FOUND', `Research run ${runId} does not exist`)
  return run
}

export type StartResearchResult = {
  runId: string
  started: boolean
  run: ResearchRun
  project: MoonshotProject
  requiredCategories: readonly string[]
  nextSteps: readonly string[]
}

/** Starts research the user approved. It cannot create an approval. */
export async function startResearch(
  ctx: MoonshotContext,
  input: { projectId: string },
): Promise<StartResearchResult> {
  await expireStaleRuns(ctx)
  return ctx.store.runTransaction(async (tx) => {
    const project = await requireProject(tx, input.projectId)
    if (project.activeResearchRunId === null) {
      throw new MoonshotError(
        'FORBIDDEN',
        `Research on ${project.name} is not approved. Only the user can approve it, in the app. Do not continue with this project.`,
      )
    }
    const run = await requireResearchRun(tx, project.activeResearchRunId)
    const shared = { project, requiredCategories: REQUIRED_CATEGORIES }
    if (run.status === 'RUNNING') {
      return {
        ...shared,
        runId: run.id,
        started: false,
        run,
        nextSteps: [
          'This research is already running. Continue it only if you started it in this conversation. Otherwise stop here.',
        ],
      }
    }
    assertRunTransition(run.status, 'RUNNING')
    const at = ctx.now().toISOString()
    const next: ResearchRun = { ...run, status: 'RUNNING', startedAt: at, lastActivityAt: at }
    tx.set('moonshotResearchRuns', next)
    recordActivity(tx, ctx, {
      actor: GROK,
      action: 'RESEARCH_STARTED',
      summary: `Research on ${project.name} started.`,
      projectId: project.id,
      entityId: run.id,
    })
    return {
      ...shared,
      runId: run.id,
      started: true,
      run: next,
      nextSteps: [
        ...(run.focus === undefined
          ? []
          : [`Answer this question from the user first: ${run.focus}`]),
        'Load what is known with get_moonshot_project and get_project_research_history.',
        'Cover every requiredCategory: save_moonshot_source, then save_moonshot_research_finding.',
        'Update figures with upsert_moonshot_token, then rate with save_moonshot_score.',
        'Write save_moonshot_research_report. UNSUITABLE is a valid outcome.',
        'Only if the outcome is PROPOSE_INVESTMENT: create_investment_proposal.',
        'Finish with complete_moonshot_research.',
      ],
    }
  })
}

export async function saveResearchReport(
  ctx: MoonshotContext,
  input: z.output<typeof saveReportSchema>,
): Promise<{ report: ResearchReport; created: boolean }> {
  const { runId, ...fields } = input
  const id = contentId('rep', input)
  return ctx.store.runTransaction(async (tx) => {
    const existing = await tx.get('moonshotResearchReports', id)
    if (existing !== null) return { report: existing, created: false }
    const run = await requireResearchRun(tx, runId)
    if (run.status !== 'RUNNING') {
      throw new MoonshotError('INVALID_STATE', `Research run ${runId} is ${run.status}`)
    }
    if (run.findingsCount === 0) {
      throw new MoonshotError('INVALID_STATE', 'Save findings before the report')
    }
    const at = ctx.now().toISOString()
    const report: ResearchReport = {
      ...fields,
      id,
      projectId: run.projectId,
      researchRunId: runId,
      version: run.reportVersion + 1,
      previousReportId: run.latestReportId,
      createdAt: at,
    }
    tx.create('moonshotResearchReports', report)
    tx.set('moonshotResearchRuns', {
      ...run,
      lastActivityAt: at,
      latestReportId: id,
      reportVersion: report.version,
      investmentThesis: report.investmentThesis,
      riskSummary: report.riskSummary,
      outcome: report.outcome,
    })
    return { report, created: true }
  })
}

const OUTCOME_TEXT: Readonly<Record<ResearchOutcome, string>> = {
  PROPOSE_INVESTMENT: 'investment proposed',
  WATCH: 'keep watching',
  UNSUITABLE: 'not suitable',
  RISK_ALERT: 'risk alert',
}

/** UNSUITABLE goes back to review: rejecting a project stays the user's decision. */
const STATUS_AFTER: Readonly<Record<ResearchOutcome, ProjectStatus>> = {
  PROPOSE_INVESTMENT: 'HIGH_PRIORITY',
  WATCH: 'WATCHLIST',
  UNSUITABLE: 'PENDING_REVIEW',
  RISK_ALERT: 'RISK_ALERT',
}

export async function completeResearch(
  ctx: MoonshotContext,
  input: z.output<typeof completeResearchSchema>,
): Promise<{ run: ResearchRun; projectStatus: ProjectStatus; alreadyFinished: boolean }> {
  return ctx.store.runTransaction(async (tx) => {
    const run = await requireResearchRun(tx, input.runId)
    const project = await requireProject(tx, run.projectId)
    if (run.status === 'COMPLETED' || run.status === 'PARTIAL') {
      return { run, projectStatus: project.status, alreadyFinished: true }
    }
    if (run.outcome === undefined || run.latestReportId === undefined) {
      throw new MoonshotError(
        'INVALID_STATE',
        'Save the report first, or end the run with fail_moonshot_research',
      )
    }
    const report = await tx.get('moonshotResearchReports', run.latestReportId)
    const uncoveredCategories =
      run.researchType === 'INITIAL_DUE_DILIGENCE'
        ? REQUIRED_CATEGORIES.filter((category) => !run.coveredCategories.includes(category))
        : []
    const status =
      uncoveredCategories.length > 0 || input.sourcesFailed.length > 0 || input.errors.length > 0
        ? 'PARTIAL'
        : 'COMPLETED'
    assertRunTransition(run.status, status)

    const at = ctx.now().toISOString()
    const next: ResearchRun = {
      ...run,
      status,
      completedAt: at,
      lastActivityAt: at,
      uncoveredCategories,
      sourcesQueried: input.sourcesQueried,
      sourcesFailed: input.sourcesFailed,
      missingInformation: input.missingInformation,
      errors: [...run.errors, ...input.errors],
    }
    const projectStatus = STATUS_AFTER[run.outcome]
    assertProjectTransition(project.status, projectStatus)
    const watch = run.outcome === 'WATCH' && !project.watchlisted
    tx.set('moonshotResearchRuns', next)
    tx.set('moonshotProjects', {
      ...project,
      ...(watch ? { watchlisted: true, watchlistedAt: at, watchlistedBy: 'agent' as const } : {}),
      status: projectStatus,
      statusReason: report?.outcomeReason ?? OUTCOME_TEXT[run.outcome],
      statusChangedBy: 'agent',
      activeResearchRunId: null,
      lastResearchedAt: at,
      updatedAt: at,
    })
    recordActivity(tx, ctx, {
      actor: GROK,
      action: 'RESEARCH_FINISHED',
      summary: `Research on ${project.name} ${status === 'PARTIAL' ? 'partly finished' : 'finished'}: ${OUTCOME_TEXT[run.outcome]}.`,
      projectId: project.id,
      entityId: run.id,
    })
    return { run: next, projectStatus, alreadyFinished: false }
  })
}

export async function failResearch(
  ctx: MoonshotContext,
  input: z.output<typeof failResearchSchema>,
): Promise<{ run: ResearchRun; retryRunId: string | null }> {
  return ctx.store.runTransaction(async (tx) => {
    const run = await requireResearchRun(tx, input.runId)
    if (run.status === 'FAILED') return { run, retryRunId: null }
    const project = await requireProject(tx, run.projectId)
    const { failed, retry } = writeResearchFailure(tx, ctx, {
      run,
      project,
      error: input.error,
      retryable: input.retryable,
      actor: GROK,
    })
    return { run: failed, retryRunId: retry?.id ?? null }
  })
}

export async function getResearch(ctx: MoonshotContext, runId: string) {
  const run = await requireResearchRun(ctx.store, runId)
  const [findings, sources, reports, scores, proposals] = await Promise.all([
    ctx.store.list('moonshotFindings', { researchRunId: runId }),
    ctx.store.list('moonshotSources', { runId }),
    ctx.store.list('moonshotResearchReports', { researchRunId: runId }),
    ctx.store.list('moonshotScores', { runId }),
    ctx.store.list('moonshotProposals', { researchRunId: runId }),
  ])
  return {
    run,
    findings: findings.sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    sources: sources.sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    reports: reports.sort((a, b) => b.version - a.version),
    scores: scores.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    proposals: proposals.sort((a, b) => b.version - a.version),
  }
}

export async function getResearchHistory(ctx: MoonshotContext, projectId: string) {
  const project = await requireProject(ctx.store, projectId)
  const [runs, reports, decisions] = await Promise.all([
    ctx.store.list('moonshotResearchRuns', { projectId }),
    ctx.store.list('moonshotResearchReports', { projectId }),
    ctx.store.list('moonshotDecisions', { projectId }),
  ])
  return {
    projectId,
    projectName: project.name,
    projectStatus: project.status,
    runs: runs.sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)),
    reports: reports.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    decisions: decisions.sort((a, b) => b.decidedAt.localeCompare(a.decidedAt)),
  }
}

export async function listPendingResearch(ctx: MoonshotContext) {
  await expireStaleRuns(ctx)
  const [pending, running, discovered, inReview] = await Promise.all([
    ctx.store.list('moonshotResearchRuns', { status: 'PENDING' }),
    ctx.store.list('moonshotResearchRuns', { status: 'RUNNING' }),
    ctx.store.list('moonshotProjects', { status: 'DISCOVERED' }),
    ctx.store.list('moonshotProjects', { status: 'PENDING_REVIEW' }),
  ])
  const runRow = ({ id, projectId, projectName, researchType, focus, attempt }: ResearchRun) => ({
    runId: id,
    projectId,
    projectName,
    researchType,
    focus,
    attempt,
  })
  return {
    approvedWaitingForAgent: pending
      .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt))
      .map(runRow),
    running: running.map(runRow),
    waitingForUserDecision: [...discovered, ...inReview].map(({ id, name, status }) => ({
      projectId: id,
      name,
      status,
    })),
  }
}
