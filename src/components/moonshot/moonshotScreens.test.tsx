import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { InvestmentProposal, MoonshotProject, ResearchRun } from '../../data/moonshotSchemas'
import { DiscoveryDesk, type DiscoveryDeskProps } from './DiscoveryDesk'
import { MoonshotFrame } from './MoonshotFrame'
import { readable } from './moonshotLabels'
import { ProposalList } from './ProposalList'
import { ResearchRunList } from './ResearchRunList'

const nothing = (): void => {}
const decide = async (): Promise<void> => {}
const at = '2026-12-25T08:00:00.000Z'

const project: MoonshotProject = {
  id: 'p1',
  canonicalId: 'web:acme.example',
  name: 'Acme Proofs',
  description: 'Verifies AI inference.',
  socialUrls: [],
  narratives: ['verifiable-ai'],
  chains: [],
  projectPhase: 'PRE_TOKEN',
  status: 'PENDING_REVIEW',
  statusChangedBy: 'agent',
  watchlisted: false,
  activeResearchRunId: null,
  createdAt: at,
  updatedAt: at,
  lastDiscoveredAt: at,
}

const discovery = (props: Partial<DiscoveryDeskProps> = {}): string =>
  renderToStaticMarkup(
    <DiscoveryDesk
      projects={[project]}
      latestRun={null}
      filter={{}}
      compared={[]}
      canDecide
      onFilterChange={nothing}
      onComparedChange={nothing}
      onProjectOpen={nothing}
      onDecide={decide}
      {...props}
    />,
  )

describe('DiscoveryDesk', () => {
  it('shows an incomplete project with gaps instead of numbers', () => {
    const html = discovery()
    expect(html).toContain('Acme Proofs')
    expect(html).toContain('Blockchain not known')
    expect(html.match(/No data/g)).toHaveLength(4)
    expect(html).toContain('Approve for research')
    expect(html).toContain('Reject')
  })

  it('separates projects that cannot be bought', () => {
    const html = discovery({
      projects: [project, { ...project, id: 'p2', name: 'Beta', projectPhase: 'EARLY_TRADABLE' }],
    })
    const [tradable, rest] = html.split('Not tradable yet (1)')
    expect(tradable).toContain('Tradable now')
    expect(tradable).toContain('Beta')
    expect(tradable).not.toContain('Acme Proofs')
    expect(rest).toContain('Acme Proofs')
    expect(html).not.toContain('<details open')
    expect(discovery({ filter: { phase: 'PRE_TOKEN' } })).toContain('<details open')
    expect(discovery()).not.toContain('Tradable now')
  })

  it('hides decisions from accounts that may not decide', () => {
    const html = discovery({ canDecide: false })
    expect(html).toContain('role “admin”')
    expect(html).not.toContain('Approve for research')
  })

  it('tells an empty list and an empty filter result apart', () => {
    expect(discovery({ projects: [] })).toContain('No projects yet')
    expect(discovery({ filter: { status: 'REJECTED' } })).toContain('No project matches')
  })
})

describe('MoonshotFrame', () => {
  const frame = (props: Partial<React.ComponentProps<typeof MoonshotFrame>>): string =>
    renderToStaticMarkup(
      <MoonshotFrame
        section="discovery"
        signedIn
        loading={false}
        error={null}
        unreadable={0}
        onSectionChange={nothing}
        onLoginClick={nothing}
        {...props}
      >
        <p>page body</p>
      </MoonshotFrame>,
    )

  it('shows loading, error, unreadable and signed-out states', () => {
    expect(frame({ loading: true })).toContain('Loading')
    expect(frame({ error: 'Missing permissions' })).toContain('Missing permissions')
    expect(frame({ unreadable: 2 })).toContain('2 stored entries have an unknown format')
    const signedOut = frame({ signedIn: false })
    expect(signedOut).toContain('Sign in')
    expect(signedOut).not.toContain('page body')
  })
})

describe('ResearchRunList', () => {
  const run: ResearchRun = {
    id: 'res_1',
    projectId: 'p1',
    projectName: 'Acme Proofs',
    status: 'PENDING',
    researchType: 'INITIAL_DUE_DILIGENCE',
    attempt: 1,
    requestedAt: at,
    lastActivityAt: at,
    findingsCount: 0,
    sourceCount: 0,
    coveredCategories: [],
    uncoveredCategories: [],
    sourcesQueried: [],
    sourcesFailed: [],
    missingInformation: [],
    errors: [],
  }
  const list = (fields: Partial<ResearchRun>): string =>
    renderToStaticMarkup(
      <ResearchRunList runs={[{ ...run, ...fields }]} emptyText="none" onResearchOpen={nothing} />,
    )

  it('shows waiting, partial and failed runs as what they are', () => {
    const dispatch = { status: 'FAILED' as const, at, detail: 'Grok could not be reached.' }
    const waiting = list({ dispatch })
    expect(waiting).toContain('Waiting for Grok')
    expect(waiting).toContain('Grok could not be reached.')
    expect(list({ status: 'PARTIAL' })).toContain('Partly completed')
    const failed = list({ status: 'FAILED', errors: ['Timeout'] })
    expect(failed).toContain('Failed')
    expect(failed).toContain('Timeout')
  })
})

describe('ProposalList', () => {
  const proposal: InvestmentProposal = {
    id: 'prp_1',
    projectId: 'p1',
    projectName: 'Acme Proofs',
    tokenSymbol: 'ACME',
    chain: 'base',
    contractAddress: '0x1111111111111111111111111111111111111111',
    researchRunId: 'res_1',
    version: 1,
    thesis: 'Demand grows.',
    horizon: 'LONG_TERM',
    positionSizePct: 2,
    budgetUsd: 1000,
    rationale: 'Small.',
    opportunities: ['a'],
    risks: ['b'],
    invalidationConditions: ['c'],
    liquidityCheck: { status: 'WARN', reason: 'Thin market.' },
    tradingReadiness: { status: 'READY', reason: 'Tradable.' },
    createdAt: at,
    expiresAt: '2999-01-01T00:00:00.000Z',
    parametersHash: 'hash',
    status: 'PENDING_APPROVAL',
    executionStatus: 'DISABLED',
  }
  const list = (fields: Partial<InvestmentProposal>, canDecide = true): string =>
    renderToStaticMarkup(
      <ProposalList
        proposals={[{ ...proposal, ...fields }]}
        canDecide={canDecide}
        onDecide={decide}
        onProjectOpen={nothing}
        onResearchOpen={nothing}
      />,
    )

  it('offers a decision only while the proposal is open', () => {
    expect(list({})).toContain('Approve investment')
    expect(list({})).toContain(proposal.contractAddress)
    expect(list({}, false)).not.toContain('Approve investment')
    const expired = list({ expiresAt: '2020-01-01T00:00:00.000Z' })
    expect(expired).toContain('Expired')
    expect(expired).not.toContain('Approve investment')
    expect(list({ status: 'APPROVED' })).toContain('Approved, not executed')
  })
})

describe('readable', () => {
  it('turns stored codes into words', () => {
    expect(readable('ai-agents')).toBe('AI agents')
    expect(readable('depin')).toBe('DePIN')
    expect(readable('other:new-chain')).toBe('New chain')
    expect(readable('TOKEN_UNLOCKS')).toBe('Token unlocks')
    expect(readable('holderConcentration')).toBe('Holder concentration')
  })
})
