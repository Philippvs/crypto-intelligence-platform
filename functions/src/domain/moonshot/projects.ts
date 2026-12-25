import type { z } from 'zod'

import { normalizeChain, normalizeContractAddress, slugify } from './chains'
import { GROK, recordActivity, type MoonshotContext } from './context'
import { MoonshotError } from './errors'
import {
  hashOf,
  identityKeyOfUrl,
  normalizeUrl,
  projectIdentityKeys,
  projectNameKey,
  tokenIdOf,
} from './identity'
import type { listProjectsSchema, upsertProjectSchema, upsertTokenSchema } from './inputs'
import {
  TRADABLE_PHASES,
  type MoonshotProject,
  type MoonshotRevision,
  type MoonshotToken,
} from './model'
import { applyRunEffect, loadWritableRun } from './runs'
import type { MoonshotTransaction } from './store'

/** Few candidates that are checked well are worth more than a long list. */
export const MAX_NEW_PROJECTS_PER_RUN = 3

export type WriteOutcome = 'CREATED' | 'UPDATED' | 'UNCHANGED'

function unique(values: readonly string[]): string[] {
  return [...new Set(values)]
}

function revisionOf(
  ctx: MoonshotContext,
  entity: MoonshotRevision['entity'],
  snapshot: MoonshotProject | MoonshotToken,
  projectId: string,
  runId: string,
): MoonshotRevision {
  return {
    id: `${snapshot.id}_r${snapshot.revision}`,
    entity,
    entityId: snapshot.id,
    projectId,
    revision: snapshot.revision,
    snapshot,
    replacedAt: ctx.now().toISOString(),
    replacedBy: GROK,
    replacedInRunId: runId,
  }
}

/** The fields Grok describes. Everything else on a project is set by the app. */
function describedFields(project: MoonshotProject): unknown {
  const { name, description, website, githubUrl, docsUrl, socialUrls } = project
  const { narratives, chains, projectPhase } = project
  return {
    name,
    description,
    website,
    githubUrl,
    docsUrl,
    socialUrls,
    narratives,
    chains,
    projectPhase,
  }
}

export type UpsertProjectResult = {
  projectId: string
  outcome: WriteOutcome
  project: MoonshotProject
  /** Same name, different links. Grok must check these before going on. */
  possibleDuplicates: Array<{ projectId: string; name: string; canonicalId: string }>
}

export async function upsertProject(
  ctx: MoonshotContext,
  input: z.output<typeof upsertProjectSchema>,
): Promise<UpsertProjectResult> {
  const website = input.website === undefined ? undefined : normalizeUrl(input.website)
  const githubUrl = input.githubUrl === undefined ? undefined : normalizeUrl(input.githubUrl)
  if (githubUrl !== undefined && !/^git(hub|lab):/.test(identityKeyOfUrl(githubUrl))) {
    throw new MoonshotError('VALIDATION', 'githubUrl must point to github.com or gitlab.com')
  }
  const docsUrl = input.docsUrl === undefined ? undefined : normalizeUrl(input.docsUrl)
  const socialUrls = input.socialUrls?.map(normalizeUrl)
  const keys = projectIdentityKeys({ website, githubUrl, socialUrls })
  if (keys.length === 0 && input.projectId === undefined) {
    throw new MoonshotError(
      'VALIDATION',
      'A new project needs at least one identifying link: website, githubUrl or an official social account.',
    )
  }
  const chains = unique(input.chains.map(normalizeChain))
  const narratives = unique(input.narratives.map(slugify)).filter((slug) => slug.length > 0)
  if (narratives.length === 0) throw new MoonshotError('VALIDATION', 'narratives must be words')
  const nameKey = projectNameKey(input.name)

  return ctx.store.runTransaction(async (tx) => {
    const run = await loadWritableRun(tx, input.runId, input.projectId)
    const keyDocs = await Promise.all(
      keys.map(async (key) => ({
        key,
        id: hashOf(key),
        stored: await tx.get('moonshotProjectKeys', hashOf(key)),
      })),
    )
    const owners = unique(
      keyDocs.flatMap(({ stored }) => (stored === null ? [] : [stored.projectId])),
    )
    const candidates = unique([
      ...(input.projectId === undefined ? [] : [input.projectId]),
      ...owners,
    ])
    if (candidates.length > 1) {
      throw new MoonshotError(
        'CONFLICT',
        `These links belong to different stored projects (${candidates.join(', ')}). Compare them with get_moonshot_project and send only links of one project.`,
      )
    }
    const existing =
      candidates[0] === undefined ? null : await tx.get('moonshotProjects', candidates[0])
    if (existing === null && input.projectId !== undefined) {
      throw new MoonshotError(
        'NOT_FOUND',
        `Project ${input.projectId} does not exist. Omit projectId to create a project.`,
      )
    }
    if (existing === null && run.kind !== 'discovery') {
      throw new MoonshotError('INVALID_STATE', 'Only a discovery run can add new projects')
    }
    if (existing === null && !TRADABLE_PHASES.includes(input.projectPhase)) {
      throw new MoonshotError(
        'VALIDATION',
        'The user wants only projects whose token trades today. Do not change projectPhase to pass this check. Name the candidate in report.screenedOut.',
      )
    }
    if (
      existing === null &&
      run.kind === 'discovery' &&
      run.run.projectsDiscovered >= MAX_NEW_PROJECTS_PER_RUN
    ) {
      throw new MoonshotError(
        'INVALID_STATE',
        `This run already added ${MAX_NEW_PROJECTS_PER_RUN} new projects, the limit per run. Name further candidates in report.screenedOut.`,
      )
    }
    const sameName = await tx.list('moonshotProjects', { nameKey })
    const possibleDuplicates = sameName
      .filter((project) => project.id !== existing?.id)
      .map(({ id, name, canonicalId }) => ({ projectId: id, name, canonicalId }))

    const at = ctx.now().toISOString()
    let project: MoonshotProject
    let outcome: WriteOutcome
    if (existing === null) {
      outcome = 'CREATED'
      project = {
        id: `prj_${ctx.createId()}`,
        canonicalId: keys[0],
        nameKey,
        name: input.name,
        description: input.description,
        website,
        githubUrl,
        docsUrl,
        socialUrls: socialUrls ?? [],
        narratives,
        chains,
        projectPhase: input.projectPhase,
        status: 'DISCOVERED',
        statusChangedBy: 'agent',
        watchlisted: false,
        activeResearchRunId: null,
        firstDiscoveryRunId: input.runId,
        lastChangeSummary: input.changeSummary,
        revision: 1,
        createdAt: at,
        updatedAt: at,
        lastDiscoveredAt: at,
      }
      tx.create('moonshotProjects', project)
    } else {
      const next: MoonshotProject = {
        ...existing,
        nameKey,
        name: input.name,
        description: input.description,
        website: website ?? existing.website,
        githubUrl: githubUrl ?? existing.githubUrl,
        docsUrl: docsUrl ?? existing.docsUrl,
        socialUrls: unique([...existing.socialUrls, ...(socialUrls ?? [])]),
        narratives,
        chains: unique([...existing.chains, ...chains]),
        projectPhase: input.projectPhase,
        lastDiscoveredAt: run.kind === 'discovery' ? at : existing.lastDiscoveredAt,
      }
      const changed =
        hashOf(describedFields(existing)) !== hashOf(describedFields(next)) ||
        (input.changeSummary !== undefined && input.changeSummary !== existing.lastChangeSummary)
      outcome = changed ? 'UPDATED' : 'UNCHANGED'
      project = changed
        ? {
            ...next,
            lastChangeSummary: input.changeSummary ?? existing.lastChangeSummary,
            revision: existing.revision + 1,
            updatedAt: at,
          }
        : next
      if (changed) {
        tx.create(
          'moonshotRevisions',
          revisionOf(ctx, 'project', existing, existing.id, input.runId),
        )
      }
      tx.set('moonshotProjects', project)
    }

    for (const { key, id, stored } of keyDocs) {
      if (stored === null) tx.create('moonshotProjectKeys', { id, key, projectId: project.id })
    }
    applyRunEffect(
      tx,
      ctx,
      run,
      outcome === 'UNCHANGED'
        ? { type: 'touch' }
        : { type: 'project', projectId: project.id, outcome },
    )
    if (outcome !== 'UNCHANGED') {
      recordActivity(tx, ctx, {
        actor: GROK,
        action: outcome === 'CREATED' ? 'PROJECT_DISCOVERED' : 'PROJECT_UPDATED',
        summary:
          outcome === 'CREATED'
            ? `${project.name} was discovered.`
            : `${project.name} was updated.${input.changeSummary === undefined ? '' : ` ${input.changeSummary}`}`,
        projectId: project.id,
        entityId: project.id,
      })
    }
    return { projectId: project.id, outcome, project, possibleDuplicates }
  })
}

export async function requireProject(
  reader: Pick<MoonshotTransaction, 'get'>,
  projectId: string,
): Promise<MoonshotProject> {
  const project = await reader.get('moonshotProjects', projectId)
  if (project === null) {
    throw new MoonshotError(
      'NOT_FOUND',
      `Project ${projectId} does not exist. Use an id from list_moonshot_projects.`,
    )
  }
  return project
}

export async function requireSourcesOf(
  reader: Pick<MoonshotTransaction, 'get'>,
  projectId: string,
  sourceIds: readonly string[],
) {
  return Promise.all(
    unique(sourceIds).map(async (id) => {
      const source = await reader.get('moonshotSources', id)
      if (source === null || source.projectId !== projectId) {
        throw new MoonshotError(
          'NOT_FOUND',
          `Source ${id} is not stored for project ${projectId}. Call save_moonshot_source first.`,
        )
      }
      return source
    }),
  )
}

function marketWarnings(market: NonNullable<MoonshotToken['market']>): string[] {
  const warnings: string[] = []
  const { circulatingSupply, totalSupply, maxSupply, marketCap, fdv } = market
  if (circulatingSupply !== undefined && totalSupply !== undefined) {
    if (circulatingSupply > totalSupply) warnings.push('circulatingSupply is above totalSupply')
  }
  if (totalSupply !== undefined && maxSupply !== undefined && totalSupply > maxSupply) {
    warnings.push('totalSupply is above maxSupply')
  }
  if (marketCap !== undefined && fdv !== undefined && marketCap > fdv * 1.01) {
    warnings.push('marketCap is above fdv')
  }
  return warnings
}

export type UpsertTokenResult = {
  tokenId: string
  outcome: WriteOutcome
  token: MoonshotToken
  warnings: string[]
}

export async function upsertToken(
  ctx: MoonshotContext,
  input: z.output<typeof upsertTokenSchema>,
): Promise<UpsertTokenResult> {
  const chain = normalizeChain(input.chain)
  const isNative = input.isNative === true
  if (isNative && input.contractAddress !== undefined) {
    throw new MoonshotError('VALIDATION', 'A native coin has no contractAddress')
  }
  if (input.launchStatus === 'TRADABLE' && !isNative && input.contractAddress === undefined) {
    throw new MoonshotError('VALIDATION', 'A TRADABLE token needs its contractAddress')
  }
  const contract =
    input.contractAddress === undefined
      ? null
      : normalizeContractAddress(chain, input.contractAddress)
  const placeholderId = tokenIdOf(chain, `no-contract:${input.projectId}`)
  const tokenId =
    contract !== null
      ? tokenIdOf(chain, contract.address)
      : isNative
        ? tokenIdOf(chain, 'native')
        : placeholderId
  const nowMs = ctx.now().getTime()
  if (input.market !== undefined && Date.parse(input.market.asOf) > nowMs + 5 * 60_000) {
    throw new MoonshotError('VALIDATION', 'market.asOf is in the future')
  }

  return ctx.store.runTransaction(async (tx) => {
    const run = await loadWritableRun(tx, input.runId, input.projectId)
    const project = await requireProject(tx, input.projectId)
    const existing = await tx.get('moonshotTokens', tokenId)
    if (existing !== null && existing.projectId !== project.id) {
      throw new MoonshotError(
        'CONFLICT',
        `This token already belongs to project ${existing.projectId}. The two projects are probably the same.`,
      )
    }
    if (input.market !== undefined) {
      await requireSourcesOf(tx, project.id, input.market.sourceIds)
    }
    const placeholder =
      tokenId === placeholderId ? null : await tx.get('moonshotTokens', placeholderId)

    const at = ctx.now().toISOString()
    const incoming =
      input.market === undefined
        ? undefined
        : {
            ...input.market,
            asOf: new Date(Math.min(Date.parse(input.market.asOf), nowMs)).toISOString(),
          }
    const incomingIsOlder =
      incoming !== undefined &&
      existing?.market !== undefined &&
      incoming.asOf < existing.market.asOf
    const warnings = incoming === undefined ? [] : marketWarnings(incoming)
    if (incomingIsOlder) warnings.push('Stored market figures are newer and were kept')

    const next: MoonshotToken = {
      id: tokenId,
      projectId: project.id,
      symbol: input.symbol ?? existing?.symbol,
      name: input.name ?? existing?.name,
      chain,
      contractAddress: contract?.address,
      addressCheck: contract?.check ?? (isNative ? 'NATIVE' : 'NO_CONTRACT'),
      launchStatus: input.launchStatus,
      market: incoming === undefined || incomingIsOlder ? existing?.market : incoming,
      supersededByTokenId: existing?.supersededByTokenId,
      revision: existing?.revision ?? 1,
      createdAt: existing?.createdAt ?? at,
      updatedAt: existing?.updatedAt ?? at,
    }
    const outcome: WriteOutcome =
      existing === null ? 'CREATED' : hashOf(existing) === hashOf(next) ? 'UNCHANGED' : 'UPDATED'

    if (outcome === 'UPDATED' && existing !== null) {
      next.revision = existing.revision + 1
      next.updatedAt = at
      tx.create('moonshotRevisions', revisionOf(ctx, 'token', existing, project.id, input.runId))
    }
    if (outcome !== 'UNCHANGED') tx.set('moonshotTokens', next)
    if (placeholder !== null && placeholder.supersededByTokenId === undefined) {
      tx.set('moonshotTokens', { ...placeholder, supersededByTokenId: tokenId, updatedAt: at })
    }
    if (!project.chains.includes(chain)) {
      tx.set('moonshotProjects', { ...project, chains: [...project.chains, chain] })
    }
    applyRunEffect(
      tx,
      ctx,
      run,
      outcome === 'UNCHANGED'
        ? { type: 'touch' }
        : { type: 'project', projectId: project.id, outcome: 'UPDATED' },
    )
    return { tokenId, outcome, token: next, warnings }
  })
}

export type ProjectRow = Pick<
  MoonshotProject,
  | 'id'
  | 'canonicalId'
  | 'name'
  | 'website'
  | 'githubUrl'
  | 'socialUrls'
  | 'narratives'
  | 'chains'
  | 'projectPhase'
  | 'status'
  | 'statusReason'
  | 'watchlisted'
  | 'investmentScore'
  | 'tradingScore'
  | 'riskScore'
  | 'evidenceConfidence'
  | 'dataCoverage'
  | 'scoreChange'
  | 'activeResearchRunId'
  | 'lastDiscoveredAt'
  | 'lastResearchedAt'
  | 'updatedAt'
>

export async function listProjects(
  ctx: MoonshotContext,
  input: z.output<typeof listProjectsSchema>,
): Promise<{ projects: ProjectRow[]; total: number; truncated: boolean }> {
  const chain = input.chain === undefined ? undefined : normalizeChain(input.chain)
  const narrative = input.narrative === undefined ? undefined : slugify(input.narrative)
  const isUrl = input.search !== undefined && /^https?:\/\//i.test(input.search)
  const ownerOfUrl =
    isUrl && input.search !== undefined
      ? await ctx.store.get('moonshotProjectKeys', hashOf(identityKeyOfUrl(input.search)))
      : null
  const needle = input.search?.toLowerCase()

  const matches = (await ctx.store.list('moonshotProjects'))
    .filter((row) => input.statuses === undefined || input.statuses.includes(row.status))
    .filter((row) => narrative === undefined || row.narratives.includes(narrative))
    .filter((row) => chain === undefined || row.chains.includes(chain))
    .filter((row) => input.phase === undefined || row.projectPhase === input.phase)
    .filter((row) => input.watchlisted === undefined || row.watchlisted === input.watchlisted)
    .filter((row) => {
      if (needle === undefined) return true
      return isUrl ? row.id === ownerOfUrl?.projectId : row.name.toLowerCase().includes(needle)
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const limit = input.limit ?? 200

  const projects = matches.slice(0, limit).map((row): ProjectRow => ({
    id: row.id,
    canonicalId: row.canonicalId,
    name: row.name,
    website: row.website,
    githubUrl: row.githubUrl,
    socialUrls: row.socialUrls,
    narratives: row.narratives,
    chains: row.chains,
    projectPhase: row.projectPhase,
    status: row.status,
    statusReason: row.statusReason,
    watchlisted: row.watchlisted,
    investmentScore: row.investmentScore,
    tradingScore: row.tradingScore,
    riskScore: row.riskScore,
    evidenceConfidence: row.evidenceConfidence,
    dataCoverage: row.dataCoverage,
    scoreChange: row.scoreChange,
    activeResearchRunId: row.activeResearchRunId,
    lastDiscoveredAt: row.lastDiscoveredAt,
    lastResearchedAt: row.lastResearchedAt,
    updatedAt: row.updatedAt,
  }))
  return { projects, total: matches.length, truncated: matches.length > limit }
}

function newestFirst<Row extends { createdAt: string }>(rows: Row[], limit: number): Row[] {
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit)
}

export async function getProjectDetails(ctx: MoonshotContext, projectId: string) {
  const project = await requireProject(ctx.store, projectId)
  const where = { projectId }
  const [tokens, sources, observations, findings, scores, decisions, proposals] = await Promise.all(
    [
      ctx.store.list('moonshotTokens', where),
      ctx.store.list('moonshotSources', where),
      ctx.store.list('moonshotObservations', where),
      ctx.store.list('moonshotFindings', where),
      ctx.store.list('moonshotScores', where),
      ctx.store.list('moonshotDecisions', where),
      ctx.store.list('moonshotProposals', where),
    ],
  )
  return {
    project,
    tokens,
    sources: newestFirst(sources, 100),
    observations: newestFirst(observations, 100),
    findings: newestFirst(findings, 100),
    latestScore: newestFirst(scores, 1)[0] ?? null,
    scoreHistory: newestFirst(scores, 20).map((score) => ({
      id: score.id,
      createdAt: score.createdAt,
      investmentScore: score.investmentScore,
      tradingScore: score.tradingScore,
      riskScore: score.riskScore,
      evidenceConfidence: score.evidenceConfidence,
      dataCoverage: score.dataCoverage,
    })),
    decisions: decisions.sort((a, b) => b.decidedAt.localeCompare(a.decidedAt)).slice(0, 20),
    proposals: newestFirst(proposals, 10).map(({ id, version, status, createdAt }) => ({
      id,
      version,
      status,
      createdAt,
    })),
  }
}
