import type { z } from 'zod'

import { GROK, recordActivity, type MoonshotContext } from './context'
import { MoonshotError } from './errors'
import { contentId, normalizeUrl } from './identity'
import type {
  saveFindingSchema,
  saveObservationSchema,
  saveScoreSchema,
  saveSourceSchema,
} from './inputs'
import type {
  Classification,
  MoonshotFinding,
  MoonshotObservation,
  MoonshotProject,
  MoonshotScore,
  MoonshotSource,
  ScoreFamily,
  SourceType,
} from './model'
import { requireProject, requireSourcesOf } from './projects'
import { applyRunEffect, loadWritableRun } from './runs'
import {
  calculateScore,
  SCORE_VERSION,
  type DimensionRating,
  type FamilyResult,
  type ResolvedEvidence,
} from './scoring'
import { assertProjectTransition } from './stateMachines'

/** Published by the project itself, or by anyone: never proof on their own. */
const NOT_INDEPENDENT: ReadonlySet<SourceType> = new Set([
  'OFFICIAL_WEBSITE',
  'DOCUMENTATION',
  'SOCIAL',
])

const PRESS_RELEASE_HOSTS = [
  'prnewswire.com',
  'businesswire.com',
  'globenewswire.com',
  'accesswire.com',
  'chainwire.org',
]

/** Paid announcements are statements of the project, whatever type Grok gives them. */
function isPressRelease(url: string): boolean {
  const { hostname } = new URL(url)
  return PRESS_RELEASE_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`))
}

function isIndependent(source: Pick<MoonshotSource, 'type' | 'url'>): boolean {
  return !NOT_INDEPENDENT.has(source.type) && !isPressRelease(source.url)
}

function assertNotFuture(ctx: MoonshotContext, field: string, value: string | undefined): void {
  if (value !== undefined && Date.parse(value) > ctx.now().getTime() + 5 * 60_000) {
    throw new MoonshotError('VALIDATION', `${field} is in the future`)
  }
}

function toIso(value: string): string {
  return new Date(value).toISOString()
}

/** Nothing can be read after it was saved; agents sometimes round the time up. */
function notAfterNow(ctx: MoonshotContext, value: string): string {
  return new Date(Math.min(Date.parse(value), ctx.now().getTime())).toISOString()
}

export async function saveSource(
  ctx: MoonshotContext,
  input: z.output<typeof saveSourceSchema>,
): Promise<{ source: MoonshotSource; created: boolean }> {
  assertNotFuture(ctx, 'publishedAt', input.publishedAt)
  assertNotFuture(ctx, 'retrievedAt', input.retrievedAt)
  if (input.evidenceExcerpt === undefined && input.dataReference === undefined) {
    throw new MoonshotError('VALIDATION', 'Give evidenceExcerpt or dataReference')
  }
  const url = normalizeUrl(input.url)
  const { runId, projectId } = input
  // retrievedAt is left out: reading the same passage again in one run is not new evidence.
  const id = contentId('src', { ...input, url, retrievedAt: undefined })

  return ctx.store.runTransaction(async (tx) => {
    const existing = await tx.get('moonshotSources', id)
    if (existing !== null) return { source: existing, created: false }
    const run = await loadWritableRun(tx, runId, projectId)
    await requireProject(tx, projectId)
    if (input.evidenceStatus === 'VERIFIED' && !isIndependent({ type: input.type, url })) {
      if (input.confirmedBySourceId === undefined) {
        throw new MoonshotError(
          'VALIDATION',
          `${NOT_INDEPENDENT.has(input.type) ? input.type : 'A press release'} alone cannot be VERIFIED. Save it as PROJECT_REPORTED or UNVERIFIED, or give confirmedBySourceId of an independent source.`,
        )
      }
    }
    if (input.confirmedBySourceId !== undefined) {
      const [confirming] = await requireSourcesOf(tx, projectId, [input.confirmedBySourceId])
      if (!isIndependent(confirming) || confirming.evidenceStatus !== 'VERIFIED') {
        throw new MoonshotError(
          'VALIDATION',
          'confirmedBySourceId must be a VERIFIED source that the project does not publish itself',
        )
      }
    }
    const source: MoonshotSource = {
      id,
      projectId,
      runId,
      type: input.type,
      url,
      title: input.title,
      publishedAt: input.publishedAt === undefined ? undefined : toIso(input.publishedAt),
      retrievedAt: notAfterNow(ctx, input.retrievedAt),
      evidenceStatus: input.evidenceStatus,
      evidenceExcerpt: input.evidenceExcerpt,
      dataReference: input.dataReference,
      confirmedBySourceId: input.confirmedBySourceId,
      createdAt: ctx.now().toISOString(),
    }
    tx.create('moonshotSources', source)
    applyRunEffect(tx, ctx, run, { type: 'source' })
    return { source, created: true }
  })
}

/** A statement may not claim more than its sources support. */
export function assertEvidence(
  classification: Classification,
  sources: ReadonlyArray<Pick<MoonshotSource, 'evidenceStatus'>>,
  sourcesOptional = false,
): void {
  if (classification === 'HYPOTHESIS' || sourcesOptional) return
  if (sources.length === 0) {
    throw new MoonshotError(
      'VALIDATION',
      `${classification} needs at least one sourceId. Only a HYPOTHESIS may have none.`,
    )
  }
  if (
    classification === 'FACT' &&
    !sources.some((source) => source.evidenceStatus === 'VERIFIED')
  ) {
    throw new MoonshotError(
      'VALIDATION',
      'FACT needs a VERIFIED source. Use PROJECT_CLAIM, EXTERNAL_OBSERVATION or INTERPRETATION instead.',
    )
  }
}

export async function saveObservation(
  ctx: MoonshotContext,
  input: z.output<typeof saveObservationSchema>,
): Promise<{ observation: MoonshotObservation; created: boolean }> {
  assertNotFuture(ctx, 'observedAt', input.observedAt)
  const { runId, projectId } = input
  const id = contentId('obs', { ...input, observedAt: undefined })
  return ctx.store.runTransaction(async (tx) => {
    const existing = await tx.get('moonshotObservations', id)
    if (existing !== null) return { observation: existing, created: false }
    const run = await loadWritableRun(tx, runId, projectId)
    await requireProject(tx, projectId)
    const sources = await requireSourcesOf(tx, projectId, input.sourceIds)
    assertEvidence(input.classification, sources, input.kind === 'OPEN_QUESTION')
    const observation: MoonshotObservation = {
      ...input,
      id,
      observedAt: notAfterNow(ctx, input.observedAt),
      createdAt: ctx.now().toISOString(),
    }
    tx.create('moonshotObservations', observation)
    applyRunEffect(tx, ctx, run, { type: 'observation' })
    return { observation, created: true }
  })
}

export async function saveFinding(
  ctx: MoonshotContext,
  input: z.output<typeof saveFindingSchema>,
): Promise<{ finding: MoonshotFinding; created: boolean }> {
  const { runId, ...fields } = input
  const id = contentId('fnd', input)
  return ctx.store.runTransaction(async (tx) => {
    const existing = await tx.get('moonshotFindings', id)
    if (existing !== null) return { finding: existing, created: false }
    const loaded = await loadWritableRun(tx, runId)
    if (loaded.kind !== 'research') {
      throw new MoonshotError(
        'INVALID_STATE',
        'Findings belong to a research run (res_…). In other runs use save_moonshot_observation.',
      )
    }
    const { projectId } = loaded.run
    const sources = await requireSourcesOf(tx, projectId, input.sourceIds)
    assertEvidence(input.classification, sources)
    const finding: MoonshotFinding = {
      ...fields,
      id,
      projectId,
      researchRunId: runId,
      createdAt: ctx.now().toISOString(),
    }
    tx.create('moonshotFindings', finding)
    applyRunEffect(tx, ctx, loaded, { type: 'finding', category: input.category })
    return { finding, created: true }
  })
}

function changeOf(next: number | null, previous: number | undefined): number | undefined {
  return next === null || previous === undefined ? undefined : next - previous
}

export async function saveScore(
  ctx: MoonshotContext,
  input: z.output<typeof saveScoreSchema>,
): Promise<{ score: MoonshotScore; created: boolean; notes: string[] }> {
  const { runId, projectId, investment, trading, risk } = input
  const ratings: Record<ScoreFamily, Record<string, DimensionRating | undefined>> = {
    investment,
    trading,
    risk,
  }
  const submitted = Object.entries(ratings).flatMap(([family, dimensions]) =>
    Object.entries(dimensions).flatMap(([name, rating]) =>
      rating === undefined ? [] : [{ name: `${family}.${name}`, rating }],
    ),
  )
  const scored = submitted.filter(({ rating }) => rating.score !== null)
  if (scored.length === 0) {
    throw new MoonshotError(
      'VALIDATION',
      'Rate at least one dimension. Without data, save no score.',
    )
  }
  const unproven = scored.filter(({ rating }) => rating.evidenceIds.length === 0)
  if (unproven.length > 0) {
    throw new MoonshotError(
      'VALIDATION',
      `These ratings have no evidenceIds: ${unproven.map(({ name }) => name).join(', ')}. Use score null when there is no data.`,
    )
  }
  const id = contentId('scr', { ...input, scoreVersion: SCORE_VERSION })

  return ctx.store.runTransaction(async (tx) => {
    const existing = await tx.get('moonshotScores', id)
    if (existing !== null) return { score: existing, created: false, notes: [] }
    const run = await loadWritableRun(tx, runId, projectId)
    const project = await requireProject(tx, projectId)

    const evidenceIds = [...new Set(submitted.flatMap(({ rating }) => rating.evidenceIds))]
    const evidence = await Promise.all(
      evidenceIds.map(async (evidenceId) => {
        const item = evidenceId.startsWith('fnd_')
          ? await tx.get('moonshotFindings', evidenceId)
          : evidenceId.startsWith('obs_')
            ? await tx.get('moonshotObservations', evidenceId)
            : null
        if (item === null || item.projectId !== projectId) {
          throw new MoonshotError(
            'NOT_FOUND',
            `Evidence ${evidenceId} is not stored for this project. Use ids from save_moonshot_observation or save_moonshot_research_finding.`,
          )
        }
        return item
      }),
    )
    const sources = new Map(
      (
        await requireSourcesOf(
          tx,
          projectId,
          evidence.flatMap((item) => item.sourceIds),
        )
      ).map((source) => [source.id, source]),
    )
    const resolved = new Map<string, ResolvedEvidence>(
      evidence.map((item) => [
        item.id,
        {
          topic: 'kind' in item ? item.kind : item.category,
          hasMetric: 'metric' in item && item.metric !== undefined,
          classification: item.classification,
          sources: item.sourceIds.flatMap((sourceId) => sources.get(sourceId) ?? []),
        },
      ]),
    )
    const result = calculateScore(ratings, resolved)
    const previous =
      project.latestScoreId === undefined
        ? null
        : await tx.get('moonshotScores', project.latestScoreId)
    const at = ctx.now().toISOString()
    const score: MoonshotScore = {
      id,
      projectId,
      runId,
      scoreVersion: SCORE_VERSION,
      investmentScore: result.investment.score ?? undefined,
      tradingScore: result.trading.score ?? undefined,
      riskScore: result.risk.score ?? undefined,
      evidenceConfidence: result.evidenceConfidence ?? undefined,
      discoveryDiversity: result.discoveryDiversity,
      dataCoverage: result.dataCoverage,
      coverage: {
        investment: result.investment.coverage,
        trading: result.trading.coverage,
        risk: result.risk.coverage,
      },
      dimensions: {
        investment: result.investment.dimensions,
        trading: result.trading.dimensions,
        risk: result.risk.dimensions,
      },
      previousScoreId: project.latestScoreId,
      createdAt: at,
    }
    const next: MoonshotProject = {
      ...project,
      investmentScore: score.investmentScore,
      tradingScore: score.tradingScore,
      riskScore: score.riskScore,
      evidenceConfidence: score.evidenceConfidence,
      dataCoverage: score.dataCoverage,
      latestScoreId: id,
      scoredAt: at,
      scoreChange:
        // Totals of different versions cannot be compared.
        previous?.scoreVersion !== SCORE_VERSION
          ? undefined
          : {
              investment: changeOf(result.investment.score, project.investmentScore),
              trading: changeOf(result.trading.score, project.tradingScore),
              risk: changeOf(result.risk.score, project.riskScore),
            },
      updatedAt: at,
    }
    // The first evaluation makes a candidate ready for the user.
    if (project.status === 'DISCOVERED') {
      assertProjectTransition(project.status, 'PENDING_REVIEW')
      next.status = 'PENDING_REVIEW'
      next.statusChangedBy = 'agent'
    }
    tx.create('moonshotScores', score)
    tx.set('moonshotProjects', next)
    applyRunEffect(tx, ctx, run, { type: 'score' })
    recordActivity(tx, ctx, {
      actor: GROK,
      action: 'PROJECT_SCORED',
      summary: `${project.name} was scored: investment ${score.investmentScore ?? 'n/a'}, trading ${score.tradingScore ?? 'n/a'}, risk ${score.riskScore ?? 'n/a'}.`,
      projectId,
      entityId: id,
    })
    return { score, created: true, notes: notesOf(result) }
  })
}

function notesOf(result: Record<ScoreFamily, FamilyResult>): string[] {
  const families: ScoreFamily[] = ['investment', 'trading', 'risk']
  return families.flatMap((family) => {
    const { score, coverage, dimensions } = result[family]
    const dropped = Object.entries(dimensions)
      .filter(([, dimension]) => dimension.droppedFrom !== undefined)
      .map(([name, dimension]) => `${family}.${name}: ${dimension.reasoning.split('. ')[0]}.`)
    const capped = Object.entries(dimensions)
      .filter(([, dimension]) => dimension.cappedFrom !== undefined)
      .map(
        ([name, dimension]) =>
          `${family}.${name} was lowered from ${dimension.cappedFrom} to ${dimension.score}: social media is its only evidence.`,
      )
    const notes = [...dropped, ...capped]
    if (score === null) {
      notes.push(
        `No ${family} score was published: only ${Math.round(coverage * 100)}% of its weight has data, 50% is needed.`,
      )
    }
    return notes
  })
}
