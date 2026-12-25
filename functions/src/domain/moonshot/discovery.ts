import type { z } from 'zod'

import { DISCOVERY_SOURCES, SEED_NARRATIVES } from './catalog'
import { GROK, recordActivity, type MoonshotContext } from './context'
import { MoonshotError } from './errors'
import type { completeDiscoverySchema, failRunSchema, startDiscoverySchema } from './inputs'
import {
  TOP_CANDIDATE_LIMITS,
  type DiscoveryRun,
  type MoonshotProject,
  type ProjectStatus,
  type ScoreFamily,
} from './model'
import { MAX_NEW_PROJECTS_PER_RUN } from './projects'
import { expireStaleRuns } from './runs'
import { assertRunTransition } from './stateMachines'

const NEXT_STEPS: readonly string[] = [
  'Load history: list_moonshot_projects, get_moonshot_discovery_history, list_pending_research_approvals.',
  'Work on focusProjects first: close their missingRatings before you look for anything new.',
  `Then search with your own tools. requiredSources is a menu, not a checklist. Add at most ${MAX_NEW_PROJECTS_PER_RUN} new projects, only with a token that trades today; none is a good result.`,
  'For every relevant project: upsert_moonshot_project, upsert_moonshot_token, save_moonshot_source, save_moonshot_observation, save_moonshot_score, in this order and with this runId.',
  `Top candidates need a score of at least ${TOP_CANDIDATE_LIMITS.minScore}, a risk of at most ${TOP_CANDIDATE_LIMITS.maxRisk} and a tradable token. Every candidate you checked but did not save belongs in report.screenedOut.`,
  'Finish with complete_moonshot_discovery_run, or fail_moonshot_discovery_run if you cannot continue.',
]

const MAX_FOCUS_PROJECTS = 3
const FOCUS_STATUSES: ReadonlySet<ProjectStatus> = new Set([
  'PENDING_REVIEW',
  'WATCHLIST',
  'HIGH_PRIORITY',
])

export type FocusProject = Pick<
  MoonshotProject,
  'name' | 'website' | 'status' | 'investmentScore' | 'evidenceConfidence'
> & {
  projectId: string
  tradable: boolean
  /** Dimensions without a counted rating, such as "investment.team". */
  missingRatings: string[]
}

/** The strongest open projects that can be bought, each with the gaps to close next. */
async function focusProjects(ctx: MoonshotContext): Promise<FocusProject[]> {
  const [projects, tokens] = await Promise.all([
    ctx.store.list('moonshotProjects'),
    ctx.store.list('moonshotTokens', { launchStatus: 'TRADABLE' }),
  ])
  const tradableIds = new Set(tokens.map((token) => token.projectId))
  const strongest = projects
    .filter(
      (project) =>
        FOCUS_STATUSES.has(project.status) &&
        project.investmentScore !== undefined &&
        tradableIds.has(project.id),
    )
    .sort((a, b) => (b.investmentScore ?? 0) - (a.investmentScore ?? 0))
    .slice(0, MAX_FOCUS_PROJECTS)
  return Promise.all(
    strongest.map(async (project) => {
      const score =
        project.latestScoreId === undefined
          ? null
          : await ctx.store.get('moonshotScores', project.latestScoreId)
      const families: ScoreFamily[] = ['investment', 'trading', 'risk']
      return {
        projectId: project.id,
        name: project.name,
        website: project.website,
        status: project.status,
        tradable: true,
        investmentScore: project.investmentScore,
        evidenceConfidence: project.evidenceConfidence,
        missingRatings: families.flatMap((family) =>
          Object.entries(score?.dimensions[family] ?? {})
            .filter(([, dimension]) => dimension.score === null)
            .map(([name]) => `${family}.${name}`),
        ),
      }
    }),
  )
}

export type StartDiscoveryResult = {
  runId: string
  created: boolean
  run: DiscoveryRun
  nextSteps: readonly string[]
  requiredSources?: typeof DISCOVERY_SOURCES
  suggestedNarratives?: readonly string[]
  focusProjects?: FocusProject[]
  maxNewProjects?: number
}

function byNewest(a: DiscoveryRun, b: DiscoveryRun): number {
  return b.startedAt.localeCompare(a.startedAt)
}

export async function startDiscoveryRun(
  ctx: MoonshotContext,
  input: z.output<typeof startDiscoverySchema>,
): Promise<StartDiscoveryResult> {
  await expireStaleRuns(ctx)
  const plan = {
    requiredSources: DISCOVERY_SOURCES,
    suggestedNarratives: SEED_NARRATIVES,
    focusProjects: await focusProjects(ctx),
    maxNewProjects: MAX_NEW_PROJECTS_PER_RUN,
  }
  return ctx.store.runTransaction(async (tx) => {
    const [running] = await tx.list('moonshotDiscoveryRuns', { status: 'RUNNING' })
    if (running !== undefined) {
      return {
        runId: running.id,
        created: false,
        run: running,
        nextSteps: [
          'A discovery run is already active. Continue it with this runId only if you started it in this conversation. Otherwise stop here.',
          ...NEXT_STEPS,
        ],
        ...plan,
      }
    }
    if (input.idempotencyKey !== undefined) {
      const sameKey = await tx.list('moonshotDiscoveryRuns', {
        idempotencyKey: input.idempotencyKey,
      })
      const finished = sameKey.filter((run) => run.status !== 'FAILED').sort(byNewest)[0]
      if (finished !== undefined) {
        return {
          runId: finished.id,
          created: false,
          run: finished,
          nextSteps: [
            `"${input.idempotencyKey}" is already ${finished.status}. Do not run it again.`,
          ],
        }
      }
    }
    const at = ctx.now().toISOString()
    const run: DiscoveryRun = {
      id: `disc_${ctx.createId()}`,
      status: 'RUNNING',
      idempotencyKey: input.idempotencyKey,
      startedAt: at,
      lastActivityAt: at,
      discoveredProjectIds: [],
      updatedProjectIds: [],
      projectsDiscovered: 0,
      projectsUpdated: 0,
      sourceCount: 0,
      observationCount: 0,
      scoreCount: 0,
      sourcesQueried: [],
      sourcesFailed: [],
      sourcesUnavailable: [],
      errors: [],
    }
    tx.create('moonshotDiscoveryRuns', run)
    recordActivity(tx, ctx, {
      actor: GROK,
      action: 'DISCOVERY_STARTED',
      summary: 'Discovery run started.',
      entityId: run.id,
    })
    return {
      runId: run.id,
      created: true,
      run,
      nextSteps: NEXT_STEPS,
      ...plan,
    }
  })
}

export async function getDiscoveryRun(ctx: MoonshotContext, runId: string): Promise<DiscoveryRun> {
  const run = await ctx.store.get('moonshotDiscoveryRuns', runId)
  if (run === null) throw new MoonshotError('NOT_FOUND', `Discovery run ${runId} does not exist`)
  return run
}

function candidateProblems(
  id: string,
  family: 'investment' | 'trading',
  score: number | undefined,
  project: MoonshotProject | null | undefined,
): string[] {
  const { minScore, maxRisk } = TOP_CANDIDATE_LIMITS
  const risk = project?.riskScore
  return [
    ...(score === undefined || score < minScore
      ? [`${id}: ${family} score of at least ${minScore} needed, has ${score ?? 'none'}`]
      : []),
    ...(risk === undefined || risk > maxRisk
      ? [`${id}: risk of at most ${maxRisk} needed, has ${risk ?? 'none'}`]
      : []),
  ]
}

export async function completeDiscoveryRun(
  ctx: MoonshotContext,
  input: z.output<typeof completeDiscoverySchema>,
): Promise<{ run: DiscoveryRun; alreadyFinished: boolean }> {
  return ctx.store.runTransaction(async (tx) => {
    const run = await tx.get('moonshotDiscoveryRuns', input.runId)
    if (run === null) {
      throw new MoonshotError('NOT_FOUND', `Discovery run ${input.runId} does not exist`)
    }
    if (run.status === 'COMPLETED' || run.status === 'PARTIAL')
      return { run, alreadyFinished: true }

    const { report } = input
    const projectIds = new Set([
      ...report.changedProjects.map((row) => row.projectId),
      ...report.topInvestmentCandidates,
      ...report.topTradingCandidates,
      ...report.watchlistCandidates,
    ])
    const projects = new Map(
      await Promise.all(
        [...projectIds].map(async (id) => [id, await tx.get('moonshotProjects', id)] as const),
      ),
    )
    const unknown = [...projects].filter(([, project]) => project === null).map(([id]) => id)
    if (unknown.length > 0) {
      throw new MoonshotError(
        'NOT_FOUND',
        `The report names unknown projects: ${unknown.join(', ')}`,
      )
    }
    const unscored = [
      ...report.topInvestmentCandidates.filter(
        (id) => projects.get(id)?.investmentScore === undefined,
      ),
      ...report.topTradingCandidates.filter((id) => projects.get(id)?.tradingScore === undefined),
    ]
    if (unscored.length > 0) {
      throw new MoonshotError(
        'VALIDATION',
        `Top candidates need a published score. Remove or score: ${unscored.join(', ')}`,
      )
    }
    const candidateIds = [
      ...new Set([
        ...report.topInvestmentCandidates,
        ...report.topTradingCandidates,
        ...report.watchlistCandidates,
      ]),
    ]
    const withoutToken = (
      await Promise.all(
        candidateIds.map(async (projectId) => {
          const tokens = await tx.list('moonshotTokens', { projectId })
          return tokens.some(({ launchStatus }) => launchStatus === 'TRADABLE') ? [] : [projectId]
        }),
      )
    ).flat()
    if (withoutToken.length > 0) {
      throw new MoonshotError(
        'VALIDATION',
        `Candidates in every list need a stored token that is TRADABLE. Remove from the candidate lists: ${withoutToken.join(', ')}`,
      )
    }
    const tooWeak = [
      ...report.topInvestmentCandidates.flatMap((id) =>
        candidateProblems(id, 'investment', projects.get(id)?.investmentScore, projects.get(id)),
      ),
      ...report.topTradingCandidates.flatMap((id) =>
        candidateProblems(id, 'trading', projects.get(id)?.tradingScore, projects.get(id)),
      ),
    ]
    if (tooWeak.length > 0) {
      throw new MoonshotError(
        'VALIDATION',
        `Top candidates are too weak. Move them to watchlistCandidates and do not change ratings to pass this check. ${tooWeak.join('; ')}`,
      )
    }
    if (input.noSignificantChange && run.projectsDiscovered > 0) {
      throw new MoonshotError(
        'VALIDATION',
        `noSignificantChange is not possible: this run discovered ${run.projectsDiscovered} project(s)`,
      )
    }
    if (input.sourcesQueried.length === 0) {
      throw new MoonshotError(
        'VALIDATION',
        'No source was queried. Use fail_moonshot_discovery_run instead.',
      )
    }

    const status =
      input.sourcesFailed.length > 0 || input.errors.length > 0 ? 'PARTIAL' : 'COMPLETED'
    assertRunTransition(run.status, status)
    const at = ctx.now().toISOString()
    const next: DiscoveryRun = {
      ...run,
      status,
      completedAt: at,
      lastActivityAt: at,
      sourcesQueried: input.sourcesQueried,
      sourcesFailed: input.sourcesFailed,
      sourcesUnavailable: input.sourcesUnavailable,
      noSignificantChange: input.noSignificantChange,
      errors: [...run.errors, ...input.errors],
      report,
      summary: input.noSignificantChange
        ? `NO SIGNIFICANT CHANGE. ${report.executiveSummary}`
        : report.executiveSummary,
    }
    tx.set('moonshotDiscoveryRuns', next)
    recordActivity(tx, ctx, {
      actor: GROK,
      action: 'DISCOVERY_FINISHED',
      summary: `Discovery ${status === 'PARTIAL' ? 'partly finished' : 'finished'}: ${run.projectsDiscovered} new, ${run.projectsUpdated} updated.`,
      entityId: run.id,
    })
    return { run: next, alreadyFinished: false }
  })
}

export async function failDiscoveryRun(
  ctx: MoonshotContext,
  input: z.output<typeof failRunSchema>,
): Promise<DiscoveryRun> {
  return ctx.store.runTransaction(async (tx) => {
    const run = await tx.get('moonshotDiscoveryRuns', input.runId)
    if (run === null) {
      throw new MoonshotError('NOT_FOUND', `Discovery run ${input.runId} does not exist`)
    }
    if (run.status === 'FAILED') return run
    assertRunTransition(run.status, 'FAILED')
    const at = ctx.now().toISOString()
    const next: DiscoveryRun = {
      ...run,
      status: 'FAILED',
      completedAt: at,
      lastActivityAt: at,
      errors: [...run.errors, input.error],
    }
    tx.set('moonshotDiscoveryRuns', next)
    recordActivity(tx, ctx, {
      actor: GROK,
      action: 'DISCOVERY_FAILED',
      summary: `Discovery failed: ${input.error}`,
      entityId: run.id,
    })
    return next
  })
}

export async function getDiscoveryHistory(
  ctx: MoonshotContext,
  limit = 14,
): Promise<{ runs: DiscoveryRun[]; totalRuns: number }> {
  await expireStaleRuns(ctx)
  const runs = await ctx.store.list('moonshotDiscoveryRuns')
  return { runs: runs.sort(byNewest).slice(0, limit), totalRuns: runs.length }
}
