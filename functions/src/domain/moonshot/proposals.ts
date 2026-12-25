import type { z } from 'zod'

import { GROK, recordActivity, type MoonshotContext } from './context'
import { MoonshotError } from './errors'
import { contentId, hashOf } from './identity'
import type { createProposalSchema, listProposalsSchema } from './inputs'
import type { InvestmentProposal, LiquidityCheck, MoonshotToken } from './model'
import { requireProject } from './projects'
import { assertProposalTransition } from './stateMachines'

const MAX_MARKET_AGE_MS = 48 * 60 * 60 * 1000

/** Everything the user sees and approves. Status and decision fields are not part of it. */
export function proposalHash(proposal: InvestmentProposal): string {
  const {
    status: _status,
    parametersHash: _hash,
    decidedAt: _decidedAt,
    decisionId: _decisionId,
    decisionReason: _decisionReason,
    executionStatus: _executionStatus,
    ...content
  } = proposal
  return hashOf(content)
}

export function checkLiquidity(
  market: MoonshotToken['market'],
  budgetUsd: number,
  now: Date,
): LiquidityCheck {
  if (market?.liquidityUsd === undefined) {
    return { status: 'UNKNOWN', reason: 'No liquidity figure is stored for this token.' }
  }
  const { liquidityUsd, volume24hUsd, asOf } = market
  const figures = { liquidityUsd, volume24hUsd, asOf }
  if (liquidityUsd === 0) {
    return { ...figures, status: 'FAIL', reason: 'The token has no liquidity.' }
  }
  const budgetToLiquidityPct = Math.round((budgetUsd / liquidityUsd) * 10_000) / 100
  const base = { ...figures, budgetToLiquidityPct }
  if (budgetToLiquidityPct > 5) {
    return {
      ...base,
      status: 'FAIL',
      reason:
        'The budget is more than 5% of the liquidity. Buying and selling would move the price.',
    }
  }
  if (now.getTime() - Date.parse(asOf) > MAX_MARKET_AGE_MS) {
    return { ...base, status: 'UNKNOWN', reason: 'The liquidity figure is older than 48 hours.' }
  }
  if (volume24hUsd === undefined) {
    return { ...base, status: 'WARN', reason: 'The daily trading volume is not known.' }
  }
  if (budgetToLiquidityPct > 1 || volume24hUsd < budgetUsd * 10) {
    return { ...base, status: 'WARN', reason: 'The market is thin for this budget.' }
  }
  return { ...base, status: 'PASS', reason: 'The budget is small compared to the liquidity.' }
}

function checkReadiness(
  token: MoonshotToken,
  liquidity: LiquidityCheck,
): InvestmentProposal['tradingReadiness'] {
  if (token.launchStatus !== 'TRADABLE') {
    return { status: 'NOT_READY', reason: `The token is ${token.launchStatus}.` }
  }
  if (token.addressCheck === 'FORMAT_UNKNOWN') {
    return { status: 'UNKNOWN', reason: `Addresses on ${token.chain} cannot be checked yet.` }
  }
  if (liquidity.status === 'FAIL') return { status: 'NOT_READY', reason: liquidity.reason }
  if (liquidity.status === 'UNKNOWN') return { status: 'UNKNOWN', reason: liquidity.reason }
  return { status: 'READY', reason: 'The token is tradable and has known liquidity.' }
}

/** Stored status, or EXPIRED once the deadline has passed. */
export function currentProposalStatus(
  proposal: InvestmentProposal,
  now: Date,
): InvestmentProposal['status'] {
  return proposal.status === 'PENDING_APPROVAL' && proposal.expiresAt <= now.toISOString()
    ? 'EXPIRED'
    : proposal.status
}

export async function createProposal(
  ctx: MoonshotContext,
  input: z.output<typeof createProposalSchema>,
): Promise<{
  proposal: InvestmentProposal
  created: boolean
  supersededProposalId: string | null
}> {
  const id = contentId('prp', input)
  return ctx.store.runTransaction(async (tx) => {
    const existing = await tx.get('moonshotProposals', id)
    if (existing !== null) return { proposal: existing, created: false, supersededProposalId: null }

    const run = await tx.get('moonshotResearchRuns', input.runId)
    if (run === null) {
      throw new MoonshotError('NOT_FOUND', `Research run ${input.runId} does not exist`)
    }
    if (run.status === 'PENDING' || run.status === 'FAILED') {
      throw new MoonshotError('INVALID_STATE', `Research run ${run.id} is ${run.status}`)
    }
    const project = await requireProject(tx, run.projectId)
    if (project.latestResearchRunId !== run.id) {
      throw new MoonshotError('INVALID_STATE', 'A newer research run exists for this project')
    }
    if (project.status === 'REJECTED' || project.status === 'ARCHIVED') {
      throw new MoonshotError('INVALID_STATE', `The project is ${project.status}`)
    }
    if (run.latestReportId === undefined || run.outcome !== 'PROPOSE_INVESTMENT') {
      throw new MoonshotError(
        'INVALID_STATE',
        'The latest research report must have the outcome PROPOSE_INVESTMENT',
      )
    }
    const token = await tx.get('moonshotTokens', input.tokenId)
    if (token === null || token.projectId !== project.id) {
      throw new MoonshotError('NOT_FOUND', `Token ${input.tokenId} is not stored for this project`)
    }
    if (token.addressCheck === 'NO_CONTRACT') {
      throw new MoonshotError(
        'INVALID_STATE',
        'The token has no contract yet. Nothing can be proposed.',
      )
    }
    const scores = await tx.list('moonshotScores', { runId: run.id })
    const score = scores.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
    if (score === undefined) {
      throw new MoonshotError(
        'INVALID_STATE',
        'Call save_moonshot_score in this research run first',
      )
    }
    const earlier = (await tx.list('moonshotProposals', { projectId: project.id })).sort(
      (a, b) => b.version - a.version,
    )

    const now = ctx.now()
    const { runId, validForDays, ...fields } = input
    const liquidityCheck = checkLiquidity(token.market, input.budgetUsd, now)
    const draft: InvestmentProposal = {
      ...fields,
      id,
      projectId: project.id,
      projectName: project.name,
      tokenSymbol: token.symbol,
      chain: token.chain,
      contractAddress: token.contractAddress,
      researchRunId: runId,
      reportId: run.latestReportId,
      scoreId: score.id,
      version: (earlier[0]?.version ?? 0) + 1,
      previousProposalId: earlier[0]?.id,
      liquidityCheck,
      tradingReadiness: checkReadiness(token, liquidityCheck),
      investmentScore: score.investmentScore,
      tradingScore: score.tradingScore,
      riskScore: score.riskScore,
      evidenceConfidence: score.evidenceConfidence,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + validForDays * 24 * 60 * 60 * 1000).toISOString(),
      parametersHash: '',
      status: 'PENDING_APPROVAL',
      executionStatus: 'DISABLED',
    }
    const proposal = { ...draft, parametersHash: proposalHash(draft) }

    const replaced = earlier.filter((row) => row.status === 'PENDING_APPROVAL')
    for (const row of replaced) {
      assertProposalTransition(row.status, 'SUPERSEDED')
      tx.set('moonshotProposals', { ...row, status: 'SUPERSEDED' })
    }
    tx.create('moonshotProposals', proposal)
    tx.set('moonshotProjects', {
      ...project,
      latestProposalId: id,
      updatedAt: now.toISOString(),
    })
    recordActivity(tx, ctx, {
      actor: GROK,
      action: 'PROPOSAL_CREATED',
      summary: `Proposal ${proposal.version} for ${project.name} is waiting for your decision.`,
      projectId: project.id,
      entityId: id,
    })
    return { proposal, created: true, supersededProposalId: replaced[0]?.id ?? null }
  })
}

export async function getProposal(
  ctx: MoonshotContext,
  proposalId: string,
): Promise<InvestmentProposal> {
  const proposal = await ctx.store.get('moonshotProposals', proposalId)
  if (proposal === null) {
    throw new MoonshotError('NOT_FOUND', `Proposal ${proposalId} does not exist`)
  }
  return { ...proposal, status: currentProposalStatus(proposal, ctx.now()) }
}

export async function listProposals(
  ctx: MoonshotContext,
  input: z.output<typeof listProposalsSchema>,
): Promise<{ proposals: InvestmentProposal[] }> {
  const rows = await ctx.store.list(
    'moonshotProposals',
    input.projectId === undefined ? {} : { projectId: input.projectId },
  )
  const proposals = rows
    .map((row) => ({ ...row, status: currentProposalStatus(row, ctx.now()) }))
    .filter((row) => input.onlyPending !== true || row.status === 'PENDING_APPROVAL')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 100)
  return { proposals }
}
